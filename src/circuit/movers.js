// movers.js — motors and servos: the same real ones as in the library of the Model page, with the
// same numbers, so that a circuit and a machine always agree.

import { partOf } from '../library/catalogue.js';
import { coated, windingOf } from '../library/magnetics.js';
import { MOTORS } from '../library/motors.js';
import { whenOwn } from '../library/own.js';
import { Magnetic, Magnets } from '../machine/magnets.js';
import { constantsOf, strongest } from '../machine/motors.js';
import * as M from './models.js';
import * as B from './moduleModels.js';
import { choice, hot, number, slider } from './partHelp.js';
import { SYMBOLS, box } from './symbols.js';
import { write } from './values.js';

const kinds = (fits) => Object.fromEntries(MOTORS.filter((c) => c.motor && fits(c.motor)).map((c) => [c.id, { name: c.name, ...c.motor }]));

/** The toy motor without a gearbox isn't in the library: it can't move a machine. */
const TOY = { name: 'Toy motor, no gears', volts: 6, model: { ohms: 3.5, henry: 1.5e-3, push: 1 / 215, pull: 1 / 215, inertia: 8e-7, drag: 4e-7, most: 0.012 } };
export const DC = { toy: TOY, ...kinds((m) => m.type === 'dc' && !m.brushless) };
// Not a real product: usual numbers for a small one, as an example to try. Yours come in with whenOwn.
export const BRUSHLESS = { actuator: { name: 'Small robot joint, 24 V', type: 'dc', volts: 24, stall: 60, free: 150, stallAmps: 60, freeAmps: 0.5, mostAmps: 12 } };
export const SERVOS = kinds((m) => m.type === 'servo');
export const STEPPERS = kinds((m) => m.type === 'stepper');
const SOLENOIDS = kinds((m) => m.type === 'solenoid');

// How long the current of a coil needs to follow, in s per Ω. Datasheets don't say it; this is
// usual for small motors.
const SLOW = 0.4e-3;

/** What models.js needs to know about a dc motor of the library. */
function modelOf(kind) {
  if (kind.model) return kind.model;
  const c = constantsOf(kind);
  return { ohms: c.ohms, henry: SLOW * c.ohms, push: c.push, pull: c.pull, inertia: c.inertia, friction: c.friction, drag: c.brake * 0.01, most: strongest(kind) };
}

const known = new Map();
/** "coil-4x6x200x0.1x0" of the library as values of this part. deep: 0 for a round hole, else hole is its width. */
export function coilValues(id) {
  const { coil: spec } = partOf(id);
  return { hole: spec.hole, deep: spec.deep ?? 0, corner: spec.corner ?? 0, length: spec.length, turns: spec.turns, wire: Number(spec.wire), core: spec.core ? '1' : '0' };
}
/** What a coil is for a circuit: its size as in the library → { ohms, henry, most }. */
export function coilNumbers({ hole, deep = 0, corner = 0, length, turns, wire, core }) {
  turns = Math.max(1, Math.round(turns));
  const key = `${hole},${deep},${corner},${length},${turns},${wire},${core}`;
  if (!known.has(key)) {
    const loop = Number(deep) ? { deep: Number(deep), corner: Math.min(Number(corner), hole / 2, deep / 2) } : {};
    const spec = windingOf({ hole, length, turns, wire: Number(wire), ...loop }) ?? windingOf({ hole, length: coated(Number(wire)) * 1.01, turns, wire: Number(wire), ...loop });
    const coil = new Magnetic({ kind: 'coil', ...spec });
    const iron = Number(core) ? new Magnetic({ kind: 'iron', d: loop.deep ? Math.sqrt((4 / Math.PI) * (hole * loop.deep - (4 - Math.PI) * loop.corner ** 2)) : hole, length: spec.length, hole: 0 }) : null;
    const fields = new Magnets(iron ? [coil, iron] : [coil], { cores: iron ? [[coil, iron]] : [] });
    fields.look();
    if (known.size > 200) known.clear(); // a slider makes many
    known.set(key, { ohms: spec.ohms, henry: coil.air + coil.added, most: spec.mostAmps });
  }
  return known.get(key);
}

const names = (all) => Object.entries(all).map(([id, k]) => [id, k.name]);
const speedOf = (m) => (DC[m.values.kind].linear ? ['Speed', `${Math.round(m.device.speed.now * 1000)} mm/s`] : ['Speed', perMinute(m)]);
const perMinute = (m) => `${Math.round((m.device.speed.now * 60) / 2 / Math.PI)} turns/min`;

