// goals.js — "Put on": what does a tap mean? Turns the spot under the finger into a goal:
// where the part goes ({ point, normal, along? }), which way to put it, and how far from the
// middle. No screen here, so tests can run it.

import { partOf, sizeOf } from '../library/catalogue.js';
import { goalFrame, putOn, spotOf, wayOf } from '../library/place.js';
import { limitsOfAll } from '../library/solids.js';
import { besideTeeth, meansTeeth, onRod } from './teeth.js';
import { add, dot, length, sub, toFrame, unit } from './vec.js';

const BASE = 'Base plate'; // the same in makeActuator.js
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
 * Returns { goal, put (its number in card.puts), across, up, turn?, teeth?, deep? (how deep the hole is) } or null.
 */
export function goalFor(card, { hit, face, picture, eye, whole, snap = 1 }) {
  const other = picture?.real ? partOf(picture.real) : null;
  const pick = (goal, wanted, more = {}) => ({ goal, put: Math.max(0, card.puts.findIndex(wanted)), across: 0, up: 0, ...more });

  if (other?.guide && card.rides?.guide === other.guide.type) {
    const { place } = picture;
    const [along, normal] = [wayOf(place, other.guide.axis), wayOf(place, [0, 0, 1])];
    const point = spotOf(place, [0, 0, sizeOf(other)[2]]);
    return pick({ point, normal, along }, (p) => p.name === 'On the rail', { across: rounded(dot(sub(hit.point, point), along), snap) });
  }
  if (other && meansTeeth(card, other, picture.place, hit.point)) return besideTeeth(card, other, picture.place, hit.point);
  if (other?.lead && card.leadnut) return onRod(card, other, picture.place, face && hit.point);
  const sleeve = card.puts.some((p) => isAxis(p) && !p.into);
  if (other && sleeve && !card.nut) {
    const ends = shaftEnds(other, picture.place);
    if (ends.length) return pick(nearest(ends, hit.point), (p) => isAxis(p) && !p.into);
  }
  if (other?.shaft && sleeve && !face && !card.nut) return onTip(card, other, picture.place, hit.point, pick); // "What fits" on a loose shaft
  if (other && (card.screw || card.nut)) {
    const holes = screwHoles(other, picture.place);
    if (holes.length) return pick(nearest(holes, hit.point), isAxis);
  }
  if (other && !face && card.shaft && other.bores.length) { // "What fits" on a gear: a shaft through its hole
    const [bore] = other.bores;
    const mouth = { point: spotOf(picture.place, bore.at), normal: wayOf(picture.place, bore.dir) };
    // A gear has its hole all the way through: from above it is easier to see
    if (other.print && mouth.normal[2] < -0.1) Object.assign(mouth, { point: add(mouth.point, mouth.normal, -bore.length), normal: mouth.normal.map((v) => -v) });
    return pick(mouth, (p) => isAxis(p) && p.into, { deep: bore.length });
  }
  // A shaft that fits a bearing or wheel means its hole, also when the finger hit the ring around it
  const bore = card.shaft && face && other?.bores.find((b) => Math.abs(b.d - card.shaft.d) < 0.6);
  if (bore && !(face.kind === 'round' && face.hole)) {
    const mouth = { point: spotOf(picture.place, bore.at), normal: wayOf(picture.place, bore.dir) };
    const end = { point: add(mouth.point, mouth.normal, -bore.length), normal: mouth.normal.map((v) => -v) };
    return pick(length(sub(eye, mouth.point)) < length(sub(eye, end.point)) ? mouth : end, (p) => isAxis(p) && p.into, { deep: bore.length });
  }
  if (face?.kind === 'round' && face.hole) {
    // The end of the hole that you look at
    const end = add(face.base, face.axis, face.height);
    const [near, far] = length(sub(eye, face.base)) < length(sub(eye, end)) ? [face.base, end] : [end, face.base];
    return pick({ point: near, normal: unit(sub(near, far)) }, (p) => isAxis(p) && p.into, { deep: face.height });
  }
  if (face?.kind === 'round') return onPost(card, { hit, face, picture, snap, pick });
  if (face?.kind === 'flat') {
    const goal = { point: face.centre, normal: face.normal };
    const [x, y] = toFrame(goalFrame(goal), hit.point);
    const lying = card.puts.findIndex((p) => p.name === 'Lying');
    if (face.size && card.motor?.type === 'dc' && lying >= 0 && Math.abs(face.normal[2]) > 0.9) {
      return { goal, put: lying, across: rounded(x, snap), up: rounded(y, snap), ...atEdge(card, card.puts[lying], goal, face.size, [x, y], snap) };
    }
    // A saved actuator with a base plate: what sticks out behind it needs a hole, so only on parts that can be cut
    const canCut = picture && !picture.real && !whole && card.puts.some((p) => p.name === BASE);
    return pick(goal, (p) => (canCut ? p.name === BASE : !isAxis(p) || p.into), { across: rounded(x, snap), up: rounded(y, snap) });
  }
  return pick({ point: hit.point, normal: hit.normal }, (p) => !isAxis(p) || p.into);
}

