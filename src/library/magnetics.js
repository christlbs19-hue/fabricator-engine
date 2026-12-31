// magnetics.js — coils, magnets and iron, in every size: the parts of a magnet drive of your own.
//
// The numbers follow from what you choose: how many layers fit, how long the wire is, and from that
// its resistance and weight. How strong they pull is not a number of one part: it depends on what
// is near, see machine/magnets.js.
//
// Which way a pole faces: with its first wire at +, the north side of a coil is on top (its own +z).
// A magnet has its north side on top too, or below if "flip" is 1.

import { upright } from './solids.js';

const UP = [0, 0, 1];
const DOWN = [0, 0, -1];
const COPPER = '#c67f45';
const IRON = '#8d959f';
export const NORTH = '#d2473d';
export const SOUTH = '#3f6fc4';

const COPPER_OHMS = 1.72e-8;  // Ω·m at 20 °C
const COPPER_WEIGHT = 8.96e-3; // g/mm³
const COOLS = 12;             // W for each m² of surface and each degree: still air, a careful estimate
const WARM = 60;              // degrees above the room that a coil may get for long

/** What magnets are sold as, and how strong they are magnetised, in T (the middle of what makers give). */
export const GRADES = { 35: 1.19, 42: 1.3, 52: 1.45 };
export const WIRES = [0.05, 0.08, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.8, 1];

const between = (v, min, max) => v >= min && v <= max;
const tidy = (v, digits = 3) => Number(v.toPrecision(digits));

/** Copper wire with its thin coat (IEC 60317, grade 1), in mm. */
export const coated = (wire) => 1.05 * wire + 0.0135;

/** Everything about a coil that follows from how it is wound. mm, Ω, g, A. */
export function windingOf({ hole, length, turns, wire }) {
  const thick = coated(wire);
  const row = Math.floor(length / thick + 1e-9); // turns next to each other
  if (row < 1) return null;
  const layers = Math.ceil(turns / row);
  const outside = hole + 2 * layers * thick;
  const wound = (turns * Math.PI * (hole + outside)) / 2;
  const across = (Math.PI / 4) * wire * wire;
  const ohms = (COPPER_OHMS * wound * 1e-3) / (across * 1e-6);
  const surface = Math.PI * outside * length + (Math.PI / 2) * (outside ** 2 - hole ** 2); // mm²
  const cools = COOLS * surface * 1e-6; // W for each degree
  return { hole, length, turns, wire, outside, layers, wound, ohms, grams: wound * across * COPPER_WEIGHT, cools, mostAmps: Math.sqrt((WARM * cools) / ohms) };
}

const lies = (d, length) => [
  { name: 'Standing', at: [0, 0, 0], dir: DOWN }, { name: 'Other side down', at: [0, 0, length], dir: UP }, { name: 'Lying', at: [0, -d / 2, length / 2], dir: [0, -1, 0] },
  { name: 'In a hole', kind: 'axis', at: [0, 0, 0], dir: DOWN, into: true, slides: true }, { name: 'In a hole, turned round', kind: 'axis', at: [0, 0, length], dir: UP, into: true, slides: true },
];
const onRod = (hole) => (hole ? [{ name: 'On a shaft', kind: 'axis', at: [0, 0, 0], dir: DOWN, gap: 0.5 }] : []);
const through = (hole, length) => (hole ? [{ at: [0, 0, 0], dir: DOWN, d: hole, length }] : []);
const roundOk = (d, length, hole) => between(d, 1, 60) && between(length, 0.5, 100) && between(hole, 0, d - 0.5);

