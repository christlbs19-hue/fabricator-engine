// dimensions.js — where the sizes of a shape are, and which line shows each of them.
//
// A size that can stand on the model is:
//   { label, value(), set(v), unit, prefix, min }  what it is; set() gives the new tool values
//   lines(): [{ from, to, out }]   places where its line could be, in mm. "out" points away
//                                  from the shape. The page takes the one that is easy to see.
//   arrow: n                       or: it belongs to this arrow of the tool and has no line

import { LEAST } from '../library/warnings.js';
import { centreOf, turn } from './shapes.js';
import { add, dot, flatFrame, fromFrame, sub, unit } from './vec.js';

const tidy = (v) => Math.round(v * 1e4) / 1e4;
const across = (i) => [0, 1, 2].map((k) => (k === i ? 1 : 0));

/** The four long edges of a block. base: the middle of one end; u, v: half its width and depth. */
function edgesAlong(base, along, u, v) {
  return [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => {
    const aside = add(u.map((x) => a * x), v, b);
    const from = add(base, aside);
    return { from, to: add(from, along), out: unit(aside) };
  });
}

/** One line for each direction of a box: width, depth and height. */
export function boxLines({ min, max }, i) {
  const [j, k] = [0, 1, 2].filter((n) => n !== i);
  const middle = min.map((v, n) => (v + max[n]) / 2);
  const half = (n) => across(n).map((v) => (v * (max[n] - min[n])) / 2);
  return edgesAlong(middle.map((v, n) => (n === i ? min[n] : v)), across(i).map((v) => v * (max[i] - min[i])), half(j), half(k));
}

/** How far it is from a flat face straight back to the far side of its part. */
export function thicknessAt({ centre, normal }, { min, max, vertices }) {
  const i = normal.findIndex((v) => Math.abs(v) > 1 - 1e-6);
  if (i >= 0) return tidy(normal[i] > 0 ? centre[i] - min[i] : max[i] - centre[i]);
  let far = 0;
  for (let n = 0; n < vertices.length; n += 3) {
    far = Math.min(far, dot(sub([vertices[n], vertices[n + 1], vertices[n + 2]], centre), normal));
  }
  return tidy(-far);
}

/**
 * With a mirror, the far side may move too: then the size changes twice as fast.
 * plane: the live mirror, or null.
 */
export function sidesMoving({ centre, normal }, thickness, plane) {
  if (!plane || Math.abs(dot(plane.normal, normal)) < 1 - 1e-6) return 1;
  const toMirror = dot(sub(centre, plane.origin), normal);
  return Math.abs(2 * toMirror - thickness) < 1e-3 ? 2 : 1;
}

/** Lines from a flat face, moved by distance, to a far side. */
export function thicknessLines({ centre, normal, size: [w, h] }, distance, thickness) {
  const { x, y } = flatFrame(centre, normal);
  return edgesAlong(add(centre, normal, distance), normal.map((v) => -v * thickness), x.map((v) => (v * w) / 2), y.map((v) => (v * h) / 2));
}

/** Straight across a round thing, at both of its ends. */
export function diameterLines(base, axis, height, diameter) {
  const { x } = flatFrame(base, axis);
  return [0, height].map((h) => {
    const middle = add(base, axis, h);
    return { from: add(middle, x, -diameter / 2), to: add(middle, x, diameter / 2), out: null };
  });
}

/** The names of the two sides across each direction, as you see them in the front view. */
export const SIDES = [
  { label: 'Width', low: 'Left side', high: 'Right side' },
  { label: 'Depth', low: 'Front', high: 'Back' },
  { label: 'Height', low: 'Bottom', high: 'Top' },
];

/** The largest flat face at the low and high end of a part, across x, y or z. */
export function endFaces({ faces, min, max }, i) {
  const at = (sign, place) => faces
    .filter((f) => f.kind === 'flat' && f.normal[i] * sign > 1 - 1e-6 && Math.abs(f.centre[i] - place) < 1e-3)
    .sort((a, b) => b.size[0] * b.size[1] - a.size[0] * a.size[1])[0];
  return { low: at(-1, min[i]), high: at(1, max[i]) };
}

/** The sizes of a flat drawing. shape(): the shape as it is now. */
export function drawingSizes(frame, shape) {
  const { kind } = shape();
  const place = (p) => fromFrame(frame, p);
  /** Along the shape's own x or y, just outside of it on both sides. off: how far aside. */
  const beside = (long, wide, sideways) => () => {
    const { angle = 0 } = shape();
    const middle = centreOf(shape());
    const [l, w] = [long(shape()) / 2, wide(shape()) / 2];
    const at = (u, v) => place(turn(add(middle, sideways ? [v, u] : [u, v]), angle, middle));
    return [-1, 1].map((side) => {
      const [from, to] = [at(-l, side * w), at(l, side * w)];
      const inner = at(-l, 0);
      return { from, to, out: w ? unit(sub(from, inner)) : null };
    });
  };
  const size = (key, label, lines, prefix) => ({
    label, prefix, min: LEAST, lines, value: () => shape()[key], set: (v) => ({ [key]: v }),
  });
  const get = (key) => (s) => s[key];
  return {
    rectangle: () => [
      size('width', 'Width', beside(get('width'), get('height'))), size('height', 'Height', beside(get('height'), get('width'), true)),
    ],
    circle: () => [size('diameter', 'Diameter', beside(get('diameter'), () => 0), '⌀ ')],
    slot: () => [size('length', 'Whole length', beside(get('length'), get('width'))), size('width', 'Width', beside(get('width'), get('length'), true))],
    // Its flat sides are below and above.
    polygon: () => [size('size', 'Flat to flat', beside(get('size'), (s) => s.size / Math.cos(Math.PI / s.sides), true))],
    outline: () => [],
  }[kind]();
}
