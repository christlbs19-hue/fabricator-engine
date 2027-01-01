// magnetics.js — coils, magnets and iron, in every size: the parts of a magnet drive of your own.
//
// The numbers follow from what you choose: how many layers fit, how long the wire is, and from that
// its resistance and weight. How strong they pull is not a number of one part: it depends on what
// is near, see machine/magnets.js.
//
// Which way a pole faces: with its first wire at +, the north side of a coil is on top (its own +z).
// A magnet has its north side on top too, or below if "flip" is 1.

import { rounded } from './outline.js';
import { areaOf, prism, upright } from './solids.js';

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
/** Wire that shops have. Any other thickness works here too. */
export const WIRES = [0.05, 0.08, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.8, 1];

const between = (v, min, max) => v >= min && v <= max;
// What you choose is free. These only keep out what can't be calculated or drawn.
const TINY = 0.01; // mm
const HUGE = 2000; // mm
const size_ = (...all) => all.every((v) => between(v, TINY, HUGE));
const tidy = (v, digits = 3) => Number(v.toPrecision(digits));

/** Copper wire with its thin coat (IEC 60317, grade 1), in mm. */
export const coated = (wire) => 1.05 * wire + 0.0135;

/**
 * Everything about a coil that follows from how it is wound. mm, Ω, g, A. If its hole isn't round, hole is its
 * width, and deep and corner (the radius of its corners) say the rest.
 */
export function windingOf({ hole, length, turns, wire, deep = null, corner = 0 }) {
  const thick = coated(wire);
  const row = Math.floor(length / thick + 1e-9); // turns next to each other
  if (row < 1) return null;
  const layers = Math.ceil(turns / row);
  const outside = hole + 2 * layers * thick;
  const build = layers * thick;
  // Once around: straight sides, and corners that get wider with every layer
  const around = (out) => (deep === null ? Math.PI * (hole + 2 * out) : 2 * (hole + deep) - 8 * corner + 2 * Math.PI * (corner + out));
  const inside = (out) => (deep === null ? (Math.PI / 4) * (hole + 2 * out) ** 2 : (hole + 2 * out) * (deep + 2 * out) - (4 - Math.PI) * (corner + out) ** 2);
  const wound = turns * around(build / 2);
  const across = (Math.PI / 4) * wire * wire;
  const ohms = (COPPER_OHMS * wound * 1e-3) / (across * 1e-6);
  const surface = around(build) * length + 2 * (inside(build) - inside(0)); // mm²
  const cools = COOLS * surface * 1e-6; // W for each degree
  return { hole, length, turns, wire, ...(deep !== null && { wide: hole, deep, corner }), build, outside, layers, wound, ohms, grams: wound * across * COPPER_WEIGHT, cools, mostAmps: Math.sqrt((WARM * cools) / ohms) };
}

const lies = (d, length) => [
  { name: 'Standing', at: [0, 0, 0], dir: DOWN }, { name: 'Other side down', at: [0, 0, length], dir: UP }, { name: 'Lying', at: [0, -d / 2, length / 2], dir: [0, -1, 0] },
  { name: 'In a hole', kind: 'axis', at: [0, 0, 0], dir: DOWN, into: true, slides: true }, { name: 'In a hole, turned round', kind: 'axis', at: [0, 0, length], dir: UP, into: true, slides: true },
];
const onRod = (hole) => (hole ? [{ name: 'On a shaft', kind: 'axis', at: [0, 0, 0], dir: DOWN, gap: 0.5 }] : []);
const through = (hole, length) => (hole ? [{ at: [0, 0, 0], dir: DOWN, d: hole, length }] : []);
const roundOk = (d, length, hole) => size_(d, length) && between(hole, 0, d - TINY);

const MOST_TURNS = 100000;
const layersOf = ({ layers }) => `${layers} ${layers === 1 ? 'layer' : 'layers'}`;

