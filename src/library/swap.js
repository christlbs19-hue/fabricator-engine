// swap.js — another motor in the place of the one that is there. What counts is where the shaft comes
// out: that point and that direction stay, so everything that sits on the shaft still fits.

import { cross, dot, unit } from '../model/vec.js';
import { spotOf, wayOf } from './place.js';
import { limitsOf } from './solids.js';

/** Where what moves leaves the still half: { at, axis }, in the part's own directions. */
export function frontOf({ solid, moves }) {
  const axis = unit(moves.axis);
  const i = axis.findIndex((v) => Math.abs(v) > 0.9); // shafts stand straight in their part
  const at = [...moves.at];
  let top = -Infinity;
  for (const s of solid) {
    const { min, max } = limitsOf(s);
    if (at.every((v, k) => k === i || (v > min[k] - 4 && v < max[k] + 4))) top = Math.max(top, axis[i] > 0 ? max[i] : -min[i]);
  }
  if (Number.isFinite(top)) at[i] = axis[i] > 0 ? top : -top;
  return { at, axis };
}

const anySide = (axis) => unit(cross(axis, Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));

/** Where the new part has to be, if the old one is at "place". */
export function swapPlace(old, next, place) {
  if (!old.moves || !next.moves) return place;
  const [a, b] = [frontOf(old), frontOf(next)];
  let turnedTo = place;
  if (dot(a.axis, b.axis) < 0.999) {
    const [u, v] = [anySide(a.axis), anySide(b.axis)];
    const [from, to] = [[b.axis, v, cross(b.axis, v)], [a.axis, u, cross(a.axis, u)].map((w) => wayOf(place, w))];
    const way = (w) => [0, 1, 2].map((k) => from.reduce((s, f, n) => s + dot(w, f) * to[n][k], 0));
    turnedTo = { at: [0, 0, 0], x: way([1, 0, 0]), y: way([0, 1, 0]), z: way([0, 0, 1]) };
  }
  const [goal, now] = [spotOf(place, a.at), wayOf(turnedTo, b.at)];
  return { ...turnedTo, at: goal.map((v, k) => v - now[k]) };
}
