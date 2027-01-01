// teeth.js — a gear that is put on the teeth of another one: at the right distance, with its teeth
// in the gaps. No screen here, so tests can run it.

import { gearDistance, toothTurn } from '../library/gears.js';
import { putOn } from '../library/place.js';
import { add, cross, dot, length, sub, unit } from './vec.js';

const teethOf = (card) => card?.gear ?? card?.ring ?? card?.rack;

/** Did the finger mean the teeth? Closer to the middle it means the flat side, for example for a second gear on top. */
export function meansTeeth(card, other, place, point) {
  if (!teethOf(card) || !teethOf(other) || (card.ring && !other.gear) || (card.rack && !other.gear)) return false;
  if (!other.gear) return true;
  const from = sub(point, place.at);
  return length(add(from, place.z, -dot(from, place.z))) > 0.3 * other.gear.teeth * other.gear.size;
}

/**
 * Only teeth and threads of the same size fit. The sizes of a new part, changed to those of the
 * one it is put on; or null if nothing has to fit there.
 */
export function sizesToFit(card, values, other, place, point) {
  if (card.leadnut && other?.lead) return [other.lead.d, other.lead.lead];
  if (!meansTeeth(card, other, place, point)) return null;
  const { size } = teethOf(other);
  if (teethOf(card).size === size) return values;
  if (card.rack) return [values[0], size, values[2]];
  if (card.ring) return [values[0], size, values[2], Math.max(values[3], Math.ceil((values[0] + 2.5) * size + 15))];
  return [values[0], size, values[2], Math.min(values[3], Math.floor((values[0] - 3.5) * size))];
}

/** A nut on its threaded rod: where it was tapped, or halfway. */
export function onRod(card, other, place, point) {
  const { length: long } = other.lead;
  const high = card.leadnut.length;
  const along = point ? dot(sub(point, place.at), place.z) : long / 2;
  const up = place.z[2] < -0.1 ? -1 : 1; // its flange looks up
  const from = Math.min(long - (up > 0 ? high : 0), Math.max(up > 0 ? 0 : high, Math.round(along)));
  return { goal: { point: add(place.at, place.z, from), normal: place.z.map((v) => v * up) }, put: card.puts.findIndex((p) => p.name === 'On its rod'), across: 0, up: 0 };
}

/** Where it goes: like goalFor in goals.js. */
export function besideTeeth(card, other, place, point) {
  const { z } = place;
  const put = card.puts.findIndex((p) => p.name === 'Flat');
  const from = sub(point, place.at);
  const across = add(from, z, -dot(from, z));
  const [mine, theirs] = [teethOf(card), teethOf(other)];
  if (other.rack || card.rack) return besideRack({ card, other, place, put, across, mine, theirs });
  const way = length(across) > 1e-6 ? unit(across) : place.x;
  const inside = Boolean(card.ring || other.ring);
  const far = inside ? Math.abs(theirs.teeth - mine.teeth) * mine.size / 2 : gearDistance(mine.teeth, theirs.teeth, mine.size);
  // A ring goes around the gear, so its middle is on the other side of where they touch
  const goal = { point: add(place.at, way, card.ring ? -far : far), normal: z };
  const angle = angleAround(place.x, z);
  const now = angle(putOn(card.puts[put], goal).x);
  const line = angle(way);
  let turn;
  if (card.ring) {
    // Seen from the ring: its gap goes where the gear's tooth is
    const step = 360 / mine.teeth;
    const past = ((line * theirs.teeth) / 360) % 1;
    turn = (line - past * step - now) % step;
  } else turn = toothTurn({ teethA: theirs.teeth, turnA: 0, teethB: mine.teeth, turnB: now, way: line, inside });
  return { goal, put, across: 0, up: 0, turn: Math.round(turn * 1000) / 1000, teeth: true };
}

/** Degrees around an axis, from a direction that counts as 0. */
const angleAround = (zero, axis) => { const side = cross(axis, zero); return (v) => (Math.atan2(dot(v, side), dot(v, zero)) * 180) / Math.PI; };

