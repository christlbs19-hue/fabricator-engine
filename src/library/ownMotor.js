// ownMotor.js — your own motor: from what you fill in ("form") to a card like those of motors.js.
//
// The form keeps exactly what you chose, so it can be opened again. All in SI-like units of the
// datasheets: N·m, turns per minute, A, V, Ω, mm, grams. For one that pushes straight: N and mm/s.
// Nothing here is a claim about a real product: the numbers are yours. What can be checked is
// checked: a motor can't give more energy than it takes (see wrongWith).

import { constantsOf, strongest } from '../machine/motors.js';
import { SCREWS } from './mechanics.js';
import { block, upright, volumeOf } from './solids.js';

const UP = [0, 0, 1];
const DARK = '#2b3038';
const BAND = '#3d6fb4';
const STEEL = '#b9bfc7';
const RPM = (2 * Math.PI) / 60;

export const TYPES = [['dc', 'Motor'], ['servo', 'Servo'], ['stepper', 'Stepper'], ['linear', 'Pushes straight']];

/** Every choice, with what it may be. The first one counts if there is something else. */
const CHOICES = {
  type: ['dc', 'servo', 'stepper', 'linear', 'solenoid'],
  by: ['torque', 'kv'],
  round: [false, true],     // a servo that keeps turning
  aims: [false, true],      // pushes straight: goes to a place, like a servo
  brushless: [false, true],
  gears: ['metal', 'plastic', 'none'],
  body: ['round', 'box', 'same'],
  out: ['shaft', 'disc', 'teeth'], // teeth: the fine ones of a servo, for its arms
  screws: [4, 2, 0],
  weighed: [false, true],   // false: the weight is an estimate
};
/** Every number: [least, most, usual]. */
const NUMBERS = {
  volts: [0.5, 600, 12], stall: [1e-5, 1e5, 1], free: [0.01, 200000, 100], stallAmps: [0.001, 2000, 3], freeAmps: [0, 500, 0.2],
  kv: [0.1, 50000, 100], ohms: [0.001, 1000, 0.5], mostAmps: [0.01, 2000, 20],
  range: [10, 3600, 180], steps: [4, 100000, 200], holding: [1e-5, 1e4, 0.4], amps: [0.01, 100, 1.5],
  ratio: [0.01, 10000, 1], good: [1, 100, 80], throw: [1, 2000, 50],
  d: [3, 1000, 30], x: [3, 1000, 40], y: [3, 1000, 40], long: [3, 2000, 50],
  shaft: [0.5, 200, 6], shaftLong: [0.5, 500, 15], disc: [3, 800, 25], thick: [0.5, 100, 4],
  screw: [2, 8, 3], across: [2, 900, 22], mass: [0.1, 200000, 100],
};

/** A form with everything in it, and nothing that makes no sense. Files come from anywhere. */
export function cleanForm(raw = {}) {
  const form = {};
  for (const [key, options] of Object.entries(CHOICES)) form[key] = options.includes(raw[key]) ? raw[key] : options[0];
  for (const [key, [least, most, usual]] of Object.entries(NUMBERS)) {
    const v = raw[key];
    form[key] = typeof v === 'number' && Number.isFinite(v) ? Math.min(most, Math.max(least, v)) : usual;
  }
  if (!SCREWS[form.screw]) form.screw = 3;
  const like = typeof raw.like === 'string' && /^[a-z0-9-]{1,40}$/.test(raw.like) && !raw.like.startsWith('mine-') ? raw.like : null;
  if (like) form.like = like;
  if (form.body === 'same' && !like) form.body = 'round';
  if (form.type === 'solenoid' && !like) form.type = 'dc';
  if (!form.weighed) form.mass = guessMass(form);
  return form;
}

/** Something to start from for each kind: usual sizes, not a real product. */
export const startOf = (type) => cleanForm({
  type,
  ...{
    dc: { volts: 12, stall: 1, free: 120, stallAmps: 3, freeAmps: 0.2, body: 'round', d: 30, long: 50, shaft: 6, shaftLong: 15, across: 20 },
    servo: { volts: 6, stall: 2, free: 60, stallAmps: 3.5, freeAmps: 0.2, body: 'box', x: 40, y: 20, long: 38, out: 'teeth', shaft: 5.9, shaftLong: 4, screws: 0 },
    stepper: { volts: 12, steps: 200, holding: 0.4, ohms: 2.8, amps: 1.7, body: 'box', x: 42.3, y: 42.3, long: 40, shaft: 5, shaftLong: 20, across: 31, gears: 'none' },
    linear: { volts: 12, stall: 200, free: 12, stallAmps: 3, freeAmps: 0.4, throw: 50, body: 'box', x: 30, y: 30, long: 120, shaft: 10, shaftLong: 15, across: 20 },
  }[type],
});

const bodyOf = ({ body, d, x, y, long }) => (body === 'round' ? upright(0, 0, 0, d, long, { color: DARK }) : block([0, 0, 0], [x, y, long], DARK));

