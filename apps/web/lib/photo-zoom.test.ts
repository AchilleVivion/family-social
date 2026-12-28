import { describe, expect, it } from "vitest";
import {
  MAX_PHOTO_SCALE,
  MIN_PHOTO_SCALE,
  RESET_ZOOM,
  clampPhotoScale,
  distanceBetween,
  midpoint,
  panFromStart,
  panPhoto,
  photoTransform,
  pinchFromStart,
  zoomPhoto,
} from "./photo-zoom";

describe("photo zoom math", () => {
  it("clamps scale to the usable range", () => {
    expect(clampPhotoScale(0.2)).toBe(MIN_PHOTO_SCALE);
    expect(clampPhotoScale(9)).toBe(MAX_PHOTO_SCALE);
    expect(clampPhotoScale(2.5)).toBe(2.5);
    expect(clampPhotoScale(Number.NaN)).toBe(MIN_PHOTO_SCALE);
  });

  it("measures pinch distance and midpoint", () => {
    expect(distanceBetween({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
    expect(midpoint({ x: 10, y: 20 }, { x: 30, y: 40 })).toEqual({ x: 20, y: 30 });
  });

  it("pans from the gesture start without changing scale", () => {
    expect(panFromStart({ scale: 2, x: 8, y: -4 }, { x: 10, y: 10 }, { x: 25, y: 4 })).toEqual({
      scale: 2,
      x: 23,
      y: -10,
    });
    expect(panPhoto(RESET_ZOOM, 12, -6)).toEqual({ scale: 1, x: 12, y: -6 });
  });

  it("pinches from the starting distance and follows the midpoint", () => {
    const next = pinchFromStart(
      { scale: 1, x: 0, y: 0 },
      100,
      { x: 200, y: 400 },
      { x: 140, y: 390 },
      { x: 280, y: 410 },
      1,
    );
    expect(next.scale).toBeCloseTo(1.414, 2);
    expect(next.x).toBe(10);
    expect(next.y).toBe(0);
  });

  it("keeps pinch scale inside the limits and ignores a zero start distance", () => {
    expect(
      pinchFromStart(RESET_ZOOM, 50, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 400, y: 0 }, 1).scale,
    ).toBe(MAX_PHOTO_SCALE);
    expect(
      pinchFromStart({ scale: 2, x: 4, y: 5 }, 0, { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, 2),
    ).toEqual({ scale: 2, x: 19, y: 5 });
  });

  it("zooms with wheel or keyboard steps and writes a transform", () => {
    expect(zoomPhoto(RESET_ZOOM, 0.2)).toEqual({ scale: 1.2, x: 0, y: 0 });
    expect(zoomPhoto({ scale: 1, x: 3, y: 4 }, -1)).toEqual({ scale: 1, x: 3, y: 4 });
    expect(photoTransform({ scale: 2, x: 10, y: -8 })).toBe("translate(10px, -8px) scale(2)");
  });
});