function besideRack({ card, other, place, put, across, mine, theirs }) {
  if (card.rack) {
    // The rack lies next to the gear, its teeth towards the middle of the gear
    const way = length(across) > 1e-6 ? unit(across) : place.x;
    const goal = { point: add(place.at, way, (theirs.teeth * theirs.size) / 2), normal: place.z };
    const angle = angleAround(place.x, place.z);
    const start = putOn(card.puts[put], goal);
    const turn = angle(way.map((v) => -v)) - angle(start.y);
    // A tooth of a rack is in its middle if it has an odd number: that one goes into a gap of the gear
    const step = 360 / theirs.teeth;
    const past = ((angle(way) / step) % 1 + 1) % 1;
    const slide = (0.5 - past + (mine.teeth % 2 ? 0 : 0.5)) * Math.PI * mine.size;
    return { goal: { ...goal, point: add(goal.point, cross(place.z, way), slide) }, put, across: 0, up: 0, turn, teeth: true };
  }
  // The gear stands over the rack's teeth, at the tapped place along it
  const along = dot(across, place.x);
  const goal = { point: add(add(place.at, place.x, along), place.y, (mine.teeth * mine.size) / 2), normal: place.z };
  const angle = angleAround(place.x, place.z);
  const now = angle(putOn(card.puts[put], goal).x);
  const pitch = Math.PI * theirs.size;
  const past = ((along / pitch + (theirs.teeth % 2 ? 0 : 0.5)) % 1 + 1) % 1; // how far past a tooth of the rack
  const step = 360 / mine.teeth;
  // At the bottom of the gear there must be a gap where the rack has a tooth
  const turn = (-90 + (0.5 - past) * step - now) % step;
  return { goal, put, across: 0, up: 0, turn, teeth: true };
}

/**
 * How far a gear has to turn, in degrees around the other's axis, so that its teeth stand in the gaps of the other.
 * mine, other: { card, place }, of which mine is a gear and other a gear or a rack.
 */
export function phaseOf(mine, other) {
  const { z, x } = other.place;
  const between = sub(mine.place.at, other.place.at);
  const flat = add(between, z, -dot(between, z));
  const [me, they] = [teethOf(mine.card), teethOf(other.card)];
  const angle = angleAround(x, z);
  const now = angle(mine.place.x);
  if (!other.card.rack) return toothTurn({ teethA: they.teeth, turnA: 0, teethB: me.teeth, turnB: now, way: angle(flat) });
  const step = 360 / me.teeth;
  const past = ((dot(flat, x) / (Math.PI * they.size) + (they.teeth % 2 ? 0 : 0.5)) % 1 + 1) % 1; // as in besideRack()
  const off = (-90 + (0.5 - past) * step - now) % step;
  return off > step / 2 ? off - step : off < -step / 2 ? off + step : off;
}

const CATCHES = 1; // sizes of a tooth: this close to where teeth fit, a dragged gear jumps there

/**
 * A gear or rack that is dragged near teeth that fit: how far it has to go instead, so that they fit exactly.
 * mine, others: { card, place }. moved: how far it is now. axes: which of the three may still change.
 * Returns { at: { x, y, z }, line, spin } or null; spin: how a gear turns into the gaps, for do_move.
 * WHY: one step of the grid is often more than a small tooth.
 */
export function intoTeeth(mine, others, moved, axes) {
  const [me, at] = [teethOf(mine.card), add(mine.place.at, moved)];
  let best = null;
  for (const other of others) {
    const { card, place } = other;
    const they = teethOf(card);
    if (!(mine.card.gear || card.gear) || Math.abs(me.size - they.size) > 1e-6 || Math.abs(dot(mine.place.z, place.z)) < 0.999) continue;
    const between = sub(at, place.at);
    const [gear, rack] = [card.gear ? they : me, [mine, { card, place }].find((t) => t.card.rack)];
    // Which way the teeth of one look at the other, and how far apart they are and should be
    const z = place.z;
    const flat = add(between, z, -dot(between, z));
    if (!rack && length(flat) < 1e-6) continue;
    const way = rack ? rack.place.y.map((v) => (rack.card === card ? v : -v)) : unit(flat);
    const right = rack ? (gear.teeth * gear.size) / 2 : gearDistance(me.teeth, they.teeth, me.size);
    if (rack && Math.abs(dot(flat, rack.place.x)) > (rack.card.rack.teeth * me.size * Math.PI) / 2) continue;
    const off = right - dot(flat, way);
    // Go there with the one axis that does the most
    const axis = [...axes].sort((i, k) => Math.abs(way[k]) - Math.abs(way[i]))[0];
    if (Math.abs(off) > CATCHES * me.size || Math.abs(way[axis]) < 0.5) continue;
    let more = off / way[axis];
    if (!rack) { // two round ones: the direction changes on the way there
      const rest = length(flat.map((v, i) => (i === axis ? 0 : v)));
      if (rest >= right) continue;
      more = Math.sign(flat[axis]) * Math.sqrt(right ** 2 - rest ** 2) - flat[axis];
    }
    if (!best || Math.abs(off) < Math.abs(best.off)) best = { off, axis, more, place, other };
  }
  if (!best) return null;
  const [x, y, z] = moved.map((v, i) => (i === best.axis ? Math.round((v + best.more) * 1e4) / 1e4 : v));
  const there = add(mine.place.at, [x, y, z]);
  const turn = mine.card.gear ? phaseOf({ ...mine, place: { ...mine.place, at: there } }, best.other) : 0;
  return { at: { x, y, z }, line: [best.place.at, there], spin: turn ? { at: mine.place.at, axis: best.place.z, angle: Math.round(turn * 1000) / 1000 } : null };
}
