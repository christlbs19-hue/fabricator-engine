// glide.js — a magnet or a piece of iron that can slide to and fro in a hole, or on a rod.
//
// Everything else that sits in a slightly wider hole turns in it, like an axle. But a magnet between two
// coils is there to move along. In a pocket that is just as deep as the magnet it is glued.
// Lengths in mm.

import { add, cross, dot, sub, unit } from '../model/vec.js';
import { spotOf } from '../library/place.js';
import { holesOf, pinsOf } from './pieces.js';
import { pinInHole } from './touch.js';

const LOOSE = 0.1;   // the hole must be this much wider, or it is pressed in
const POCKET = 0.5;  // a hole that is not longer than this beyond the magnet is a pocket for it
const KEEPS = 1;     // so much of it always stays in the hole: further out it would fall

/** Does a (a magnet or iron) slide along b? The joint, or null: { axis, at, range, glides, why }. */
export function glide(a, b) {
  if (!a.card?.magnet && !a.card?.iron) return null;
  const inside = pinInHole(a, b);
  const around = inside ? null : pinInHole(b, a); // a ring on a rod
  const fit = inside ?? around;
  if (!fit || fit.space < LOOSE) return null;
  const { round } = a.card;
  const { axis } = fit;
  const low = dot(sub(a.place.at, fit.at), axis);
  const high = low + round.length * dot(a.place.z, axis);
  const mine = [Math.min(low, high), Math.max(low, high)]; // where a lies, along the axis
  const line = nearest(inside ? holesOf(b) : pinsOf(b), fit);
  if (!line) return null;
  const blind = [-1, 1].map((way) => wallAt(b, a, axis, way));
  if (inside && line[1] - line[0] < round.length + POCKET && (blind.some((d) => d < Infinity) || Math.abs(line[1] - line[0] - round.length) < POCKET)) return null;
  const keep = Math.min(KEEPS, round.length / 4, (line[1] - line[0]) / 4);
  const free = [line[0] + keep - mine[1], line[1] - keep - mine[0]]; // as far as it stays in the hole
  return { axis, at: fit.at, range: [Math.max(free[0], -blind[0]), Math.min(free[1], blind[1])], glides: a, why: 'It is a bit smaller than its hole, so it slides.' };
}

/** From where to where the hole (or rod) goes, seen from the middle of the fit. */
function nearest(list, { at, axis, d, space }) {
  for (const { at: from, axis: way, from: a, to: b, d: wide } of list) {
    if (Math.abs(dot(way, axis)) < 0.999 || (Math.abs(wide - d) > 1e-6 && Math.abs(wide - d - space) > 1e-6)) continue;
    const start = sub(from, at);
    const along = dot(start, axis);
    if (Math.hypot(...add(start, axis, -along)) > 1.3) continue;
    const ends = [along + a * dot(way, axis), along + b * dot(way, axis)].sort((x, y) => x - y);
    if (ends[0] <= 0.01 && ends[1] >= -0.01) return ends;
  }
  return null;
}

/** Everything that is fixed to the hole stops it too: a coil at the end, a lid. j: a joint made by glide(). */
export function stopsAt(j, groups, rootOf) {
  const mover = j.glides;
  const guide = j.a === mover ? j.b : j.a;
  if (groups.get(rootOf(mover.key)).length > 1) return; // what else hangs on it may get stuck: then bumping decides
  const sign = j.b === mover ? 1 : -1;
  j.stops = [];
  for (const other of groups.get(rootOf(guide.key))) {
    if (other === guide || !(other.mesh || other.card?.round)) continue;
    const [down, up] = [-1, 1].map((way) => wallAt(other, mover, j.axis, way));
    if (down === Infinity && up === Infinity) continue;
    j.stops.push(other);
    const free = sign > 0 ? [-down, up] : [-up, down];
    j.range = [Math.max(j.range[0], free[0]), Math.min(j.range[1], free[1])];
  }
}