export const MOVERS = {
  motor: {
    name: 'Motor', group: 'Light, motion', words: 'dc turn fan wheel drive gear tt n20 yellow', letter: 'M', symbol: SYMBOLS.motor, pins: ['1', '2'],
    about: 'Swap the wires and it turns the other way. Starting takes much more current than running.',
    fields: [choice('kind', 'Which one', names(DC)), slider('load', 'How heavy it works')], values: { kind: 'toy', load: 20 },
    model: (p) => M.motor(p, modelOf(DC[p.kind])), label: (p) => `${DC[p.kind].volts} V`, order: (p) => DC[p.kind].name,
    facts: (m) => [speedOf(m)],
    check(m) {
      const { volts } = DC[m.values.kind];
      return Math.abs(m.volts('1', '2')) > volts * 1.5 ? { state: 'careful', text: `Made for ${volts} V. With ${write(Math.abs(m.volts('1', '2')), 'V')} it gets hot and wears out.` } : null;
    },
    foot: 'terminal2', pads: [1, 2],
  },
  brushless: {
    named: true, name: 'Brushless motor with driver', group: 'Light, motion', words: 'bldc robot actuator joint motor pwm dir foc', letter: 'M', symbol: box('Brushless', { top: ['+'], left: ['PWM', 'DIR'], bottom: ['−'], wide: 90 }), pins: ['+', '−', 'PWM', 'DIR'],
    about: 'A strong motor with its driver built in, as in the joints of walking robots. PWM says how fast, DIR which way. Yours may want other signals, for example CAN: look at its datasheet.',
    fields: [choice('kind', 'Which one', names(BRUSHLESS)), slider('load', 'How heavy it works')], values: { kind: 'actuator', load: 20 },
    model(p) {
      const kind = BRUSHLESS[p.kind];
      const { ohms, push } = constantsOf(kind);
      return B.brushless(p, M.motor(p, modelOf(kind)), { ohms, push, most: kind.mostAmps ?? kind.stallAmps, least: 0.4 * kind.volts });
    },
    label: (p) => BRUSHLESS[p.kind].name.slice(0, 16), order: (p) => BRUSHLESS[p.kind].name,
    facts: (m) => [(BRUSHLESS[m.values.kind].linear ? ['Speed', `${Math.round(m.device.speed.now * 1000)} mm/s`] : ['Speed', perMinute(m)]), ['In its coils', write(Math.abs(m.device.flow.now), 'A')]],
    check(m) {
      const { volts: made } = BRUSHLESS[m.values.kind];
      const volts = m.volts('+', '−');
      if (volts > 1.3 * made) return { state: 'bad', text: `Made for ${made} V. It gets ${write(volts, 'V')}.` };
      return volts > 0.5 && volts < 0.4 * made ? { state: 'careful', text: `Too weak: it gets ${write(volts, 'V')}, and is made for ${made} V.` } : null;
    },
    foot: 'header4', pads: [1, 2, 3, 4],
  },
  servo: {
    named: true, name: 'Servo', group: 'Light, motion', words: 'sg90 mg90s mg996r robot arm angle pwm gripper', letter: 'SV', symbol: box('Servo', { left: ['Signal', '+', '−'], wide: 60 }), pins: ['Signal', '+', '−'],
    about: 'Turns to an angle. 50 times per second it looks how long the signal is high: 1.5 ms is the middle.',
    fields: [choice('kind', 'Which one', names(SERVOS))], values: { kind: 'servo-sg90' },
    model(p) {
      const { free, freeAmps, round, linear } = SERVOS[p.kind];
      return M.servo({ fast: linear ? 600 : free * 6, draws: 2.2 * freeAmps, round: Boolean(round) });
    },
    label: (p) => SERVOS[p.kind].name.replace(/^.*servo /i, '').replace(/^Gripper.*/, 'Gripper').slice(0, 16), order: (p) => SERVOS[p.kind].name,
    facts: (m) => [SERVOS[m.values.kind].round ? ['Wants', m.device.wish === null ? 'no signal' : `${Math.round(m.device.wish * 100)}% speed`] : ['Angle', `${Math.round((m.device.angle * (SERVOS[m.values.kind].range ?? 180)) / 180)}°`]],
    check(m) {
      const volts = m.volts('+', '−');
      const { volts: made, own } = SERVOS[m.values.kind];
      if (own && volts > 1.25 * made) return { state: 'bad', text: `Made for ${made} V. It gets ${write(volts, 'V')}.` };
      if (own && volts > 0.5 && volts < 0.7 * made) return { state: 'careful', text: `Weak and slow: made for ${made} V, and it gets ${write(volts, 'V')}.` };
      if (!own && volts > 7.2) return { state: 'bad', text: `Made for 5 to 6 V. It gets ${write(volts, 'V')}.` };
      return volts > 0.5 && volts < 4 ? { state: 'careful', text: `Too weak: it gets ${write(volts, 'V')}, and needs at least 4 V.` } : null;
    },
    foot: 'header3', pads: [1, 2, 3],
  },
  solenoid: {
    name: 'Solenoid', group: 'Light, motion', words: 'magnet coil push pull lock hammer', letter: 'L', symbol: box('Solenoid', { left: ['1'], right: ['2'], wide: 60 }), pins: ['1', '2'],
    about: 'A coil that pulls its core in. It takes a lot of current: switch it with a MOSFET.', fields: [], values: {},
    model: () => B.solenoid(SOLENOIDS.solenoid), label: () => '12 V', check: (m) => hot(m.watts, 14, 'this coil'), coil: true, foot: 'terminal2', pads: [1, 2],
  },
  coil: {
    named: true, name: 'Electromagnet', group: 'Light, motion', words: 'coil winding magnet own electromagnet voice actuator', letter: 'L', symbol: SYMBOLS.inductor, pins: ['1', '2'],
    about: 'A coil that you wind yourself. Swap its wires and its poles swap. On an H-bridge a program can do that. With a machine, its size comes from there.',
    fields: [number('turns', 'Turns', '', 1, 100000, 10), number('wire', 'Wire', 'mm', 0.01, 100, 0.01), number('hole', 'Hole', 'mm', 0.01, 2000, 0.5), number('deep', 'Hole, other way (0: round)', 'mm', 0, 2000, 0.5), number('corner', 'Round corners', 'mm', 0, 2000, 0.5), number('length', 'Length', 'mm', 0.01, 2000, 0.5), choice('core', 'Inside', [['0', 'nothing'], ['1', 'an iron core']])],
    values: { turns: 200, wire: 0.1, hole: 4, deep: 0, corner: 0, length: 6, core: '0' },
    model: (p) => B.winding(() => coilNumbers(p)),
    label: (p) => `${p.turns} turns`, order: (p) => `Copper wire ${p.wire} mm, ${p.turns} turns, hole ${p.hole}${p.deep ? ` × ${p.deep}` : ''} mm, ${p.length} mm long${p.core === '1' ? ', iron core' : ''}`,
    facts: (m) => [['Resistance', write(coilNumbers(m.values).ohms, 'Ω')], ['For long, at most', write(coilNumbers(m.values).most, 'A')]],
    check: (m) => { const { ohms, most } = coilNumbers(m.values); return hot(m.watts, 1.1 * ohms * most * most, 'this coil'); },
    foot: 'terminal2', pads: [1, 2],
  },
  stepper: {
    named: true, name: 'Stepper motor', group: 'Light, motion', words: 'step nema17 nema23 28byj exact 3d printer', letter: 'M', symbol: box('Stepper', { left: ['A1', 'A2', 'B1', 'B2'], wide: 60 }), pins: ['A1', 'A2', 'B1', 'B2'],
    about: 'Two coils. Changing their currents in the right order makes the shaft go from step to step. It needs a stepper driver.',
    fields: [choice('kind', 'Which one', names(STEPPERS))], values: { kind: 'stepper-17' },
    // Hold these three in the current: the coil reaches it in about 2 ms, usual for this kind
    model: (p) => { const k = STEPPERS[p.kind]; return B.stepper({ ...k, henry: 1.5e-3 * k.ohms }); },
    label: (p) => STEPPERS[p.kind].name.replace(/^.*(NEMA \d+|28BYJ-48).*$/, '$1').slice(0, 16), order: (p) => STEPPERS[p.kind].name,
    facts: (m) => [['Its field turned', `${Math.round((m.device.turned * 180) / Math.PI)}°`]],
    check(m) {
      const { amps } = STEPPERS[m.values.kind];
      const most = Math.max(Math.abs(m.amps('A1')), Math.abs(m.amps('B1')));
      return most > amps * 1.3 ? { state: 'bad', text: `${write(most, 'A')} in one coil. It is made for ${write(amps, 'A')}: set the driver lower.` } : null;
    },
    foot: 'header4', pads: [1, 2, 3, 4],
  },
};

// Your own motors can be chosen like the others, as soon as they are known.
const LISTS = { motor: DC, brushless: BRUSHLESS, servo: SERVOS, stepper: STEPPERS };
whenOwn(({ id, form }) => {
  if (!form) return; // an actuator: its motors are in the model themselves
  const { name, motor, circuit } = partOf(id) ?? {};
  if (!LISTS[circuit]) return;
  LISTS[circuit][id] = { name, ...motor, own: true };
  MOVERS[circuit].fields[0].options.push([id, name]);
});