export const MAGNETIC = {
  coil(hole, length, turns, wire, core) {
    if (!between(hole, 0.5, 60) || !between(length, 1, 100) || !Number.isInteger(turns) || !between(turns, 1, 5000) || !between(wire, 0.03, 2) || ![0, 1].includes(core)) return null;
    const coil = windingOf({ hole, length, turns, wire });
    if (!coil || coil.outside > 150) return null;
    const { outside } = coil;
    return {
      group: 'magnets', name: `Coil, ${turns} turns${core ? ', iron core' : ''}`, words: 'coil electromagnet winding solenoid copper wire inductor magnetic voice',
      about: `Wound with ${wire} mm copper wire in ${coil.layers} ${coil.layers === 1 ? 'layer' : 'layers'}. ${core ? 'The iron core makes it much stronger, but a magnet sticks to it without power too.' : 'Without a core: a magnet or a piece of iron can move through its hole.'} Its two wires say which side is north: swap them and the poles swap.`,
      unsure: 'You wind it yourself: neat layers, no bobbin. How warm it gets is an estimate.',
      solid: [upright(0, 0, 0, outside, length, { bore: hole, color: COPPER }), ...(core ? [upright(0, 0, 0, hole, length, { color: IRON })] : [])],
      round: { d: outside, length }, holes: [], bores: core ? [] : through(hole, length),
      mass: coil.grams + (core ? 7.87e-3 * (Math.PI / 4) * hole ** 2 * length : 0), puts: lies(outside, length), circuit: 'coil', coil: { ...coil, core: Boolean(core) },
    };
  },
  magnet(d, length, hole, grade, flip) {
    if (!roundOk(d, length, hole) || !GRADES[grade] || ![0, 1].includes(flip)) return null;
    const half = length / 2;
    const [low, high] = flip ? [NORTH, SOUTH] : [SOUTH, NORTH];
    return {
      group: 'magnets', name: `Magnet ${d} × ${length} mm`, words: 'magnet neodymium pole north south disc ring permanent',
      about: `A strong magnet (N${grade}), magnetised along its length${hole ? `, with a hole of ${hole} mm` : ''}. Red is its north side, blue its south side. Different colours attract each other.`,
      solid: [upright(0, 0, 0, d, half, { bore: hole, color: low }), upright(0, 0, half, d, half, { bore: hole, color: high })],
      round: { d, length }, holes: [], bores: through(hole, length), mass: 7.5e-3 * (Math.PI / 4) * (d ** 2 - hole ** 2) * length,
      puts: [...onRod(hole), ...lies(d, length)], magnet: { d, length, hole, grade, tesla: GRADES[grade], flip: Boolean(flip) },
    };
  },
  iron(d, length, hole) {
    if (!roundOk(d, length, hole)) return null;
    return {
      group: 'magnets', name: `Iron ${d} × ${length} mm`, words: 'iron steel rod core slug armature soft magnetic plunger',
      about: `Soft iron${hole ? `, with a hole of ${hole} mm` : ''}. Every magnet and every coil pulls it, whichever pole is near. Nothing pushes it away.`,
      solid: [upright(0, 0, 0, d, length, { bore: hole, color: IRON })], round: { d, length }, holes: [], bores: through(hole, length),
      mass: 7.87e-3 * (Math.PI / 4) * (d ** 2 - hole ** 2) * length, puts: [...onRod(hole), ...lies(d, length)], iron: { d, length, hole },
    };
  },
};

const size = (label, value, min, max, step = 0.5) => ({ label, value, min, max, step });
export const MAGNETIC_CHOICES = {
  coil: {
    name: 'Coil (electromagnet)', write: (...n) => `coil-${n.join('x')}`,
    fields: [size('Hole', 4, 0.5, 60), size('Length', 6, 1, 100), { label: 'Turns', value: 200, min: 1, max: 5000, step: 10, unit: '' },
      { label: 'Wire', named: true, options: WIRES.map((w) => [w, `${w} mm`]), value: 0.1 }, { label: 'In its hole', named: true, options: [[0, 'Nothing'], [1, 'Iron core']], value: 0 }],
  },
  magnet: {
    name: 'Magnet', write: (...n) => `magnet-${n.join('x')}`,
    fields: [size('Diameter', 4, 1, 60), size('Length', 4, 0.5, 100), size('Hole', 0, 0, 50),
      { label: 'Strength', named: true, options: Object.keys(GRADES).map((g) => [Number(g), `N${g}`]), value: 42 }, { label: 'North side', named: true, options: [[0, 'On top'], [1, 'Below']], value: 0 }],
  },
  iron: { name: 'Iron rod', write: (...n) => `iron-${n.join('x')}`, fields: [size('Diameter', 4, 1, 60), size('Length', 4, 0.5, 100), size('Hole', 0, 0, 50)] },
};

/** What one tap can make of it: { name, id }. Iron and magnet change places, or the poles. */
export function otherKinds({ magnet, iron }) {
  if (iron) return { swap: { name: 'Make it a magnet', id: MAGNETIC_CHOICES.magnet.write(iron.d, iron.length, iron.hole, 42, 0) } };
  if (!magnet) return {};
  const { d, length, hole, grade, flip } = magnet;
  return { swap: { name: 'Make it iron', id: MAGNETIC_CHOICES.iron.write(d, length, hole) }, flip: { name: 'Turn the poles', id: MAGNETIC_CHOICES.magnet.write(d, length, hole, grade, flip ? 0 : 1) } };
}

export function magneticFacts({ coil, magnet }) {
  if (magnet) return [['Magnetised', `${magnet.tesla} T (N${magnet.grade})`], ['North side', magnet.flip ? 'Below' : 'On top']];
  if (!coil) return [];
  const amps = coil.mostAmps;
  return [
    ['Resistance', `${tidy(coil.ohms)} Ω`], ['Wire', `${tidy(coil.wound / 1000)} m`],
    ['For long at most', `about ${tidy(amps, 2)} A (${tidy(amps * coil.ohms, 2)} V), then it gets ${WARM}° warmer than the room`],
    ['For a moment', 'much more, as long as it can cool down after'],
  ];
}