/** How far a can go this way until it hits b: the bottom of its hole, a collar, or another part. */
function wallAt(b, a, axis, way) {
  const { magnet, iron, round } = a.card;
  const hole = (magnet ?? iron).hole / 2;
  const middle = spotOf(a.place, [0, 0, round.length / 2]);
  if (b.card?.round) return coilAt(b, middle, axis, way, round, hole);
  if (!b.mesh) return Infinity;
  const u = unit(cross(axis, Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const v = cross(axis, u);
  const start = add(middle, axis, way * (round.length / 2 - 0.05)); // just inside its own end
  const dir = axis.map((x) => x * way);
  let near = Infinity;
  for (const r of [hole + 0.15 * (round.d / 2 - hole), hole + 0.9 * (round.d / 2 - hole)]) for (let k = 0; k < 6; k++) {
    const angle = (Math.PI * k) / 3 + r;
    const from = start.map((x, i) => x + r * (u[i] * Math.cos(angle) + v[i] * Math.sin(angle)));
    near = Math.min(near, hits(b.mesh, from, dir));
  }
  return Math.max(0, near - 0.05);
}

/** The same for a coil, or another magnet, on one line with it. */
function coilAt(b, middle, axis, way, round, hole) {
  const off = sub(spotOf(b.place, [0, 0, b.card.round.length / 2]), middle);
  const along = dot(off, axis) * way;
  const aside = Math.hypot(...add(off, axis, -along * way));
  const { coil, magnet, iron } = b.card;
  const open = coil ? (coil.core ? 0 : coil.hole / 2) : (magnet ?? iron).hole / 2;
  if (along < 0 || Math.abs(dot(b.place.z, axis)) < 0.999 || aside + LOOSE / 2 > b.card.round.d / 2 + round.d / 2) return Infinity;
  if (aside + round.d / 2 <= open - LOOSE / 2 || hole >= aside + b.card.round.d / 2 + LOOSE / 2) return Infinity; // one goes into the other
  return Math.max(0, along - b.card.round.length / 2 - round.length / 2);
}

/** How far along a line the first triangle is (Möller and Trumbore). */
function hits({ vertices: p, triangles: t }, from, dir) {
  let best = Infinity;
  const at = (i) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
  for (let k = 0; k < t.length; k += 3) {
    const o = at(t[k]);
    const [e1, e2] = [sub(at(t[k + 1]), o), sub(at(t[k + 2]), o)];
    const h = cross(dir, e2);
    const det = dot(e1, h);
    if (Math.abs(det) < 1e-12) continue;
    const s = sub(from, o);
    const u = dot(s, h) / det;
    if (u < -1e-9 || u > 1 + 1e-9) continue;
    const q = cross(s, e1);
    const w = dot(dir, q) / det;
    if (w < -1e-9 || u + w > 1 + 1e-9) continue;
    const far = dot(e2, q) / det;
    if (far > 0) best = Math.min(best, far);
  }
  return best;
}

const attracts = (p) => p.card?.coil || p.card?.magnet || p.card?.iron;

/** What slides must not count as glued to what stops it: a coil, another magnet, or a lid on its tube. */
export function setFree(contacts) {
  for (const { a, b, glides, kind } of contacts) {
    if (!glides || kind !== 'slides') continue;
    const [piece, guide] = a.card?.round && !a.card.coil && !(b.card?.magnet || b.card?.iron) ? [a, b] : [b, a];
    const holds = (other) => contacts.some((c) => c.kind === 'fixed' && [c.a, c.b].includes(guide) && [c.a, c.b].includes(other));
    for (const c of contacts) {
      if (c.kind !== 'fixed' || c.rank !== 4 || ![c.a, c.b].includes(piece)) continue;
      const other = c.a === piece ? c.b : c.a;
      if (attracts(other) || holds(other)) Object.assign(c, { kind: 'loose', auto: 'loose', bumps: true, why: 'It only lies against it.' });
    }
  }
}
