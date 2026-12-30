// arm.js — a robot arm: a base that turns, a shoulder, an elbow and a gripper.

import { BACK, box, Builder, FRONT, SIDE, slot } from './builder.js';

const TOP = 46;         // the servo in the base hangs in a plate this high
const SHOULDER = 86;    // height of the shoulder's shaft
const UPPER = 100;      // from shoulder to elbow
const FORE = 40;        // from elbow to the plate of the gripper
const WALL = -20;       // y of the front of the shoulder's wall
const EARS = 26.6;      // a strong servo hangs by its ears, this high above its feet
const SHAFT = 10.2;     // and its shaft is this far from its middle

export const ARM = {
  id: 'arm', name: 'Robot arm', make: arm,
  about: 'Turns, reaches and grips. It picks up a wooden block, puts it somewhere else and brings it back.',
  tryThis: 'Open the Load tab and watch the shoulder. Then pull at the gripper with your finger.',
  settings: { things: [{ kind: 'box', size: [30, 30, 30], grams: 17, id: 1, at: [97, 0] }] },
};

export function arm() {
  const b = new Builder();
  const base = b.name(b.hollow(b.soft(b.pull([box(110, 90)], TOP), [0, 0, 1], 12), [0, 0, -1], 4), 'Base');
  const turn = b.put('servo-strong', [-SHAFT, 0, TOP - EARS]);
  const disc = b.on('horn-disc', b.shaftOf(turn));

  // What turns on it: a floor, and a wall that carries the shoulder's servo
  const low = b.m.describe(b.m.part(disc)).max[2];
  const table = b.pull([box(66, 50, 0, -9)], 4, { at: [0, 0, low] });
  b.pull([box(66, SHOULDER + 17 - low - 4, 0, (SHOULDER + 17 - low - 4) / 2)], 4, { at: [0, WALL, low + 4], frame: FRONT });
  const wall = b.m.parts.at(-1).id;
  const turret = b.name(b.join([table, wall]), 'Turntable');
  b.soft(turret, [0, 1, 0], 8, (p) => p[2] > SHOULDER);
  const shoulder = b.put('servo-strong', [-SHAFT, WALL - EARS, SHOULDER], [1, 0, 0], [0, 1, 0]);
  const discA = b.on('horn-disc', b.shaftOf(shoulder));

  const a = b.m.describe(b.m.part(discA)).max[1];
  const elbowZ = SHOULDER + UPPER;
  const upper = b.name(b.pull([slot(UPPER + 40, 32, 0, UPPER / 2 + 4, 90)], 5, { at: [0, a, SHOULDER], frame: BACK }), 'Upper arm');
  const elbow = b.put('servo-strong', [0, a + 5 - EARS, elbowZ - SHAFT], [0, 0, 1], [0, 1, 0]);
  const discB = b.on('horn-disc', b.shaftOf(elbow));

  const c = b.m.describe(b.m.part(discB)).max[1];
  // Points forward at the start: then the elbow can stretch as well as fold
  const fore = b.pull([slot(FORE + 32, 30, -(FORE - 0) / 2, 0)], 5, { at: [0, c, elbowZ], frame: BACK });
  b.cut(fore, [box(40, 40, -(FORE + 20), 0)], [0, c + 5, elbowZ], BACK);
  const hand = b.pull([box(c + 5 + 27, 30, (c + 5 - 27) / 2, 0)], 5, { at: [FORE, 0, elbowZ], frame: SIDE });
  const forearm = b.name(b.join([fore, hand]), 'Forearm');
  const grip = b.put('gripper', [FORE + 5, 0, elbowZ], [0, 1, 0], [1, 0, 0]);

  b.room([turn, shoulder, elbow]);
  return { b, parts: { base, turret, upper, forearm, turn, shoulder, elbow, grip }, sizes: { SHOULDER, UPPER, REACH: FORE + 5 + 62 } };
}
