// place.js — where a real part is and which way it is turned: its "place".
//   { at, x, y, z }: where its own middle lies, and where its own directions x, y and z point.
//
// Also the sums for "Put on": how a part must lie so that it sits on a face, a hole or a shaft.

import { add, cross, dot, flatFrame, sub, unit } from '../model/vec.js';

export const HERE = { at: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

/** A direction of the part, as it points in the room. */
export const wayOf = ({ x, y, z }, v) => add(add(x.map((n) => n * v[0]), y, v[1]), z, v[2]);
/** A point of the part, as it lies in the room. */
export const spotOf = (place, p) => add(wayOf(place, p), place.at);
/** The other way round: a point or direction of the room, seen from the part. */
export const wayIn = ({ x, y, z }, v) => [dot(v, x), dot(v, y), dot(v, z)];
export const spotIn = (place, p) => wayIn(place, sub(p, place.at));

export const shifted = (place, by) => ({ ...place, at: add(place.at, by) });

/** v turned around an axis (length 1), in degrees. */
export function turned(v, axis, angle) {
  const a = (angle * Math.PI) / 180;
  const along = axis.map((n) => n * dot(v, axis) * (1 - Math.cos(a)));
  return add(add(v.map((n) => n * Math.cos(a)), cross(axis, v), Math.sin(a)), along);
}

export const spun = (place, axis, angle, centre) => ({
  at: add(centre, turned(sub(place.at, centre), axis, angle)),
  x: turned(place.x, axis, angle), y: turned(place.y, axis, angle), z: turned(place.z, axis, angle),
});

/** The movement that brings a part from one place to another, as the new place of the room's own middle. */
export function movement(from, to) {
  const way = (v) => wayOf(to, wayIn(from, v));
  return { at: spotOf(to, spotIn(from, [0, 0, 0])), x: way([1, 0, 0]), y: way([0, 1, 0]), z: way([0, 0, 1]) };
}
/** A place after such a movement. */
export const carried = (place, by) => ({ at: spotOf(by, place.at), x: wayOf(by, place.x), y: wayOf(by, place.y), z: wayOf(by, place.z) });

/**
 * The place on the other side of a mirror. WHY own: a mirrored servo can't be bought. But
 * nearly all parts have two equal sides themselves, so there is a way to turn a normal one
 * so that it looks like the mirror image. same: along which own direction it has two equal sides.
 */
export function mirrored(place, { origin, normal }, same = 'y') {
  const n = unit(normal);
  const flip = (v) => add(v, n, -2 * dot(v, n));
  const other = { at: add(origin, flip(sub(place.at, origin))), x: flip(place.x), y: flip(place.y), z: flip(place.z) };
  return { ...other, [same]: other[same].map((v) => -v) };
}

/** Rotation as an axis and an angle in degrees, for the CAD engine. */
export function axisAngle({ x, y, z }) {
  const cos = Math.min(1, Math.max(-1, (x[0] + y[1] + z[2] - 1) / 2));
  const angle = (Math.acos(cos) * 180) / Math.PI;
  if (angle < 1e-9) return { axis: [0, 0, 1], angle: 0 };
  if (angle < 179.99) return { axis: unit([y[2] - z[1], z[0] - x[2], x[1] - y[0]]), angle };
  // Half a turn: the axis is what stays where it is.
  const sums = [add(x, [1, 0, 0]), add(y, [0, 1, 0]), add(z, [0, 0, 1])];
  return { axis: unit(sums.sort((a, b) => dot(b, b) - dot(a, a))[0]), angle };
}

/** The flat place at a goal. along: a direction there that counts, for example that of a rail. */
export function goalFrame({ point, normal, along }) {
  return along ? { origin: point, x: along, y: cross(normal, along), normal } : flatFrame(point, normal);
}

/**
 * The place of a part that is put on something.
 * put: one of card.puts. goal: { point, normal (out of the thing), along? }: where on it.
 * move: { across, up, turn, distance }: what the person changed.
 */
export function putOn(put, goal, { across = 0, up = 0, turn = 0, distance = 0 } = {}) {
  const frame = goalFrame(goal);
  // The part's own "up" or, if that points into the thing, its own "right" shows how it is turned.
  const upright = Math.abs(put.dir[2]) < 0.9;
  const own = upright ? [0, 0, 1] : [1, 0, 0];
  const goes = turned(upright ? frame.y : frame.x, frame.normal, turn);
  const into = frame.normal.map((v) => -v);
  // Own directions (dir, own, dir × own) must land on (into, goes, into × goes).
  const side = cross(put.dir, own);
  const landed = cross(into, goes);
  const way = (v) => add(add(into.map((n) => n * dot(v, put.dir)), goes, dot(v, own)), landed, dot(v, side));
  const place = { at: [0, 0, 0], x: way([1, 0, 0]), y: way([0, 1, 0]), z: way([0, 0, 1]) };
  const spot = add(add(add(goal.point, frame.x, across), frame.y, up), frame.normal, distance + (put.gap ?? 0));
  return { ...place, at: sub(spot, wayOf(place, put.at)) };
}