/** Grams. Motors weigh about 3 g per cm³, servos with their plastic 2: from the ones in the library. */
const guessMass = (form) => {
  if (form.body === 'same') return form.mass;
  const g = (volumeOf(bodyOf(form)) / 1000) * (form.type === 'servo' ? 2 : 3);
  return Number(g.toPrecision(2));
};

/** What the machine calculates with: the numbers at the shaft, after the extra gearbox. */
export function motorOf(form, base = {}) {
  const { type, volts, ratio, gears, by, kv, ohms, freeAmps, round, brushless, range } = form;
  const helps = ratio === 1 ? 1 : (ratio * form.good) / 100;
  const teeth = gears === 'none' ? {} : { gears };
  if (type === 'solenoid') return { ...base, volts, ohms, force: form.stall };
  if (type === 'stepper') {
    // Heavy enough to matter only for fast starts. Like the ones in the library: about 2 % of its force, times 1e-3
    const inertia = base.inertia && base.holding === form.holding ? base.inertia : 1.8e-5 * form.holding;
    const { coils, most } = base;
    return { type, volts, steps: Math.round(form.steps * ratio), holding: form.holding * helps, ohms, amps: form.amps, inertia: inertia * ratio ** 2, ...(coils && { coils }), ...(most && { most: most / ratio }), ...teeth };
  }
  const line = type === 'linear';
  const push = 1 / (kv * RPM); // V per rad/s, and just as many N·m per A
  const [stall, free, stallAmps] = by === 'kv' && !line
    ? [push * (volts / ohms - freeAmps), kv * (volts - ohms * freeAmps), volts / ohms] : [form.stall, form.free, form.stallAmps];
  return {
    type: type === 'servo' || (line && form.aims) ? 'servo' : 'dc', volts, stall: stall * helps, free: free / ratio, stallAmps, freeAmps, ...teeth,
    ...(by === 'kv' && !line && form.mostAmps < stallAmps && { mostAmps: form.mostAmps }),
    ...(type === 'servo' && (round ? { round } : { range })), ...(line && { linear: true }), ...(brushless && type === 'dc' && { brushless, driver: true }), // its driver is built in
    ...(base.encoder && { encoder: base.encoder * ratio }),
  };
}

const short = (v) => String(Number(v.toPrecision(3)));

/** Why these numbers can't belong to one motor, in words, or null. */
export function wrongWith(form) {
  if (form.type === 'solenoid') return null;
  if (form.body !== 'same') {
    const wide = form.body === 'round' ? form.d : Math.min(form.x, form.y);
    const out = form.out === 'disc' ? form.disc : form.shaft;
    if (out > wide) return `Its ${form.out === 'disc' ? 'disc' : 'shaft'} is wider than the motor (${short(wide)} mm).`;
    if (form.screws && form.across + form.screw > wide) return `The screw holes are too far apart for a body of ${short(wide)} mm.`;
    if (form.type === 'linear' && form.long < form.throw + 5) return `To come out ${short(form.throw)} mm, the body has to be longer than that: at least ${short(form.throw + 5)} mm.`;
  }
  if (form.type === 'stepper') return null;
  const m = motorOf(form);
  if (!(m.stall > 0) || !(m.free > 0) || !(m.stallAmps > m.freeAmps)) return `It takes ${short(m.freeAmps)} A running free. When it is stuck it must take more than that.`;
  const { pull, push } = constantsOf({ ...m, stall: m.stall / (form.ratio === 1 ? 1 : form.good / 100) });
  if (pull > push * 1.03) {
    const least = m.freeAmps + ((m.stallAmps - m.freeAmps) * pull) / push;
    return `These numbers can’t belong together: it would give more energy than it takes. So strong and so fast needs at least ${short(least)} A when stuck, or more volts.`;
  }
  return null;
}

/** In plain words what comes out at the shaft. */
export function comesOut(form, base) {
  const m = motorOf(form, base);
  if (m.type === 'solenoid') return `Pulls with ${short(m.force)} N, and takes ${short(m.volts / m.ohms)} A.`;
  if (m.type === 'stepper') return `At its shaft: holds up to ${short(m.holding)} N·m, ${short(m.steps)} steps for one turn.`;
  const most = strongest(m);
  const amps = m.mostAmps ?? m.stallAmps;
  if (m.linear) return `Pushes with up to ${short(most)} N (as much as ${short(most / 9.81)} kg weighs), at most ${short(m.free)} mm per second, ${short(amps)} A.`;
  const speed = m.type === 'servo' && !m.round ? `60° in ${short(10 / m.free)} s` : `at most ${short(m.free)} turns per minute`;
  return `At its shaft: up to ${short(most)} N·m (${short(most / 0.0980665)} kg·cm), ${speed}, ${short(amps)} A.`;
}

