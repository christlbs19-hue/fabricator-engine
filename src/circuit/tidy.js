// tidy.js — arranges the parts like in the professional diagram: battery on the left, plus at the
// top, ground at the bottom, signals from left to right.

import { drawSchematic } from './schematic.js';

const snap = (v) => Math.round(v / 10) * 10;

/** Returns Map part id → { x, y, turn }. */
export async function tidy(circuit, elk) {
  const sheet = await drawSchematic(circuit, elk);
  const places = new Map(sheet.parts.map(({ part, shape, x, y }) => [part.id, { x: x * 1.1, y: y * 1.1, turn: shape.quarters ?? part.turn ?? 0 }]));
  const [xs, ys] = [[...places.values()].map((p) => p.x), [...places.values()].map((p) => p.y)];
  const middle = xs.length ? [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] : [0, 0];
  // Ground symbols: in a row below everything
  circuit.parts.filter((p) => p.type === 'ground').forEach((p, i) => places.set(p.id, { x: middle[0] + i * 60, y: Math.max(0, ...ys) + 90, turn: 0 }));
  return new Map([...places].map(([id, p]) => [id, { x: snap(p.x - middle[0]), y: snap(p.y - middle[1]), turn: p.turn }]));
}
