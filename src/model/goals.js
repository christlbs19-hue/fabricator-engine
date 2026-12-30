// goals.js — "Put on": what does a tap mean? Turns the spot under the finger into a goal:
// where the part goes ({ point, normal, along? }), which way to put it, and how far from the
// middle. No screen here, so tests can run it.

import { partOf, sizeOf } from '../library/catalogue.js';
import { goalFrame, spotOf, wayOf } from '../library/place.js';
import { add, dot, length, sub, toFrame, unit } from './vec.js';

const isAxis = (put) => put.kind === 'axis';
const nearest = (list, point) => list.reduce((best, x) => (length(sub(x.point, point)) < length(sub(best.point, point)) ? x : best));

/** Where a shaft can be put on a motor or servo: one or two ends. */
const shaftEnds = ({ moves }, place) => (moves && !moves.slides && !moves.free && !moves.ball ? [moves, moves.also] : []).filter(Boolean)
  .map(({ at, axis }) => ({ point: spotOf(place, at), normal: wayOf(place, axis) }));

const screwHoles = ({ holes }, place) => holes.map((h) => ({ point: spotOf(place, h.at), normal: wayOf(place, h.dir) }));

/**
 * card: the part that is being put. hit: { point, normal } of the surface under the finger.
 * face: what is known about that face (see describe.js), or null. picture: of the part that was
 * hit, with real and place if it is a real one. eye: where the camera is. snap: in mm.
 * Returns { goal, put (its number in card.puts), across, up } or null.
 */
export function goalFor(card, { hit, face, picture, eye, snap = 1 }) {
  const other = picture?.real ? partOf(picture.real) : null;
  const pick = (goal, wanted, more = {}) => ({ goal, put: Math.max(0, card.puts.findIndex(wanted)), across: 0, up: 0, ...more });

  if (other?.guide && card.rides?.guide === other.guide.type) {
    const { place } = picture;
    const [along, normal] = [wayOf(place, other.guide.axis), wayOf(place, [0, 0, 1])];
    const point = spotOf(place, [0, 0, sizeOf(other)[2]]);
    return pick({ point, normal, along }, (p) => p.name === 'On the rail', { across: rounded(dot(sub(hit.point, point), along), snap) });
  }
  const sleeve = card.puts.some((p) => isAxis(p) && !p.into);
  if (other && sleeve && !card.nut) {
    const ends = shaftEnds(other, picture.place);
    if (ends.length) return pick(nearest(ends, hit.point), (p) => isAxis(p) && !p.into);
  }
  if (other && (card.screw || card.nut)) {
    const holes = screwHoles(other, picture.place);
    if (holes.length) return pick(nearest(holes, hit.point), isAxis);
  }
  if (face?.kind === 'round' && face.hole) {
    // The end of the hole that you look at
    const end = add(face.base, face.axis, face.height);
    const [near, far] = length(sub(eye, face.base)) < length(sub(eye, end)) ? [face.base, end] : [end, face.base];
    return pick({ point: near, normal: unit(sub(near, far)) }, (p) => isAxis(p) && p.into);
  }
  if (face?.kind === 'round') return onPost(card, { hit, face, picture, snap, pick });
  if (face?.kind === 'flat') {
    const goal = { point: face.centre, normal: face.normal };
    const [x, y] = toFrame(goalFrame(goal), hit.point);
    return pick(goal, (p) => !isAxis(p) || p.into, { across: rounded(x, snap), up: rounded(y, snap) });
  }
  return pick({ point: hit.point, normal: hit.normal }, (p) => !isAxis(p) || p.into);
}

/** On a post: against the end where it is joined to the rest. If both ends are free, where you tapped. */
function onPost(card, { hit, face, picture, snap, pick }) {
  const ends = [[face.base, face.axis.map((v) => -v)], [add(face.base, face.axis, face.height), face.axis]];
  const free = ends.map(([at, out]) => picture.faces.some((f) => f.kind === 'flat' && length(sub(f.centre, at)) < 0.05 && dot(f.normal, out) > 0.999));
  const along = dot(sub(hit.point, face.base), face.axis);
  const top = free[0] !== free[1] ? free.indexOf(true) : Number(along > face.height / 2);
  const [tip, normal] = ends[top];
  const into = card.puts.every((p) => !isAxis(p) || p.into);
  if (into) return pick({ point: tip, normal }, () => true); // it can't go over a post, so it goes on its end
  const root = free[0] && free[1] ? add(face.base, face.axis, rounded(along, snap)) : ends[1 - top][0];
  return pick({ point: root, normal }, (p) => isAxis(p) && !p.into);
}

const rounded = (mm, snap) => Math.round(Math.round(mm / snap) * snap * 1000) / 1000 || 0;