function ownBody(form) {
  const { type, long, out, screws, screw, across, body } = form;
  const line = type === 'linear';
  const wide = body === 'round' ? form.d : form.y;
  const band = body === 'round' ? upright(0, 0, long * 0.15, form.d + 0.2, long * 0.2, { color: BAND }) : block([0, 0, long * 0.15], [form.x + 0.2, form.y + 0.2, long * 0.2], BAND);
  const corners = screws === 2 ? [[1, 0], [-1, 0]] : body === 'round' ? [[1, 0], [0, 1], [-1, 0], [0, -1]] : [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const tapped = (x, y, z, size, length) => ({ at: [x, y, z], dir: UP, d: SCREWS[size].bite, length, screw: size, tapped: true });
  const holes = screws ? corners.map(([i, j]) => tapped((i * across) / 2, (j * across) / 2, long, screw, Math.min(8, long / 3))) : [];
  const disc = out === 'disc' && !line;
  const [d, high] = disc ? [form.disc, form.thick] : [form.shaft, form.shaftLong];
  const start = long + (disc ? 0.3 : 0);
  if (disc && d >= 12) { // four holes to screw something on
    const [size, r] = [d >= 40 ? 4 : d >= 20 ? 3 : 2, d * 0.35];
    for (const [i, j] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) holes.push(tapped(i * r, j * r, start + high, size, high));
  }
  return {
    solid: [bodyOf(form), band],
    moves: {
      solid: [upright(0, 0, start, d, high, { color: STEEL }), ...(line ? [upright(0, 0, 3, form.shaft * 0.9, long - 3, { color: STEEL })] : [])],
      at: [0, 0, disc ? start + high : long + Math.min(0.5, high / 2)], axis: UP, ...(line && { slides: [0, form.throw] }),
    },
    holes,
    puts: [{ name: 'Shaft through', at: [0, 0, long], dir: UP }, { name: 'Lying', at: [0, wide / 2, long / 2], dir: [0, 1, 0] }, { name: 'Standing', at: [0, 0, 0], dir: [0, 0, -1] }],
    axle: { d, made: disc ? 'metal' : 'steel' },
    spline: out === 'teeth',
    from: 'own',
  };
}

/** The card of an own motor. partOf: to find the one it was made from. */
export function ownMotorCard({ id, name, form }, partOf) {
  const base = form.like ? partOf(form.like) : null;
  const same = form.body === 'same' && base;
  const { solid, moves, holes, puts, passage, axle, by, from } = base ?? {};
  const motor = motorOf(form, base?.motor);
  const circuit = motor.brushless ? 'brushless' : motor.type === 'dc' ? 'motor' : motor.type;
  const mass = form.weighed || !same ? form.mass : base.mass;
  return {
    bores: [], id, name, group: 'motors', mine: true, motor, circuit, mass,
    words: `my own motor actuator ${{ dc: 'dc motor', servo: 'servo', stepper: 'stepper', linear: 'linear push cylinder', solenoid: 'solenoid' }[form.type]} ${base?.words ?? ''}`,
    about: base ? `Made from “${base.name}”.` : 'Your own motor.',
    unsure: `The numbers are yours.${motor.brushless ? ' It counts as one with its driver built in.' : ''}${form.weighed || same ? '' : ' Its weight is an estimate from its size.'}${same ? '' : ' Its body is a simple shape.'}`,
    ...(same ? { solid, moves, holes, puts, passage, axle, by, from, looks: base.looks ?? base.id, spline: base.spline ?? base.id.startsWith('servo-') } : ownBody(form)),
  };
}

/** The form that gives the same motor as this card of the library: to change it. */
export function formOf(card) {
  const { motor: m, solid, mass, id } = card;
  const box = solid.map((s) => s).sort((a, b) => volumeOf(b) - volumeOf(a))[0];
  const size = box.kind === 'box' ? box.max.map((v, i) => v - box.min[i]) : [box.d ?? 30, box.d ?? 30, box.length ?? 40];
  const line = m.linear || m.type === 'solenoid';
  const rods = (card.moves?.solid ?? []).filter((s) => s.kind === 'rod');
  const shaft = rods.length ? Math.min(...rods.map((r) => r.d)) : 6;
  const long = Math.max(3, size[2]);
  const type = m.type === 'solenoid' ? 'solenoid' : line ? 'linear' : m.type;
  return cleanForm({
    ...startOf(type === 'solenoid' ? 'dc' : type), type, like: id, body: 'same', by: 'torque', aims: m.type === 'servo' && Boolean(line),
    volts: m.volts, stall: m.stall ?? m.force, free: m.free, stallAmps: m.stallAmps, freeAmps: m.freeAmps, ohms: m.ohms,
    round: Boolean(m.round), range: m.range, brushless: Boolean(m.brushless), steps: m.steps, holding: m.holding, amps: m.amps, gears: m.gears ?? 'none',
    ...(m.stall && !line && { kv: m.free / (m.volts - (m.volts / m.stallAmps) * m.freeAmps), ohms: m.volts / m.stallAmps }),
    ...(m.stallAmps && { mostAmps: m.stallAmps }),
    throw: card.moves?.slides ? card.moves.slides[1] - card.moves.slides[0] : 50,
    d: Math.max(size[0], size[1]), x: size[0], y: size[1], long, across: Math.round(0.6 * Math.min(size[0], size[1])), screws: Math.min(size[0], size[1]) >= 16 ? 4 : 0,
    shaft: Number(shaft.toFixed(2)), out: id.startsWith('servo-') ? 'teeth' : 'shaft',
    mass, weighed: true,
  });
}
