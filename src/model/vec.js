// vec.js — small sums with points and directions, written as [x, y, z].

export const add = (a, b, times = 1) => a.map((v, i) => v + b[i] * times);
export const sub = (a, b) => a.map((v, i) => v - b[i]);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a) => Math.hypot(...a);
export const unit = (a) => a.map((v) => v / length(a));

/**
 * A flat place to draw on: origin, x and y direction, and the normal (straight out).
 * WHY x is horizontal: then "right" on the drawing is never up or down in the room.
 */
export function flatFrame(origin, normal) {
  const n = unit(normal);
  const x = Math.abs(n[2]) > 0.999 ? [1, 0, 0] : unit(cross([0, 0, 1], n));
  return { origin, x, y: cross(n, x), normal: n };
}

export const toFrame = ({ origin, x, y }, p) => {
  const d = sub(p, origin);
  return [dot(d, x), dot(d, y)];
};
export const fromFrame = ({ origin, x, y }, [u, v]) => add(add(origin, x, u), y, v);
