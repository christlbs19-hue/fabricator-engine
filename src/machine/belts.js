// belts.js — toothed belts. A belt isn't a part you place: it runs around two toothed pulleys that
// lie in one line, unless you take it away.
//
// Not calculated: how the belt gives, its own weight, and teeth that jump when it hangs loose.

import { add, cross, dot, length, sub, unit } from '../model/vec.js';

const TOOTH = 2; // mm between two teeth of a GT2 belt
const SIDEWAYS = 1.5; // mm: further out of line than this, a belt runs off

/** The circle on which the belt runs, at half its width. */
const circleOf = (piece) => {
  const { d, from = 0, width = 7 } = piece.card.pulley;
  return { at: add(piece.place.at, piece.place.z, from + width / 2), d, axis: piece.place.z };
};
const toothed = (piece) => piece.card?.pulley && !piece.card.pulley.smooth;

/**
 * Pairs of pulleys in one line, nearest first, no rings: { id, a, b, on, length, teeth }.
 * off: { id: true } for the belts that were taken away.
 */
export function beltsOf(pieces, off = {}) {
  const pulleys = pieces.filter(toothed);
  const pairs = pulleys.flatMap((a, i) => pulleys.slice(i + 1).flatMap((b) => {
    const [p, q] = [circleOf(a), circleOf(b)];
    const between = sub(q.at, p.at);
    const side = dot(between, p.axis);
    const far = length(add(between, p.axis, -side));
    if (Math.abs(dot(p.axis, q.axis)) < 0.999 || Math.abs(side) > SIDEWAYS || far < (p.d + q.d) / 2 + 2) return [];
    const [small, large] = [p.d, q.d].sort((x, y) => x - y).map((d) => d / 2);
    const lean = Math.asin((large - small) / far);
    const long = 2 * far * Math.cos(lean) + large * (Math.PI + 2 * lean) + small * (Math.PI - 2 * lean);
    return [{ id: `${a.key}~${b.key}`, belt: true, a, b, far, length: long, teeth: long / TOOTH, on: !off[`${a.key}~${b.key}`] }];
  }));
  pairs.sort((x, y) => x.far - y.far);
  // Three pulleys in a line: from the first to the second, and from there to the third
  const group = new Map(pulleys.map((p) => [p, p]));
  const top = (p) => { while (group.get(p) !== p) p = group.get(p); return p; };
  return pairs.filter(({ a, b }) => {
    if (top(a) === top(b)) return false;
    group.set(top(a), top(b));
    return true;
  });
}

/** Points along the belt, in mm at the start of the machine: for drawing it. */
export function beltPath({ a, b }) {
  const [p, q] = [circleOf(a), circleOf(b)];
  const n = p.axis;
  const between = sub(q.at, p.at);
  const u = unit(add(between, n, -dot(between, n)));
  const v = cross(n, u);
  const [r, s] = [p.d / 2, q.d / 2];
  const lean = Math.acos((r - s) / length(between)); // where the straight part leaves the pulley
  const arc = (at, radius, from, to) => Array.from({ length: 25 }, (_, i) => {
    const t = from + ((to - from) * i) / 24;
    return at.map((x, k) => x + radius * (Math.cos(t) * u[k] + Math.sin(t) * v[k]));
  });
  return [...arc(p.at, r, lean, 2 * Math.PI - lean), ...arc(q.at, s, -lean, lean)];
}