/** What to know before you make it. Nothing here forbids anything. */
function coilWarnings({ turns, wire, length, build, outside, ohms, mostAmps, deep, corner, hole }) {
  const thick = coated(wire);
  return [
    wire < 0.04 ? `Wire of ${wire} mm is thinner than a hair: it breaks when you wind it by hand, and hardly any shop has it.` : wire < 0.08 ? `Wire of ${wire} mm breaks easily. Wind it slowly, best with a small motor.` : null,
    wire > 1.5 ? `Wire of ${wire} mm is stiff: you need tools to bend it.` : null,
    turns > 2000 ? `${turns} turns take hours by hand.` : null,
    Math.min(hole, deep ?? hole) < 4 * wire ? 'Its hole is hardly wider than the wire: that bends too sharply.' : deep !== null && corner < wire ? 'The wire can’t bend as sharply as these corners. In reality they get a bit rounder.' : null,
    length < 2 * thick && build > 5 * thick ? 'A flat spiral: glue the turns together while you wind, or they slide apart.' : null,
    Math.min(hole, deep ?? hole, length) < 0.5 ? 'This is smaller than you can hold: you need tweezers and a magnifier.' : null,
    mostAmps * ohms > 48 ? `It needs more than ${tidy(mostAmps * ohms, 2)} V to get as strong as it can. Above 48 V that is dangerous to touch.` : null,
    outside > 200 ? 'This is a very large coil: heavy and expensive.' : null,
  ].filter(Boolean);
}
function rodWarnings({ d, length, hole }, volume, magnet) {
  const thin = Math.min(length, hole ? (d - hole) / 2 : d);
  return [
    magnet && thin < 0.5 ? `A magnet only ${tidy(thin)} mm thin breaks like glass, and few shops have it.` : !magnet && thin < 0.3 ? `Only ${tidy(thin)} mm thin: it bends easily.` : null,
    Math.min(d, length) < 1 && thin >= 0.5 ? 'This is very small: you need tweezers.' : null,
    Math.min(d, length) < 1 ? 'So small that the Machine page is less exact: where it bumps into something, it can sink in by up to 0.1 mm.' : null,
    magnet && volume > 5000 ? 'A magnet this big is dangerous: it crushes fingers, and pulls itself out of your hand.' : null,
  ].filter(Boolean);
}
const warned = (list) => list.length > 0 && { warnings: list };
/** What a coil is, whatever its hole looks like. */
const coilCard = (coil, core, more) => ({
  group: 'magnets', name: `Coil, ${coil.turns} turns${core ? ', iron core' : ''}`, words: 'coil electromagnet winding solenoid copper wire inductor magnetic voice',
  about: `Wound with ${coil.wire} mm copper wire in ${layersOf(coil)}. ${core ? 'The iron core makes it much stronger, but a magnet sticks to it without power too.' : 'Without a core: a magnet or a piece of iron can move through its hole.'} Its two wires say which side is north: swap them and the poles swap.`,
  circuit: 'coil', coil: { ...coil, core: Boolean(core) }, ...warned(coilWarnings(coil)), ...more,
});

