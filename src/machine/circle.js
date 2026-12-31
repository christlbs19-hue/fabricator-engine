// circle.js — coils that turn something round: when does each of them have to pull?
//
// Nobody has to say how the coils and magnets are placed. The rotor is turned once in the head of the
// computer, in small steps, and for each coil we look how hard it would turn it there. That gives a
// wave for every coil. How many waves fit into one turn, and how far the waves of the coils are
// shifted, is all that a drive has to know.

import { cross, dot, sub } from '../model/vec.js';

const STEPS = 48;
export const SHARE = 0.7;  // with three kinds of coils, always two of them are on

/** v turned about an axis (a unit vector). */
export const turned = (v, axis, angle) => { // Rodrigues' formula
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const [side, along] = [cross(axis, v), dot(axis, v) * (1 - c)];
  return v.map((x, i) => x * c + side[i] * s + axis[i] * along);
};

/** How hard the magnets turn these things about a line: N·m. */
export const torqueOn = (things, at, axis) => things.reduce((sum, t) => sum + dot(cross(sub(t.at, at), t.force), axis) + dot(t.torque, axis), 0);

/**
 * fields: a Magnets. rotor: the things that turn, about the line at (m), axis. Gives
 *   { waves: per turn, coils: [{ phase, most: N·m for 1 A }], pulls: true if there are no magnets on it,
 *     rest: N·m that it holds by itself without current } or null if the coils can't turn it.
 */
export function circleOf(fields, rotor, at, axis) {
  const { coils } = fields;
  const magnets = rotor.some((t) => t.kind === 'magnet');
  if (!coils.length || !rotor.some((t) => t.kind !== 'coil')) return null;
  const start = rotor.map((t) => ({ t, at: t.at, axis: t.axis }));
  const look = () => { fields.magnetise(30); fields.pull(); return torqueOn(rotor, at, axis); };
  const waves = coils.map(() => []);
  const still = [];
  for (let n = 0; n < STEPS; n++) {
    const angle = (2 * Math.PI * n) / STEPS;
    for (const s of start) {
      s.t.at = turned(sub(s.at, at), axis, angle).map((v, i) => v + at[i]);
      s.t.axis = turned(s.axis, axis, angle);
    }
    fields.reset();
    const rest = look();
    still.push(rest);
    coils.forEach((c, k) => {
      c.strength[0] = 1;
      waves[k].push(look() - rest);
      c.strength[0] = 0;
    });
  }
  for (const s of start) Object.assign(s.t, { at: s.at, axis: s.axis });
  fields.reset();
  const part = (wave, p) => { // how much of the wave repeats p times per turn: [cos, sin]
    let [a, b] = [0, 0];
    wave.forEach((v, n) => { const w = (2 * Math.PI * p * n) / STEPS; a += (2 / STEPS) * v * Math.cos(w); b += (2 / STEPS) * v * Math.sin(w); });
    return [a, b];
  };
  let best = { size: 0 };
  for (let p = 1; p <= STEPS / 6; p++) {
    const parts = waves.map((w) => part(w, p));
    // If all coils pull at the same moments, nothing says which way to turn. Then these waves are of no use:
    // seen with doubled angles, coils that help each other lie all around, and those that don't on one side
    const all = parts.reduce((s, [a, b]) => s + a * a + b * b, 0);
    const oneSided = Math.hypot(parts.reduce((s, [a, b]) => s + a * a - b * b, 0), parts.reduce((s, [a, b]) => s + 2 * a * b, 0)) / (all || 1);
    const size = parts.reduce((s, [a, b]) => s + Math.hypot(a, b), 0) * (1 - oneSided);
    if (size > best.size) best = { size, p, parts };
  }
  const all = Math.max(...waves.flat().map(Math.abs));
  if (all < 1e-9 || best.size < 0.1 * all) return null;
  const strongest = Math.max(...best.parts.map(([a, b]) => Math.hypot(a, b)));
  return {
    waves: best.p, pulls: !magnets, rest: Math.max(...still.map(Math.abs)),
    // idle: too far away to turn it. It belongs to something else
    coils: best.parts.map(([a, b]) => ({ phase: Math.atan2(b, a), most: Math.hypot(a, b), idle: Math.hypot(a, b) < 0.05 * strongest })),
  };
}

/** The least that the rotor is pulled forward when it runs just right, for 1 A in each coil: N·m. */
export function holdOf(circle, share = SHARE) {
  const at = (turn) => circleLevels(circle, turn, share).reduce((s, level, k) => s + level * circle.coils[k].most * Math.cos(2 * Math.PI * turn - circle.coils[k].phase), 0);
  return Math.min(...Array.from({ length: 12 }, (_, i) => at(i / 12)));
}

/**
 * How a rotor gets going: { begin: rounds per second at once, gains: so much faster in every second }.
 * WHY: without a sensor nobody notices when the magnets fall behind. A heavy rotor on weak coils needs a slow
 * start. It may use a quarter of the force that is there; the rest is for what it has to move.
 */
export function startOf({ waves, inertia }, torque) {
  const swing = Math.sqrt((Math.max(torque, 1e-12) * waves) / inertia) / 2 / Math.PI; // so often it would swing around its place
  return { begin: Math.min(10, 0.5 * swing), gains: Math.min(200, (0.25 * torque * waves) / inertia / 2 / Math.PI) };
}

/**
 * What every coil gets when the field points to "turn" (0 … 1 of one wave): −1, 0 or 1.
 * share: how much of its time it is on. A coil whose wave is highest there is on.
 */
export function circleLevels({ coils, pulls }, turn, share) {
  const edge = Math.cos((Math.PI / 2) * Math.min(1, share)) - 1e-9;
  return coils.map(({ phase, idle }) => {
    if (idle) return 0;
    const wave = Math.cos(2 * Math.PI * turn - phase);
    return wave > edge ? 1 : wave < -edge && !pulls ? -1 : 0;
  });
}
