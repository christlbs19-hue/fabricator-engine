// solids.js — the simple solids that the fit shape of a real part is made of.
//
// WHY: a maker's 3D file is a picture with thousands of triangles. For fitting, measuring and
// physics we need few, exact faces: a servo is a box, two ears and a round shaft. So every part
// in the library has such a "fit shape", and its picture only lies on top.
//
// All numbers in mm, in the part's own directions: the middle at x = y = 0, its underside at z = 0.
//   box:   { kind: 'box', min, max }
//   rod:   { kind: 'rod', from, axis, d, length, bore }     bore: a hole along its axis, or 0
//   prism: { kind: 'prism', outline: [[x, y], …], from: z, length, bore, hole }    stands along z. hole: outline of one that isn't round.
//     smooth: the same as [[wide, deep, radius of the corners], the same for its hole], for the CAD engine
//   ball:  { kind: 'ball', at, d }
//   ring:  { kind: 'ring', outline: of the hole, d: outside, from: z, length }     round the z axis

import { add, dot, length, sub, unit } from '../model/vec.js';

export const box = (min, max, color) => ({ kind: 'box', min, max, color });
/** A box by its middle (x, y), its size and its lowest z. */
export const block = ([x, y, z], [w, d, h], color) => box([x - w / 2, y - d / 2, z], [x + w / 2, y + d / 2, z + h], color);
export const rod = (from, axis, d, length, { bore = 0, color } = {}) => ({ kind: 'rod', from, axis, d, length, bore, color });
export const upright = (x, y, z, d, height, more) => rod([x, y, z], [0, 0, 1], d, height, more);
export const prism = (outline, from, length, { bore = 0, hole, smooth, color } = {}) => ({ kind: 'prism', outline, from, length, bore, color, ...(hole && { hole }), ...(smooth && { smooth }) });

export const ball = (at, d, color) => ({ kind: 'ball', at, d, color });
export const ring = (outline, d, from, length, { color } = {}) => ({ kind: 'ring', outline, d, from, length, color });

export const areaOf = (outline) => Math.abs(outline.reduce((sum, [x, y], i) => {
  const [u, v] = outline[(i + 1) % outline.length];
  return sum + x * v - u * y;
}, 0)) / 2;

/** mm³. Where two solids overlap, that space counts twice. */
export function volumeOf(solid) {
  if (solid.kind === 'box') return solid.max.reduce((v, m, i) => v * (m - solid.min[i]), 1);
  if (solid.kind === 'ball') return (Math.PI * solid.d ** 3) / 6;
  if (solid.kind === 'ring') return ((Math.PI * solid.d ** 2) / 4 - areaOf(solid.outline)) * solid.length;
  const across = solid.kind === 'rod' ? (Math.PI * solid.d ** 2) / 4 : areaOf(solid.outline);
  return (across - (solid.hole ? areaOf(solid.hole) : (Math.PI * solid.bore ** 2) / 4)) * solid.length;
}

/** The space it fills: { min, max }. */
export function limitsOf(solid) {
  if (solid.kind === 'box') return { min: solid.min, max: solid.max };
  if (solid.kind === 'ball') return { min: solid.at.map((v) => v - solid.d / 2), max: solid.at.map((v) => v + solid.d / 2) };
  if (solid.kind === 'ring') return { min: [-solid.d / 2, -solid.d / 2, solid.from], max: [solid.d / 2, solid.d / 2, solid.from + solid.length] };
  if (solid.kind === 'prism') {
    const [x, y] = [0, 1].map((i) => solid.outline.map((p) => p[i]));
    return { min: [Math.min(...x), Math.min(...y), solid.from], max: [Math.max(...x), Math.max(...y), solid.from + solid.length] };
  }
  const axis = unit(solid.axis);
  const end = add(solid.from, axis, solid.length);
  const reach = axis.map((a) => (solid.d / 2) * Math.sqrt(Math.max(0, 1 - a * a)));
  return {
    min: solid.from.map((v, i) => Math.min(v, end[i]) - reach[i]),
    max: solid.from.map((v, i) => Math.max(v, end[i]) + reach[i]),
  };
}

