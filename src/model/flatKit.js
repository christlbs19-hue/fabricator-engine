// flatKit.js — coil A, coil B and the magnet C again, but as flat as possible: for robots of 1 or 2 cm.
//
// Both coils lie next to each other, like two coins. C is a thin disc magnet that slides over them in a
// groove. WHY that works: one coil pulls C while the other pushes it, and both do that sideways.
// WHY only a magnet: iron would mostly be pulled down, onto the coils.
//
// From below to above: coils in their pockets, a thin floor, C in its groove, a lid. All in mm.

import { partOf } from '../library/catalogue.js';
import { windingOf } from '../library/magnetics.js';
import { ModelError } from './modeler.js';

const LOOSE = 0.4;   // the groove is so much wider than C
const ABOVE = 0.3;   // air over C
const DEEP = 0.2;    // the coils lie so much higher than the underside, or they scrape over the ground
const FLOOR = 0.3;   // between coils and C: thin, because near is strong. One or two layers of a printer
const WALL = 0.8;    // two lines of a printer
const LID = 0.6;

/** Tried out in the simulation: what to start with. */
export const GOOD_FLAT = { d: 5, turns: 200, wire: 0.08, gap: 1 };

/** The sizes that follow. The coils get as thin as they can be without getting wider than C. */
export function flatSizes({ d, turns, wire, gap }) {
  const hole = 1;
  let length = 1;
  let coil = windingOf({ hole, length, turns, wire });
  while (coil && coil.outside > 1.05 * d && length < 5) { length = Number((length + 0.1).toFixed(1)); coil = windingOf({ hole, length, turns, wire }); }
  if (!coil || coil.outside > 1.05 * d) throw new ModelError('So much wire doesn’t fit under C. Take fewer turns, thinner wire or a wider C.');
  if (coil.outside < 0.6 * d) throw new ModelError('The coils are much smaller than C. Take more turns or thicker wire.');
  const thick = Math.max(1, Math.round(d / 5 * 2) / 2);
  const apart = coil.outside / 2 + 0.05; // each coil from the middle
  const wide = Math.max(coil.outside + 0.2, d + LOOSE) + 2 * WALL;
  const long = Math.max(2 * apart + coil.outside + 0.2, d + 2 * gap) + 2 * WALL;
  const floor = DEEP + length + FLOOR;
  const high = floor + thick + ABOVE;
  return { coil: `coil-${hole}x${length}x${turns}x${wire}x0`, magnet: `magnet-${d}x${thick}x0x42x0`, outside: coil.outside, length, thick, apart, wide, long, floor, high };
}

const below = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, -1, 0], normal: [0, 0, -1] };
const lying = (x, z, up = 1) => ({ at: [x, 0, z], x: [1, 0, 0], y: [0, up, 0], z: [0, 0, up] });

/** Builds it in an empty modeler. Gives { notes, teeth }, like the others. */
export function flatKit(b, values) {
  const { d, gap } = values;
  const s = flatSizes(values);
  if (!partOf(s.coil) || !partOf(s.magnet)) throw new ModelError('These sizes don’t exist. Make C 3 mm or wider.');
  const holder = b.plate(s.long, s.wide, s.high);
  b.drill(holder, [[-s.apart, 0, s.outside + 0.2], [s.apart, 0, s.outside + 0.2]], below, DEEP + s.length);
  const slot = (part, long, wide, z, deep) => b.m.commit({
    type: 'extrude', part, frame: { origin: [0, 0, z], x: [1, 0, 0], y: [0, 1, 0], normal: [0, 0, 1] },
    shapes: [{ kind: 'rectangle', x: 0, y: 0, width: long, height: wide, angle: 0 }], ...(deep ? { distance: -deep } : { distance: 0, through: true }),
  });
  slot(holder, d + 2 * gap, d + LOOSE, s.high, s.high - s.floor);
  b.name(holder, 'Holder');
  b.name(b.real(s.coil, lying(-s.apart, DEEP)), 'Coil A');
  b.name(b.real(s.coil, lying(s.apart, DEEP)), 'Coil B');
  b.name(b.real(s.magnet, lying(0, s.floor + ABOVE / 2)), 'C, magnet');
  const lid = b.plate(s.long, s.wide, LID, { at: [0, 0, s.high] });
  slot(lid, d + 2 * gap - 1, 0.5 * d, s.high + LID); // to see C, but narrower than it
  b.name(lid, 'Lid');
  const size = [s.long, s.wide, s.high + LID].map((v) => Number(v.toFixed(1))).join(' × ');
  return {
    teeth: null,
    facts: [['Size', `${size} mm`]],
    notes: ['Glue the coils into the pockets on the underside. Put C in from above, then glue the lid on.', `The floor under C is only ${FLOOR} mm: print it flat and slowly, and take off every little hair.`, 'To let it crawl: “Let it move”, then “Crawl”.'],
  };
}
