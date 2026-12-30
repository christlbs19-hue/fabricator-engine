// cars.js — two small cars on the same chassis: one looks ahead, one follows a line.

import { box, Builder, SIDE } from './builder.js';

const DECK = 45; // height of the underside of the plate: the motors hang below it

/** A plate with two motors at the back and a ball in front, and what a car needs on top. */
function chassis() {
  const b = new Builder();
  const deck = b.name(b.soft(b.pull([box(196, 66)], 4, { at: [18, 0, DECK] }), [0, 0, 1], 12), 'Deck');
  const motors = [1, -1].map((side) => b.on('motor-tt', { point: [-40, side * 20, DECK], normal: [0, 0, -1] }, 'Lying'));
  const wheels = motors.map((m) => {
    const outer = [false, true].map((o) => b.shaftOf(m, o)).sort((p, q) => Math.abs(q.point[1]) - Math.abs(p.point[1]))[0];
    return b.on('wheel-65', outer);
  });
  const block = b.name(b.pull([box(30, 26)], 22, { at: [88, 0, DECK - 22] }), 'Block for the ball');
  b.on('caster-ball', { point: [88, 0, DECK - 22], normal: [0, 0, -1] });
  const top = DECK + 4;
  b.put('battery-2s', [-24, 0, top]);
  b.put('driver-l298n', [53, 0, top]);
  b.put('pico', [91, 0, top], [0, 1, 0]);
  return { b, deck, motors, wheels, block, top };
}

const wall = (id, x, y, long, turn = 0) => ({ kind: 'box', size: [12, long, 100], grams: 1000, still: true, color: 0x59636f, id, at: [x, y], turn });

export const ROVER = {
  id: 'rover', name: 'Car that sees walls', make: rover,
  about: 'Two motors, and two “eyes” that measure with sound. It drives around and turns away before it hits something.',
  tryThis: 'Put your own things in its way on the World tab. Then change the program: how near may it come?',
  settings: {
    things: [
      wall(1, 500, 0, 900), wall(2, -500, 0, 900), wall(3, 0, 450, 1000, 90), wall(4, 0, -450, 1000, 90),
      { kind: 'box', size: [120, 120, 90], grams: 1500, still: true, color: 0x7a6650, id: 5, at: [250, -230], turn: 30 },
    ],
  },
};

export function rover() {
  const made = chassis();
  const { b, deck, top } = made;
  const front = b.pull([box(66, 34, 0, 17)], 3, { at: [112, 0, top], frame: SIDE });
  b.soft(front, [1, 0, 0], 8, (p) => p[2] > top + 20);
  const body = b.name(b.join([deck, front]), 'Deck');
  const eyes = b.on('distance-sound', { point: [112, 0, top + 18], normal: [-1, 0, 0] }, 'Eyes through');
  b.room([eyes, ...made.motors]);
  return { ...made, parts: { body, eyes, motors: made.motors, wheels: made.wheels } };
}

export const LINER = {
  id: 'liner', name: 'Car that follows a line', make: liner,
  about: 'Two small sensors look down at the floor. The program steers so that they stay left and right of the black line.',
  tryThis: 'Make it faster in the program, until it loses the line. Where does that happen first?',
  settings: { things: [{ kind: 'line', size: [900, 600], radius: 180, thick: 20, still: true, id: 1, at: [136, 300] }] },
};

export function liner() {
  const made = chassis();
  const { b, deck } = made;
  // A foot that holds the sensors just above the floor
  const foot = b.pull([{ kind: 'outline', points: [[116, DECK + 4], [116, 14], [150, 14], [150, 18], [120, 18], [120, DECK + 4]] }], 40, { at: [0, 20, 0], frame: { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 0, 1], normal: [0, -1, 0] } });
  const body = b.name(b.join([deck, foot]), 'Deck');
  const eyes = [1, -1].map((side) => b.on('line-tcrt', { point: [136, side * 9.5, 14], normal: [0, 0, -1] }, 'Flat'));
  b.room([...made.motors]);
  return { ...made, parts: { body, eyes, motors: made.motors, wheels: made.wheels } };
}
