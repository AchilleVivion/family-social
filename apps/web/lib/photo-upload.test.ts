import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GRAIN_PHOTO_MAX_BYTES,
  GROUP_ICON_MAX_BYTES,
  PhotoPrepareError,
  PhotoStillTooLargeError,
  browserPhotoCodec,
  fitWithin,
  formatMegabytes,
  photoNeedsCompression,
  preparePhotoForUpload,
  type PhotoCodec,
} from "./photo-upload";

function photoFile(size: number, name = "camera.jpg", type = "image/jpeg"): File {
  return new File([new Uint8Array(size)], name, { type });
}

function shrinkingCodec(sizes: number[]): PhotoCodec & { encodeCalls: number; closed: boolean } {
  const state = { encodeCalls: 0, closed: false };
  return {
    get encodeCalls() {
      return state.encodeCalls;
    },
    get closed() {
      return state.closed;
    },
    async open() {
      return {
        width: 4032,
        height: 3024,
        async encode() {
          const size = sizes[Math.min(state.encodeCalls, sizes.length - 1)] ?? sizes[0];
          state.encodeCalls += 1;
          return new Blob([new Uint8Array(size)], { type: "image/jpeg" });
        },
        close() {
          state.closed = true;
        },
      };
    },
  };
}

describe("photoNeedsCompression", () => {
  it("leaves files at or under the limit unchanged", () => {
    expect(photoNeedsCompression(GRAIN_PHOTO_MAX_BYTES, GRAIN_PHOTO_MAX_BYTES)).toBe(false);
    expect(photoNeedsCompression(GRAIN_PHOTO_MAX_BYTES - 1, GRAIN_PHOTO_MAX_BYTES)).toBe(false);
    expect(photoNeedsCompression(12, GROUP_ICON_MAX_BYTES)).toBe(false);
  });

  it("requires compression only when the file is over the limit", () => {
    expect(photoNeedsCompression(GRAIN_PHOTO_MAX_BYTES + 1, GRAIN_PHOTO_MAX_BYTES)).toBe(true);
    expect(photoNeedsCompression(GROUP_ICON_MAX_BYTES + 1, GROUP_ICON_MAX_BYTES)).toBe(true);
  });
});

describe("fitWithin", () => {
  it("keeps photos that already fit and scales larger ones", () => {
    expect(fitWithin({ width: 800, height: 600 }, 2048)).toEqual({ width: 800, height: 600 });
    expect(fitWithin({ width: 4032, height: 3024 }, 2016)).toEqual({ width: 2016, height: 1512 });
  });
});

describe("preparePhotoForUpload", () => {
  it("returns the original file when it is already under the limit", async () => {
    const file = photoFile(GRAIN_PHOTO_MAX_BYTES);
    const codec = shrinkingCodec([10]);
    await expect(preparePhotoForUpload(file, { maxBytes: GRAIN_PHOTO_MAX_BYTES, codec })).resolves.toBe(
      file,
    );
    expect(codec.encodeCalls).toBe(0);
  });

  it("compresses an oversized photo until it fits the limit", async () => {
    const file = photoFile(GRAIN_PHOTO_MAX_BYTES + 50, "IMG_1001.HEIC", "image/heic");
    const codec = shrinkingCodec([GRAIN_PHOTO_MAX_BYTES + 20, GRAIN_PHOTO_MAX_BYTES - 10]);
    const prepared = await preparePhotoForUpload(file, {
      maxBytes: GRAIN_PHOTO_MAX_BYTES,
      codec,
    });
    expect(prepared).not.toBe(file);
    expect(prepared.size).toBe(GRAIN_PHOTO_MAX_BYTES - 10);
    expect(prepared.type).toBe("image/jpeg");
    expect(prepared.name).toBe("IMG_1001.jpg");
    expect(codec.encodeCalls).toBe(2);
    expect(codec.closed).toBe(true);
  });

  it("throws and does not keep a file that stays over the limit", async () => {
    const file = photoFile(GRAIN_PHOTO_MAX_BYTES + 1);
    const codec = shrinkingCodec([GRAIN_PHOTO_MAX_BYTES + 1]);
    await expect(
      preparePhotoForUpload(file, { maxBytes: GRAIN_PHOTO_MAX_BYTES, codec }),
    ).rejects.toBeInstanceOf(PhotoStillTooLargeError);
    expect(codec.closed).toBe(true);
    expect(codec.encodeCalls).toBeGreaterThan(1);
  });

  it("reports when the photo cannot be decoded", async () => {
    const file = photoFile(GRAIN_PHOTO_MAX_BYTES + 1, "notes.txt", "text/plain");
    const codec: PhotoCodec = {
      async open() {
        throw new Error("decode failed");
      },
    };
    await expect(
      preparePhotoForUpload(file, { maxBytes: GRAIN_PHOTO_MAX_BYTES, codec }),
    ).rejects.toBeInstanceOf(PhotoPrepareError);

    const known: PhotoCodec = {
      async open() {
        throw new PhotoPrepareError("already prepared");
      },
    };
    await expect(
      preparePhotoForUpload(file, { maxBytes: GRAIN_PHOTO_MAX_BYTES, codec: known }),
    ).rejects.toThrow(/already prepared/);
  });

  it("uses the group icon limit when that is the destination", async () => {
    const file = photoFile(GRAIN_PHOTO_MAX_BYTES + 1, "icon.png", "image/png");
    const codec = shrinkingCodec([10]);
    await expect(
      preparePhotoForUpload(file, { maxBytes: GROUP_ICON_MAX_BYTES, codec }),
    ).resolves.toBe(file);
    expect(codec.encodeCalls).toBe(0);
  });
});

