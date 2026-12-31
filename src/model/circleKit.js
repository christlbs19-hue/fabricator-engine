// circleKit.js — "Make an actuator": a motor of your own. Coils stand in a circle in the base, and above
// them turns a flat rotor with magnets, north and south by turns. No iron in it, so it turns freely
// without power. All in mm.

import { partOf } from '../library/catalogue.js';
import { coated } from '../library/magnetics.js';
import { HERE } from '../library/place.js';
import { ModelError } from './modeler.js';

/** With other numbers all coils would pull at the same moment, and nothing says which way to turn. */
export const magnetsFor = (coils) => [4, 6, 8, 10].filter((n) => !Number.isInteger(n / coils)); // n / 2 waves over all coils: every step between them must not be half a wave

const AIR = 0.5;    // between coils and rotor: less is stronger, but a printed disc wobbles
const UNDER = 0.6;  // the shaft ends so far above the ground, or it would rub there
const SHAFTS = [{ d: 2, bearing: '682', seat: 5, wide: 1.5 }, { d: 5, bearing: '625', seat: 16, wide: 5 }];
export const GOOD_CIRCLE = { d: 6, turns: 200, wire: 0.15, coils: 6, magnets: 8 };

/** The sizes that follow. The coils are as wide as there is room for, so they are as flat as possible. */
export function circleSizes({ d, turns, wire, coils, magnets }) {
  const flat = Math.max(2, Math.round(d / 2)); // a magnet
  const hole = Math.max(1, Number((0.35 * d).toFixed(1)));
  const thick = coated(wire);
  // As much winding in width as in height: a square is a good start
  const layers = Math.max(3, Math.round(Math.sqrt(turns)));
  const length = Math.ceil((Math.ceil(turns / layers) * thick + 0.02) * 10) / 10;
  const coil = `coil-${hole}x${Math.max(1, length)}x${turns}x${wire}x0`;
  const card = partOf(coil);
  if (!card) throw new ModelError('This coil can’t be wound. Take fewer turns or thinner wire.');
  const wide = card.round.d;
  const apart = (n, w) => w / 2 / Math.sin(Math.PI / n);
  const need = Math.max(apart(coils, wide + 0.8), apart(magnets, d + 1));
  const shaft = SHAFTS.find((s) => need - wide / 2 - 0.8 >= s.seat / 2 && need < 14) ?? SHAFTS[need < 14 ? 0 : 1];
  const far = Number(Math.max(need, wide / 2 + shaft.seat / 2 + 0.8).toFixed(2));
  return { flat, coil, wide, length: card.round.length, far, shaft };
}

const around = (n, far) => Array.from({ length: n }, (_, k) => { const a = (2 * Math.PI * k) / n; return [Number((far * Math.cos(a)).toFixed(4)), Number((far * Math.sin(a)).toFixed(4))]; });

export function circleKit(b, values) {
  const { d, coils, magnets } = values;
  const { flat, coil, wide, length, far, shaft } = circleSizes(values);
  const base = Math.max(length + 1, 2 * shaft.wide + 1);
  const outside = 2 * far + Math.max(wide, d) + 3;
  const up = (x, y, z) => ({ ...HERE, at: [x, y, z] });
  const top = (z) => ({ origin: [0, 0, z], x: [1, 0, 0], y: [0, 1, 0], normal: [0, 0, 1] });
  const below = (z) => ({ origin: [0, 0, z], x: [1, 0, 0], y: [0, -1, 0], normal: [0, 0, -1] });

  // ---- What stands still ----
  const corner = outside / 2 - 1;
  const plate = b.plate(outside + 6, outside + 6, base, { holes: [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, y]) => [x * corner, y * corner, 2.4]) });
  b.drill(plate, around(coils, far).map(([x, y]) => [x, y, wide + 0.2]), top(base), length);
  b.drill(plate, [[0, 0, shaft.d + 1.5]], top(base));
  b.drill(plate, [[0, 0, shaft.seat]], top(base), shaft.wide);
  b.drill(plate, [[0, 0, shaft.seat]], below(0), shaft.wide);
  b.name(plate, 'Base plate');
  around(coils, far).forEach(([x, y], k) => b.name(b.real(coil, up(x, y, base - length)), `Coil ${k + 1}`));
  b.real(`bearing-${shaft.bearing}`, up(0, 0, 0));
  b.real(`bearing-${shaft.bearing}`, up(0, 0, base - shaft.wide));

  // ---- What turns ----
  const from = base + AIR;
  const disc = b.round(outside, flat + 1, [0, 0, from], undefined, [[0, 0, shaft.d]]);
  b.drill(disc, around(magnets, far).map(([x, y]) => [x, -y, d]), below(from), flat);
  b.drill(disc, around(magnets, far).map(([x, y]) => [x, y, Math.round(d * 5) / 10]), top(from + flat + 1)); // windows: which pole is up, and a way to push them out
  b.name(disc, 'Output rotor');
  around(magnets, far).forEach(([x, y], k) => b.name(b.real(`magnet-${d}x${flat}x0x42x${k % 2}`, up(x, y, from)), `Magnet ${k + 1}, ${k % 2 ? 'south' : 'north'} on top`));
  b.name(b.real(`shaft-${shaft.d}x${Number((from + flat + 1 + 6 - UNDER).toFixed(1))}`, up(0, 0, UNDER)), 'Shaft');
  return {
    teeth: null,
    notes: ['Glue the coils into the base and the magnets into the rotor: north and south by turns, or it won’t turn.', 'Every coil gets an H-bridge of its own.'],
    facts: [],
  };
}
