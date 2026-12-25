import { describe, expect, it } from "vitest";
import { imageAspectRatio } from "./image";

function png(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(24);
  bytes[0] = 0x89;
  bytes[1] = 0x50;
  bytes[2] = 0x4e;
  bytes[3] = 0x47;
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

describe("imageAspectRatio", () => {
  it("reads PNG dimensions", () => {
    expect(imageAspectRatio(png(640, 480))).toEqual({ width: 640, height: 480 });
  });

  it("reads GIF dimensions", () => {
    const bytes = Buffer.alloc(10);
    bytes.write("GIF89a", 0, "ascii");
    bytes.writeUInt16LE(12, 6);
    bytes.writeUInt16LE(8, 8);
    expect(imageAspectRatio(bytes)).toEqual({ width: 12, height: 8 });
  });

  it("reads JPEG SOF dimensions", () => {
    const bytes = Buffer.from([
      0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x20, 0x00, 0x40, 0x00,
    ]);
    expect(imageAspectRatio(bytes)).toEqual({ width: 64, height: 32 });
  });

  it("reads WebP VP8X dimensions", () => {
    const bytes = Buffer.alloc(30);
    bytes.write("RIFF", 0, "ascii");
    bytes.write("WEBP", 8, "ascii");
    bytes.write("VP8X", 12, "ascii");
    bytes.writeUIntLE(99, 24, 3);
    bytes.writeUIntLE(49, 27, 3);
    expect(imageAspectRatio(bytes)).toEqual({ width: 100, height: 50 });
  });

  it("reads WebP VP8 dimensions", () => {
    const bytes = Buffer.alloc(30);
    bytes.write("RIFF", 0, "ascii");
    bytes.write("WEBP", 8, "ascii");
    bytes.write("VP8 ", 12, "ascii");
    bytes.writeUInt16LE(80, 26);
    bytes.writeUInt16LE(40, 28);
    expect(imageAspectRatio(bytes)).toEqual({ width: 80, height: 40 });
  });

  it("skips JPEG fill markers and truncated files", () => {
    const padded = Buffer.from([
      0xff, 0xd8, 0x00, 0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x10, 0x00,
      0x20, 0x00,
    ]);
    expect(imageAspectRatio(padded)).toEqual({ width: 32, height: 16 });
    expect(imageAspectRatio(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toEqual({
      width: 1,
      height: 1,
    });
    const withApp = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08,
      0x00, 0x0c, 0x00, 0x18, 0x00,
    ]);
    expect(imageAspectRatio(withApp)).toEqual({ width: 24, height: 12 });
  });

  it("falls back when the bytes are not a known image", () => {
    expect(imageAspectRatio(Buffer.from("nope"))).toEqual({ width: 1, height: 1 });
    const zero = Buffer.alloc(24);
    zero[0] = 0x89;
    zero[1] = 0x50;
    zero[2] = 0x4e;
    zero[3] = 0x47;
    expect(imageAspectRatio(zero)).toEqual({ width: 1, height: 1 });
    const webp = Buffer.alloc(30);
    webp.write("RIFF", 0, "ascii");
    webp.write("WEBP", 8, "ascii");
    webp.write("XXXX", 12, "ascii");
    expect(imageAspectRatio(webp)).toEqual({ width: 1, height: 1 });
  });
});