describe("browserPhotoCodec", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("resizes and recompresses through canvas", async () => {
    const close = vi.fn();
    const drawImage = vi.fn();
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 4000, height: 3000, close })),
    );
    vi.stubGlobal("document", {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage }),
        toBlob: (callback: (blob: Blob | null) => void, type: string) => {
          callback(new Blob([new Uint8Array(1200)], { type }));
        },
      }),
    });

    const file = photoFile(GRAIN_PHOTO_MAX_BYTES + 25, "phone.jpg");
    const prepared = await preparePhotoForUpload(file, { maxBytes: GRAIN_PHOTO_MAX_BYTES });
    expect(prepared.size).toBe(1200);
    expect(prepared.type).toBe("image/jpeg");
    expect(drawImage).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });

  it("retries decode without orientation and fails when the image cannot be read", async () => {
    const createImageBitmap = vi
      .fn()
      .mockRejectedValueOnce(new Error("orientation"))
      .mockRejectedValueOnce(new Error("bad image"));
    vi.stubGlobal("createImageBitmap", createImageBitmap);
    await expect(browserPhotoCodec.open(photoFile(20))).rejects.toBeInstanceOf(PhotoPrepareError);
    expect(createImageBitmap).toHaveBeenCalledTimes(2);
  });

  it("opens a photo after the orientation decode fails", async () => {
    const close = vi.fn();
    vi.stubGlobal(
      "createImageBitmap",
      vi
        .fn()
        .mockRejectedValueOnce(new Error("orientation"))
        .mockResolvedValueOnce({ width: 1200, height: 800, close }),
    );
    const opened = await browserPhotoCodec.open(photoFile(20));
    expect(opened.width).toBe(1200);
    opened.close();
    expect(close).toHaveBeenCalled();
  });

  it("fails when the browser cannot decode or draw the photo", async () => {
    vi.stubGlobal("createImageBitmap", undefined);
    await expect(browserPhotoCodec.open(photoFile(20))).rejects.toBeInstanceOf(PhotoPrepareError);

    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 10, height: 10, close: vi.fn() })),
    );
    vi.stubGlobal("document", {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => null,
        toBlob: () => undefined,
      }),
    });
    const opened = await browserPhotoCodec.open(photoFile(20));
    await expect(opened.encode(10, 10, 0.8, "image/jpeg")).rejects.toBeInstanceOf(PhotoPrepareError);
    opened.close();
  });

  it("fails when canvas cannot produce a blob", async () => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 10, height: 10, close: vi.fn() })),
    );
    vi.stubGlobal("document", {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: vi.fn() }),
        toBlob: (callback: (blob: Blob | null) => void) => {
          callback(null);
        },
      }),
    });
    const opened = await browserPhotoCodec.open(photoFile(20));
    await expect(opened.encode(10, 10, 0.8, "image/jpeg")).rejects.toBeInstanceOf(PhotoPrepareError);
    opened.close();
  });
});

describe("formatMegabytes", () => {
  it("labels the existing upload limits", () => {
    expect(formatMegabytes(GRAIN_PHOTO_MAX_BYTES)).toBe("1 MB");
    expect(formatMegabytes(GROUP_ICON_MAX_BYTES)).toBe("2 MB");
    expect(formatMegabytes(1_500_000)).toBe("1.5 MB");
  });

  it("renames unnamed compressed photos and keeps tiny dimensions at least 1px", async () => {
    expect(fitWithin({ width: 0, height: 0 }, 640)).toEqual({ width: 1, height: 1 });
    const file = photoFile(GRAIN_PHOTO_MAX_BYTES + 1, "   ");
    const codec = shrinkingCodec([100]);
    const prepared = await preparePhotoForUpload(file, {
      maxBytes: GRAIN_PHOTO_MAX_BYTES,
      codec,
    });
    expect(prepared.name).toBe("photo.jpg");
  });
});
