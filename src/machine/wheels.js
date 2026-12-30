// wheels.js — a machine with driven wheels gets arrows to drive it. This works out which way
// each motor must turn to go forward or around.

import { cross, dot, unit } from '../model/vec.js';

const UP = [0, 0, 1];

/** For each wheel motor: { drive, ahead (−1 … 1), side (−1 … 1) }. Null without two of them. */
export function wheelsOf(sim) {
  const { tree } = sim.assembled;
  const wheels = sim.drives.filter((d) => (d.kind === 'dc' || d.kind === 'round') && (!d.motor.brushless || d.motor.driver)).flatMap((drive) => {
    // Everything that hangs rigidly on this motor's shaft
    const group = new Set([drive.piece]);
    for (const { piece, parent, link } of tree) if (link?.kind === 'fixed' && group.has(parent)) group.add(piece);
    const wheel = [...group].find((p) => p.card?.roll);
    const axis = drive.joint.axis.map((v) => v * (drive.joint.back ? -1 : 1));
    return wheel && Math.abs(axis[2]) < 0.3 ? [{ drive, axis, at: sim.built.mass.get(wheel).centre }] : [];
  });
  if (wheels.length < 2) return null;
  const front = unit(cross(wheels[0].axis, UP));
  // Which end is the front? That of +x, or +y for a machine that lies along y.
  const sign = Math.sign(Math.abs(front[0]) > 0.5 ? front[0] : front[1]) || 1;
  const ahead = front.map((v) => v * sign);
  const left = cross(UP, ahead);
  const middle = [0, 1, 2].map((i) => wheels.reduce((s, w) => s + w.at[i], 0) / wheels.length);
  const sides = wheels.map((w) => dot(left, w.at.map((v, i) => v - middle[i])));
  const most = Math.max(...sides.map(Math.abs)) || 1;
  return {
    ahead, left,
    list: wheels.map((w, i) => ({ drive: w.drive, ahead: Math.round(dot(cross(w.axis, UP), ahead)), side: sides[i] / most })),
  };
}

/** forward and turn (to the left) from −1 to 1. */
export function steer({ list }, forward, turn) {
  for (const { drive, ahead, side } of list) drive.command = ahead * Math.max(-1, Math.min(1, forward - 0.7 * turn * side));
}
