export type Point = { x: number; y: number };

export type ZoomView = {
  scale: number;
  x: number;
  y: number;
};

export const MIN_PHOTO_SCALE = 1;
export const MAX_PHOTO_SCALE = 4;
export const PHOTO_ZOOM_STEP = 0.2;
export const PHOTO_PAN_STEP = 24;

export const RESET_ZOOM: ZoomView = { scale: MIN_PHOTO_SCALE, x: 0, y: 0 };

export function clampPhotoScale(scale: number): number {
  if (!Number.isFinite(scale)) return MIN_PHOTO_SCALE;
  return Math.min(MAX_PHOTO_SCALE, Math.max(MIN_PHOTO_SCALE, scale));
}

export function distanceBetween(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function photoTransform(view: ZoomView): string {
  return `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
}

export function zoomPhoto(view: ZoomView, delta: number): ZoomView {
  return { ...view, scale: clampPhotoScale(view.scale + delta) };
}

export function panPhoto(view: ZoomView, dx: number, dy: number): ZoomView {
  return { scale: view.scale, x: view.x + dx, y: view.y + dy };
}

export function panFromStart(startView: ZoomView, start: Point, next: Point): ZoomView {
  return panPhoto(startView, next.x - start.x, next.y - start.y);
}

export function pinchFromStart(
  startView: ZoomView,
  startDistance: number,
  startMid: Point,
  nextA: Point,
  nextB: Point,
  startScale: number,
): ZoomView {
  const nextDistance = distanceBetween(nextA, nextB);
  const nextMid = midpoint(nextA, nextB);
  const scale =
    startDistance > 0 ? clampPhotoScale(startScale * (nextDistance / startDistance)) : startView.scale;
  return {
    scale,
    x: startView.x + (nextMid.x - startMid.x),
    y: startView.y + (nextMid.y - startMid.y),
  };
}
