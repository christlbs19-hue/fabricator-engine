// lift.js — a lift with two parallel bars: one servo, and the tray always stays level.

import { box, Builder, FRONT, lines, ring, SIDE, slot } from './builder.js';

const LOW = 80;     // height of the lower axles; the lower one on the left is the servo
const HIGH = 112;   // and of the upper ones
const LONG = 90;    // the bars
const EARS = 26.6;  // see arm.js
const SHAFT = 10.2;

export const LIFT = {
  id: 'lift', name: 'Lift', make: lift,
  about: 'One servo raises half a kilogram. Two parallel bars keep the tray level, all the way up.',
  tryThis: 'Open the Load tab: which bar carries the most? Then put another weight on it, on the World tab.',
  settings: { things: [{ kind: 'rod', size: [38, 38, 56], grams: 500, color: 0x7f8894, id: 1, at: [LONG, -54], z: LOW - 15 + 28 }] },
};

export function lift() {
  const b = new Builder();
  // y goes down towards you: wall 5…0, bars −18…−23, tray −24…−29
  const foot = b.soft(b.pull([box(130, 90, 10, -20)], 5), [0, 0, 1], 10);
  const wall = b.pull([box(62, 121, -10, 121 / 2 + 5)], 5, { at: [0, 5, 0], frame: FRONT });
  b.soft(wall, [0, 1, 0], 10, (p) => p[2] > 100);
  // A rib, or the wall would bend forward under the load
  const rib = b.pull([lines([-41, 5], [0, 5], [0, 75])], 5, { at: [-41, 0, 0], frame: SIDE });
  const stand = b.name(b.join([foot, wall, rib]), 'Stand');
  b.cut(stand, [ring(5, 0, HIGH)], [0, 0, 0], FRONT);
  const servo = b.put('servo-strong', [-SHAFT, EARS, LOW], [1, 0, 0], [0, -1, 0]);
  const disc = b.on('horn-disc', b.shaftOf(servo));
  const front = b.m.describe(b.m.part(disc)).min[1];

  const bar = (z, name, left) => {
    const id = b.name(b.pull([slot(LONG + 14, 14, LONG / 2, z)], 5, { at: [0, front, 0], frame: FRONT }), name);
    return b.cut(id, [...(left ? [ring(left, 0, z)] : []), ring(5.4, LONG, z)], [0, front - 5, 0], FRONT);
  };
  const lower = bar(LOW, 'Lower bar');
  const upper = bar(HIGH, 'Upper bar', 5.4);

  const back = front - 6;
  const plate = b.pull([box(26, HIGH - LOW + 34, LONG, (LOW + HIGH) / 2 - 3)], 5, { at: [0, back, 0], frame: FRONT });
  b.soft(plate, [0, 1, 0], 8, (p) => p[2] > HIGH);
  const floor = b.soft(b.pull([box(64, 60, LONG, back - 5 - 30)], 5, { at: [0, 0, LOW - 20] }), [0, 0, 1], 10, (p) => p[1] < back - 20);
  const tray = b.name(b.join([plate, floor]), 'Tray');
  b.cut(tray, [ring(5, LONG, LOW), ring(5, LONG, HIGH)], [0, back - 5, 0], FRONT);

  const pin = (x, z, y, long) => b.put(`shaft-5x${long}`, [x, y, z], [1, 0, 0], [0, -1, 0]);
  pin(0, HIGH, 5, 29);                             // in the wall, all the way to the upper bar
  pin(LONG, LOW, front, 11);
  pin(LONG, HIGH, front, 11);
  b.room([servo]);
  return { b, parts: { stand, servo, lower, upper, tray } };
}