export const MAGNETIC = {
  coil(hole, length, turns, wire, core) {
    if (!size_(hole, length, wire) || !Number.isInteger(turns) || !between(turns, 1, MOST_TURNS) || ![0, 1].includes(core)) return null;
    const coil = windingOf({ hole, length, turns, wire });
    if (!coil || coil.outside > HUGE) return null;
    const { outside } = coil;
    return coilCard(coil, core, {
      unsure: 'You wind it yourself: neat layers, no bobbin. How warm it gets is an estimate.',
      solid: [upright(0, 0, 0, outside, length, { bore: hole, color: COPPER }), ...(core ? [upright(0, 0, 0, hole, length, { color: IRON })] : [])],
      round: { d: outside, length }, holes: [], bores: core ? [] : through(hole, length),
      mass: coil.grams + (core ? 7.87e-3 * (Math.PI / 4) * hole ** 2 * length : 0), puts: lies(outside, length),
    });
  },
  /** With a rectangular hole. corner: the radius of its corners. As large as it can be, the hole is an oval. */
  coilbox(wide, deep, corner, length, turns, wire, core) {
    if (!size_(wide, deep, length, wire) || !between(corner, 0, HUGE) || !Number.isInteger(turns) || !between(turns, 1, MOST_TURNS) || ![0, 1].includes(core)) return null;
    const bend = Math.min(corner, wide / 2, deep / 2);
    const coil = windingOf({ hole: wide, deep, corner: bend, length, turns, wire });
    if (!coil || coil.outside > HUGE || deep + 2 * coil.build > HUGE) return null;
    const { build } = coil;
    const [inner, outer] = [0, build].map((out) => [wide + 2 * out, deep + 2 * out, bend + out]);
    const [hole, outline] = [inner, outer].map((v) => rounded(...v, 6));
    const flat = (at, dir, name) => ({ name, at, dir });
    return coilCard(coil, core, {
      words: 'coil electromagnet winding rectangular square oval racetrack flat copper wire magnetic',
      unsure: `You wind it yourself around a block: neat layers, no bobbin. How warm it gets is an estimate.${core ? ' For its core the calculation takes a round rod with as much iron: the longer the hole, the rougher that is.' : ''}`,
      solid: [prism(outline, 0, length, { hole, smooth: [outer, inner], color: COPPER }), ...(core ? [prism(hole, 0, length, { smooth: [inner], color: IRON })] : [])],
      holes: [], bores: [], mass: coil.grams + (core ? 7.87e-3 * areaOf(hole) * length : 0),
      puts: [flat([0, 0, 0], DOWN, 'Standing'), flat([0, 0, length], UP, 'Other side down'), flat([0, -deep / 2 - build, length / 2], [0, -1, 0], 'On its long side'), flat([-wide / 2 - build, 0, length / 2], [-1, 0, 0], 'On its short side')],
    });
  },
  magnet(d, length, hole, grade, flip) {
    if (!roundOk(d, length, hole) || !GRADES[grade] || ![0, 1].includes(flip)) return null;
    const half = length / 2;
    const volume = (Math.PI / 4) * (d ** 2 - hole ** 2) * length;
    const [low, high] = flip ? [NORTH, SOUTH] : [SOUTH, NORTH];
    return {
      group: 'magnets', name: `Magnet ${d} × ${length} mm`, words: 'magnet neodymium pole north south disc ring permanent',
      about: `A strong magnet (N${grade}), magnetised along its length${hole ? `, with a hole of ${hole} mm` : ''}. Red is its north side, blue its south side. Different colours attract each other.`,
      solid: [upright(0, 0, 0, d, half, { bore: hole, color: low }), upright(0, 0, half, d, half, { bore: hole, color: high })],
      round: { d, length }, holes: [], bores: through(hole, length), mass: 7.5e-3 * (Math.PI / 4) * (d ** 2 - hole ** 2) * length,
      puts: [...onRod(hole), ...lies(d, length)], magnet: { d, length, hole, grade, tesla: GRADES[grade], flip: Boolean(flip) }, ...warned(rodWarnings({ d, length, hole }, volume, true)),
    };
  },
  iron(d, length, hole) {
    if (!roundOk(d, length, hole)) return null;
    return {
      group: 'magnets', name: `Iron ${d} × ${length} mm`, words: 'iron steel rod core slug armature soft magnetic plunger',
      about: `Soft iron${hole ? `, with a hole of ${hole} mm` : ''}. Every magnet and every coil pulls it, whichever pole is near. Nothing pushes it away.`,
      solid: [upright(0, 0, 0, d, length, { bore: hole, color: IRON })], round: { d, length }, holes: [], bores: through(hole, length),
      mass: 7.87e-3 * (Math.PI / 4) * (d ** 2 - hole ** 2) * length, puts: [...onRod(hole), ...lies(d, length)], iron: { d, length, hole }, ...warned(rodWarnings({ d, length, hole }, 0, false)),
    };
  },
};

const size = (label, value, min = TINY, step = 0.5) => ({ label, value, min, max: HUGE, step });
const wound = [{ label: 'Turns', value: 200, min: 1, max: MOST_TURNS, step: 10, unit: '' }, size('Wire', 0.1, TINY, 0.01), { label: 'In its hole', named: true, options: [[0, 'Nothing'], [1, 'Iron core']], value: 0 }];
export const MAGNETIC_CHOICES = {
  coil: {
    name: 'Coil (electromagnet)', write: (...n) => `coil-${n.join('x')}`,
    fields: [size('Hole', 4), size('Length', 6), ...wound],
  },
  coilbox: {
    name: 'Coil, rectangular or oval', write: (...n) => `coilbox-${n.join('x')}`,
    fields: [size('Hole, width', 12), size('Hole, depth', 5), size('Round corners', 1, 0), size('Length', 4), ...wound],
  },
  magnet: {
    name: 'Magnet', write: (...n) => `magnet-${n.join('x')}`,
    fields: [size('Diameter', 4), size('Length', 4), size('Hole', 0, 0),
      { label: 'Strength', named: true, options: Object.keys(GRADES).map((g) => [Number(g), `N${g}`]), value: 42 }, { label: 'North side', named: true, options: [[0, 'On top'], [1, 'Below']], value: 0 }],
  },
  iron: { name: 'Iron rod', write: (...n) => `iron-${n.join('x')}`, fields: [size('Diameter', 4), size('Length', 4), size('Hole', 0, 0)] },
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
