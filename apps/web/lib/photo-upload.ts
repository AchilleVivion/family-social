/** Grain moment photos are refused above this size. */
export const GRAIN_PHOTO_MAX_BYTES = 1_000_000;

/** Group conversation icons are refused above this size. */
export const GROUP_ICON_MAX_BYTES = 2_000_000;

const MAX_EDGES = [2048, 1600, 1280, 1024, 800, 640];
const QUALITIES = [0.86, 0.76, 0.66, 0.56, 0.46];

export class PhotoStillTooLargeError extends Error {
  readonly maxBytes: number;

  constructor(maxBytes: number) {
    super(`This photo is still larger than ${formatMegabytes(maxBytes)} after compression.`);
    this.name = "PhotoStillTooLargeError";
    this.maxBytes = maxBytes;
  }
}

export class PhotoPrepareError extends Error {
  constructor(message = "Could not prepare that photo.") {
    super(message);
    this.name = "PhotoPrepareError";
  }
}

export type PreparedPhoto = {
  width: number;
  height: number;
  encode: (width: number, height: number, quality: number, mimeType: string) => Promise<Blob>;
  close: () => void;
};

export type PhotoCodec = {
  open: (source: Blob) => Promise<PreparedPhoto>;
};

export function photoNeedsCompression(size: number, maxBytes: number): boolean {
  return size > maxBytes;
}

export function formatMegabytes(maxBytes: number): string {
  const megabytes = maxBytes / 1_000_000;
  return Number.isInteger(megabytes) ? `${megabytes} MB` : `${megabytes.toFixed(1)} MB`;
}

export function fitWithin(
  size: { width: number; height: number },
  maxEdge: number,
): { width: number; height: number } {
  const width = Math.max(1, Math.round(size.width));
  const height = Math.max(1, Math.round(size.height));
  const longest = Math.max(width, height);
  if (longest <= maxEdge) return { width, height };
  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function jpegFileName(name: string): string {
  const trimmed = name.trim() || "photo";
  return trimmed.replace(/\.[^.]+$/, "") + ".jpg";
}

async function decodeBitmap(source: Blob): Promise<ImageBitmap> {
  if (typeof createImageBitmap !== "function") {
    throw new PhotoPrepareError("This browser cannot prepare photos.");
  }
  try {
    return await createImageBitmap(source, { imageOrientation: "from-image" });
  } catch {
    try {
      return await createImageBitmap(source);
    } catch {
      throw new PhotoPrepareError("Could not read that photo. Try a JPEG or PNG.");
    }
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new PhotoPrepareError("Could not prepare that photo."));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

export const browserPhotoCodec: PhotoCodec = {
  async open(source) {
    const bitmap = await decodeBitmap(source);
    return {
      width: bitmap.width,
      height: bitmap.height,
      async encode(width, height, quality, mimeType) {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) {
          throw new PhotoPrepareError("Could not prepare that photo.");
        }
        context.drawImage(bitmap, 0, 0, width, height);
        return canvasToBlob(canvas, mimeType, quality);
      },
      close() {
        bitmap.close();
      },
    };
  },
};

export async function preparePhotoForUpload(
  file: File,
  options: { maxBytes: number; codec?: PhotoCodec },
): Promise<File> {
  if (!photoNeedsCompression(file.size, options.maxBytes)) return file;

  const codec = options.codec ?? browserPhotoCodec;
  let prepared: PreparedPhoto;
  try {
    prepared = await codec.open(file);
  } catch (error) {
    if (error instanceof PhotoPrepareError) throw error;
    throw new PhotoPrepareError("Could not read that photo. Try a JPEG or PNG.");
  }

  try {
    for (const maxEdge of MAX_EDGES) {
      const size = fitWithin(prepared, maxEdge);
      for (const quality of QUALITIES) {
        const blob = await prepared.encode(size.width, size.height, quality, "image/jpeg");
        if (!photoNeedsCompression(blob.size, options.maxBytes)) {
          return new File([blob], jpegFileName(file.name), {
            type: "image/jpeg",
            lastModified: Date.now(),
          });
        }
      }
    }
  } finally {
    prepared.close();
  }

  throw new PhotoStillTooLargeError(options.maxBytes);
}
