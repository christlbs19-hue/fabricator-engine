// walker.js — four legs with two servos each: one swings the leg, one lifts it.

import { box, Builder, lines, ring } from './builder.js';

const TOP = 74;        // height of the top of the plate
const HIP = 40;        // the hips are this far from the middle, both ways
const EARS = 15.9;     // small servos hang by their ears, this high above their feet
const SHAFT = 5.1;     // and their shaft is this far from their middle
const KNEE = 28;       // from hip to knee
const FOOT = [66, 5];  // where the foot stands: from the hip outwards, and its height

export const WALKER = {
  id: 'walker', name: 'Walker with four legs', make: walker,
  about: 'Eight small servos and one program. Two legs that stand opposite step at the same time.',
  tryThis: 'Change TURN in the program and it walks in a circle. On the Load tab you see which leg works hardest.',
  settings: { stand: 'free', things: [] },
};

export function walker() {
  const b = new Builder();
  const plate = b.name(b.soft(b.pull([box(116, 104)], 4, { at: [0, 0, TOP - 4] }), [0, 0, 1], 16), 'Body');
  const legs = [['Front left', 1, 1], ['Back left', -1, 1], ['Back right', -1, -1], ['Front right', 1, -1]].map(([name, sx, sy]) => leg(b, name, sx, sy));
  b.put('battery-2s', [0, 0, TOP]);
  b.put('pico', [-26, 0, TOP + 16]);
  b.put('servo-board', [32, 0, TOP + 16]);
  b.room(legs.flatMap((l) => [l.swings, l.lifts]));
  return { b, parts: { plate, legs } };
}

function leg(b, name, sx, sy) {
  const hip = [sx * HIP, sy * HIP];
  // Own directions of a leg: out (away from the middle), side (to its left), up
  const out = [sx * Math.SQRT1_2, sy * Math.SQRT1_2, 0];
  const side = [-out[1], out[0], 0];
  const at = (u, t, z) => [hip[0] + out[0] * u + side[0] * t, hip[1] + out[1] * u + side[1] * t, z];
  const flat = { x: out, y: side, normal: [0, 0, 1] };
  const upright = { x: out, y: [0, 0, 1], normal: side.map((v) => -v) }; // pulls against "side"

  const swings = b.put('servo-sg90', [hip[0] - sx * SHAFT, hip[1], TOP + EARS], [sx, 0, 0], [0, 0, -1]);
  const arm = b.on('horn-micro', b.shaftOf(swings), 0, {});
  const low = b.m.describe(b.m.part(arm)).min[2];

  // The hip: a small floor under the arm, and a wall that holds the second servo
  const knee = low - 3 - 8;
  // Cut out where the leg is, or it would bump into it when it goes up
  const floor = b.pull([lines([-9, -19], [43, -19], [43, -2], [13, -2], [13, 7], [-9, 7])], 3, { at: at(0, 0, low - 3), frame: flat });
  const wall = b.pull([box(40, 19, KNEE - SHAFT, -9.5)], 3, { at: at(0, -15, low - 3), frame: upright });
  const hipPart = b.name(b.join([floor, wall]), `${name} hip`);
  const lifts = b.put('servo-sg90', at(KNEE - SHAFT, -15 - EARS, knee), out, side);
  const arm2 = b.on('horn-micro', b.shaftOf(lifts), 0, {});

  // The leg: up a little, then down to a round foot
  const face = 15.1 - 15;
  const thick = 5;
  const [fu, fz] = FOOT;
  const shape = [[KNEE - 7, knee - 6], [KNEE + 6, knee - 6], [fu - 10, knee - 2], [fu - 4, fz], [fu + 4, fz], [fu + 5, knee + 8], [KNEE + 4, knee + 7], [KNEE - 7, knee + 6]];
  const shin = b.pull([lines(...shape)], thick, { at: at(0, face + thick, 0), frame: upright });
  const foot = b.pull([ring(9, fu, fz)], thick + 3, { at: at(0, face + thick + 1.5, 0), frame: upright });
  const legPart = b.name(b.join([shin, foot]), `${name} leg`);
  return { swings, lifts, hip: hipPart, leg: legPart, arm, arm2 };
}