export function limitsOfAll(solids) {
  const all = solids.map(limitsOf);
  return {
    min: [0, 1, 2].map((i) => Math.min(...all.map((b) => b.min[i]))),
    max: [0, 1, 2].map((i) => Math.max(...all.map((b) => b.max[i]))),
  };
}

/** The same solid, bigger on all sides by "space". For making room. */
export function grown(solid, space) {
  if (solid.kind === 'box') return box(solid.min.map((v) => v - space), solid.max.map((v) => v + space));
  if (solid.kind === 'rod') return rod(add(solid.from, unit(solid.axis), -space), solid.axis, solid.d + 2 * space, solid.length + 2 * space);
  if (solid.kind === 'ball') return ball(solid.at, solid.d + 2 * space);
  if (solid.kind === 'ring') return upright(0, 0, solid.from - space, solid.d + 2 * space, solid.length + 2 * space); // what turns inside needs room too
  // Outward from the middle. Good enough: these outlines are all roughly round.
  const middle = [0, 1].map((i) => solid.outline.reduce((s, p) => s + p[i], 0) / solid.outline.length);
  const outline = solid.outline.map((p) => {
    const d = [p[0] - middle[0], p[1] - middle[1]];
    const far = Math.hypot(...d);
    return [p[0] + (d[0] / far) * space, p[1] + (d[1] / far) * space];
  });
  return prism(outline, solid.from - space, solid.length + 2 * space);
}

/**
 * How far a point is outside (more than 0) or inside (less than 0) a solid, in mm. Near a
 * corner outside it is a little too small, which doesn't matter for finding what touches.
 */
export function distanceTo(solid, p) {
  if (solid.kind === 'box') return Math.max(...p.flatMap((v, i) => [solid.min[i] - v, v - solid.max[i]]));
  if (solid.kind === 'ball') return length(sub(p, solid.at)) - solid.d / 2;
  if (solid.kind === 'rod') {
    const axis = unit(solid.axis);
    const from = sub(p, solid.from);
    const along = dot(from, axis);
    const out = length(add(from, axis, -along));
    return Math.max(-along, along - solid.length, out - solid.d / 2, solid.bore ? solid.bore / 2 - out : -Infinity);
  }
  if (solid.hole) return Math.max(solid.from - p[2], p[2] - solid.from - solid.length, toOutline(solid.outline, p), -toOutline(solid.hole, p));
  const out = Math.hypot(p[0], p[1]);
  // Far from the teeth nobody needs the exact number, and going round all of them takes long
  const [least, most] = reachOf(solid.outline);
  const up = Math.max(solid.from - p[2], p[2] - solid.from - solid.length);
  if (up > FAR) return up;
  if (solid.kind === 'ring' && out < least - FAR) return least - out;
  if (solid.kind === 'ring' && out > most + FAR) return Math.max(up, out - solid.d / 2, most - out);
  if (solid.kind !== 'ring' && out > most + FAR) return out - most;
  if (solid.kind !== 'ring' && out < least - FAR) return Math.max(up, out - least, solid.bore ? solid.bore / 2 - out : -Infinity);
  if (solid.kind === 'ring') return Math.max(solid.from - p[2], p[2] - solid.from - solid.length, out - solid.d / 2, -toOutline(solid.outline, p));
  return Math.max(solid.from - p[2], p[2] - solid.from - solid.length, solid.bore ? solid.bore / 2 - out : -Infinity, toOutline(solid.outline, p));
}

const FAR = 1; // mm
const reaches = new WeakMap();
/** The nearest and the farthest that an outline comes to the middle. */
function reachOf(outline) {
  if (!reaches.has(outline)) reaches.set(outline, [-toOutline(outline, [0, 0]), Math.max(...outline.map(([x, y]) => Math.hypot(x, y)))]);
  return reaches.get(outline);
}

function toOutline(outline, [x, y]) {
  let [near, inside] = [Infinity, false];
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length];
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    near = Math.min(near, Math.hypot(ax + t * dx - x, ay + t * dy - y));
    if ((ay > y) !== (by > y) && x < ax + ((y - ay) * dx) / dy) inside = !inside;
  });
  return inside ? -near : near;
}
