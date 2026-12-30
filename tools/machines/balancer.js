// balancer.js — stands on two wheels and would fall over in a tenth of a second without its program.

import { box, Builder, lines, SIDE } from './builder.js';

const AXLE = 32.5;      // height of the axle: the radius of the wheels
const BACK = -11.2;     // x of the front of the back plate. The axle is at x = 0
const BATTERY = 8.5;    // x of the middle of the battery
const WAIST = 88;       // below it, the plate is narrow: there are the wheels

export const BALANCER = {
  id: 'balancer', name: 'Balancing robot', make: balancer,
  about: 'It feels how far it leans, and drives under itself before it falls: up to 200 times a second.',
  tryThis: 'Give it a gentle push with your finger. Then change LEAN in the program, and see it fall.',
  settings: { things: [] },
};

export function balancer() {
  const b = new Builder();
  const plate = b.pull([lines([-31, 22], [31, 22], [31, WAIST], [56, WAIST + 14], [56, 156], [-56, 156], [-56, WAIST + 14], [-31, WAIST])], 4, { at: [BACK - 4, 0, 0], frame: SIDE });
  b.soft(plate, [1, 0, 0], 6, (p) => p[2] < 150);
  // The battery lies on a shelf, so that everything together is in balance right above the axle
  const shelf = b.pull([box(43, 112, BACK - 4 + 21.5, 0)], 4, { at: [0, 0, 156] });
  const body = b.name(b.join([plate, shelf]), 'Body');
  const motors = [1, -1].map((side) => b.put('motor-tt', [BACK, side * 20, AXLE + 19.3], [0, 0, -1], [1, 0, 0]));
  const wheels = motors.map((m) => {
    const outer = [false, true].map((o) => b.shaftOf(m, o)).sort((p, q) => Math.abs(q.point[1]) - Math.abs(p.point[1]))[0];
    return b.on('wheel-65', outer);
  });
  const face = (id, y, z, right = [0, 1, 0]) => b.put(id, [BACK, y, z], right, [1, 0, 0]);
  b.put('battery-2s', [BATTERY, 0, 160], [0, 1, 0]);
  face('driver-l298n', -27, 127);
  face('pico', 30, 127, [0, 0, 1]);
  const feels = face('balance-6dof', 0, 98);
  b.room(motors);
  return { b, parts: { body, motors, wheels, feels } };
}