const CORNER = 15; // mm: near a corner the longer edge wins, because that is where wheels go
const NEAR = 40; // mm: closer to an edge than this, a motor means that edge

/**
 * A motor that lies on a plate, for a wheel next to the plate: its shaft points out over the
 * nearest edge, at the height where you tapped, and its side is level with that edge.
 * Returns { across, up, turn }, or nothing if no edge is near.
 */
function atEdge(card, put, goal, size, tapped, snap) {
  const frame = goalFrame(goal);
  const edges = [[1, 0], [-1, 0], [0, 1], [0, -1]].map((way) => {
    const i = way[0] ? 0 : 1;
    return { way, i, far: size[i] / 2 - way[i] * tapped[i] };
  });
  const nearestOf = (i) => edges.filter((e) => e.i === i).sort((a, b) => a.far - b.far)[0];
  const [long, short] = size[0] >= size[1] ? [nearestOf(1), nearestOf(0)] : [nearestOf(0), nearestOf(1)];
  const edge = long.far <= short.far + CORNER ? long : short;
  if (edge.far > NEAR) return null;
  const { min, max } = limitsOfAll(card.solid);
  const corners = Array.from({ length: 8 }, (_, n) => [0, 1, 2].map((k) => ((n >> k) & 1 ? max : min)[k]));
  const inFrame = (p) => [dot(sub(p, goal.point), frame.x), dot(sub(p, goal.point), frame.y)];
  const [out, along] = [edge.i, 1 - edge.i];
  const ways = [0, 90, 180, 270].flatMap((turn) => {
    const place = putOn(put, goal, { turn });
    return [card.moves, card.moves.also].filter(Boolean).flatMap((shaft) => {
      const goes = wayOf(place, shaft.axis);
      if (dot(goes, frame.x) * edge.way[0] + dot(goes, frame.y) * edge.way[1] < 0.99) return [];
      const spots = corners.map((c) => inFrame(spotOf(place, c)));
      const shift = [0, 0];
      shift[out] = edge.way[out] * (size[out] / 2 - Math.max(...spots.map((s) => s[out] * edge.way[out])));
      shift[along] = rounded(tapped[along], snap) - inFrame(spotOf(place, shaft.at))[along];
      const outside = Math.max(0, ...spots.map((s) => Math.abs(s[along] + shift[along]) - size[along] / 2));
      return [{ turn, across: rounded(shift[0], 0.01), up: rounded(shift[1], 0.01), outside }];
    });
  });
  const best = ways.sort((a, b) => a.outside - b.outside)[0]; // the way in which it stays on the plate
  return best && { turn: best.turn, across: best.across, up: best.up };
}

/** The other side of a plate, seen from this spot: the same kind of spot, or null. */
export function otherSide({ hit, face, picture, ...spot }) {
  if (face?.kind !== 'flat' || !picture) return null; // the floor has no other side
  const through = (f) => dot(sub(face.centre, f.centre), face.normal);
  const under = (f) => {
    const frame = goalFrame({ point: f.centre, normal: f.normal });
    return toFrame(frame, hit.point).slice(0, 2).every((v, i) => Math.abs(v) <= f.size[i] / 2 + 0.01);
  };
  const [back] = picture.faces.filter((f) => f.kind === 'flat' && dot(f.normal, face.normal) < -0.999 && through(f) > 0.1 && under(f)).sort((a, b) => through(a) - through(b));
  return back ? { ...spot, picture, face: back, hit: { point: add(hit.point, face.normal, -through(back)), normal: back.normal } } : null;
}

/** On the end of a loose shaft that is nearest: all of its hole on the shaft, level with the tip. */
function onTip(card, other, place, point, pick) {
  const [{ from = [0, 0, 0], axis = [0, 0, 1], length: long }] = other.solid;
  const tips = [[from, axis.map((v) => -v)], [add(from, axis, long), axis]].map(([at, out]) => ({ tip: spotOf(place, at), normal: wayOf(place, out) }));
  const { tip, normal } = tips.reduce((a, b) => (length(sub(b.tip, point)) < length(sub(a.tip, point)) ? b : a));
  const wanted = (p) => isAxis(p) && !p.into;
  const put = card.puts.find(wanted);
  const bore = card.bores.find((b) => length(sub(b.at, put.at)) < 3) ?? card.bores[0];
  return pick({ point: add(tip, normal, -Math.min(long, bore?.length ?? 0) - (put.gap ?? 0)), normal }, wanted);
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
