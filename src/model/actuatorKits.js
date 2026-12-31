// actuatorKits.js — "Make an actuator": builds a whole one around a motor, with the same steps
// that you could do by hand. No screen here; runs next to the modeler, in the background.
//
// What comes out are ordinary parts, so afterwards everything can be opened and changed.
// Distances are what a normal 3D printer needs: 0.3–0.5 mm of air around everything that turns.

import { partOf } from '../library/catalogue.js';
import { gearDistance, toothTurn } from '../library/gears.js';
import { SCREWS } from '../library/mechanics.js';
import { HERE } from '../library/place.js';
import { limitsOfAll } from '../library/solids.js';
import { dot, sub } from './vec.js';
import { FRONT } from './builder.js';
import { ModelError } from './modeler.js';
import { circleKit } from './circleKit.js';
import { flatKit } from './flatKit.js';
import { magnetKit } from './magnetKits.js';

const UP = [0, 0, 1];
const AIR = 1; // mm between things that turn past each other
const HEAD = 3; // mm: a screw M3 that holds the motor sticks out this much
const GRIP = 3; // mm of shaft that a gear needs at least
const { free: FREE, bite: BITE } = SCREWS[3];

/** The shafts that carry what comes out, with the ball bearing for each. */
const OUTPUTS = { 5: { bearing: 625, outside: 16, wide: 5 }, 8: { bearing: 608, outside: 22, wide: 7 } };

/** Can a kit be built on this motor? It must turn round and round, with its shaft through a plate. */
export const kitMotor = (card) => Boolean(card?.moves && !card.moves.slides && !card.moves.ball && ['dc', 'stepper'].includes(card.motor?.type)
  && card.puts.some((p) => p.name === 'Shaft through') && card.moves.solid.some((s) => s.kind === 'rod' && Math.abs(dot(s.axis, card.moves.axis)) > 0.99));

/** Its shaft, seen from the face that is screwed on: { d, tip, thick: how far something wider sticks out }. */
export function shaftOf(card) {
  const { at, dir } = card.puts.find((p) => p.name === 'Shaft through');
  const { axis, solid, at: on } = card.moves;
  const high = (p) => dot(sub(p, at), axis);
  const rods = solid.filter((s) => s.kind === 'rod' && Math.abs(dot(s.axis, axis)) > 0.99)
    .map((s) => { const ends = [high(s.from), high(s.from) + s.length * dot(s.axis, axis)]; return { d: s.d, low: Math.min(...ends), high: Math.max(...ends) }; });
  const tip = Math.max(...rods.map((r) => r.high));
  const { d } = rods.filter((r) => r.high > tip - 0.01).sort((a, b) => a.d - b.d)[0];
  const { min, max } = limitsOfAll(card.solid);
  const reach = [0, 1, 2].filter((i) => Math.abs(axis[i]) < 0.5).map((i) => Math.max(max[i] - on[i], on[i] - min[i]));
  const boss = Math.max(...rods.filter((r) => r.high > 0.01).map((r) => r.d)); // the widest thing that turns above the plate
  // The rim around the shaft that stands still, up into the plate
  const rim = Math.max(0, ...card.solid.filter((r) => r.kind === 'rod' && Math.abs(dot(r.axis, axis)) > 0.99 && Math.hypot(...[0, 1, 2].filter((i) => Math.abs(axis[i]) < 0.5).map((i) => r.from[i] - on[i])) < 0.1
    && Math.max(high(r.from), high(r.from) + r.length * dot(r.axis, axis)) > 0.01).map((r) => r.d));
  return { d, tip, boss, rim, thick: Math.max(0, ...rods.filter((r) => r.d > d + 0.01).map((r) => r.high)), reach: Math.max(...reach), dir };
}

/** Teeth of a planetary gearbox that is "times" stronger: the smallest that can be put together. */
export function planetTeeth(times, bore, size) {
  const least = Math.max(12, Math.ceil((bore + 2.4) / size + 2.5));
  for (let ring = 24; ring < 200; ring++) {
    for (let sun = least; sun < ring - 2 * 11; sun++) {
      const planet = (ring - sun) / 2;
      // Three planets fit evenly only if this can be divided, and they must not touch each other
      if (!Number.isInteger(planet) || planet < 12 || (sun + ring) % 3 || Math.abs(1 + ring / sun - times) > 0.001) continue;
      if (Math.sqrt(3) * (sun + planet) * size / 2 > (planet + 2) * size + 0.5) return { sun, planet, ring };
    }
  }
  return null;
}

/** Teeth of two gears: "times" slower, and their middles at least so far apart. */
export function pairTeeth(times, bore, size, apart = 0) {
  let small = Math.max(12, Math.ceil((bore + 2.4) / size + 2.5));
  while (gearDistance(small, Math.round(small * times), size) < apart) small++;
  return { small, large: Math.round(small * times) };
}

/** Motor under a plate whose lower side is z = 0. Its shaft is at x = y = 0, the middle of the plate at x = shift. more: holes. */
function onMotor(b, motor, width, depth, more = [], shift = 0) {
  const card = partOf(motor);
  const shaft = shaftOf(card);
  const thick = shaft.tip < 12 ? 3 : 5;
  const half = [width / 2 - 6, depth / 2 - 6];
  const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, y]) => [x * half[0], y * half[1], FREE]);
  const plate = b.name(b.plate(width, depth, thick, { at: [shift, 0, 0], holes: [...corners, ...more.map(([x, y, d]) => [x - shift, y, d])] }), 'Base plate');
  const m = b.on(motor, { point: [0, 0, 0], normal: [0, 0, -1] }, 'Shaft through');
  const { point } = b.shaftOf(m);
  if (Math.hypot(point[0], point[1]) > 0.001) b.m.commit({ type: 'move', parts: [m], x: -point[0], y: -point[1], z: 0 });
  b.room([m]);
  // Room for the heads of its screws if the shaft is long enough; else flat ones that sink in
  const above = Math.max(thick, shaft.thick) + AIR;
  const heads = Math.max(above, thick + HEAD + 0.5);
  const low = shaft.tip - heads >= GRIP + 2 ? heads : above;
  if (shaft.tip - low < GRIP) throw new ModelError('The shaft of this motor is too short for a gear.');
  return { card, shaft, plate, motor: m, thick, low, sunk: low < heads };
}

/** What comes out on top: only the shaft, or a disc with screw holes on it. z: where it is free. */
function output(b, { d, from, z, disc }) {
  const end = z + AIR + (disc ? 6 : 14);
  b.on(`shaft-${d}x${Math.round(end - from)}`, { point: [0, 0, from], normal: UP }, 'Standing');
  if (!disc) return;
  const far = d === 5 ? 9 : 12;
  b.name(b.round(2 * far + 10, 6, [0, 0, z + AIR], undefined, [[0, 0, d], ...[45, 135, 225, 315].map((w) => [far * Math.cos((w * Math.PI) / 180), far * Math.sin((w * Math.PI) / 180), BITE])]), 'Output disc');
}

const strong = (card, times) => (card.motor.holding ?? card.motor.stall ?? 0) * times;
const flat = (z, x = 0, y = 0) => ({ point: [x, y, z], normal: UP });

/** Sun, three planets and a ring gear: a lot stronger in little space, and it comes out in the middle. */
function planetary(b, { motor, times, size, width, disc, closed }) {
  const { d: bore, reach } = shaftOf(partOf(motor));
  const teeth = planetTeeth(times, bore, size);
  if (!teeth) throw new ModelError(`No gears for ${times} times. Take a whole number from 3 to 8.`);
  const { sun, planet, ring } = teeth;
  const outside = Math.max(Math.ceil(ring * size + 10 * Math.max(1, size)), Math.ceil(2 * reach - 6));
  const wall = closed ? 6 : 0;
  const side = outside + 2 * wall + (closed ? 4 : 14);
  const around = outside / 2 + wall / 2;
  const sides = [[around, 0], [-around, 0], [0, around], [0, -around]];
  const { card, plate, motor: m, thick, low, shaft, sunk } = onMotor(b, motor, side, side, closed ? sides.map(([x, y]) => [x, y, FREE]) : []);
  const far = gearDistance(sun, planet, size);
  const spots = [0, 120, 240].map((way) => ({ way, x: far * Math.cos((way * Math.PI) / 180), y: far * Math.sin((way * Math.PI) / 180) }));
  b.on(`gear-${sun}x${size}x${width}x${bore}`, flat(low), 'Flat');
  b.on(`ring-${ring}x${size}x${Math.ceil(low + width - thick)}x${outside}`, flat(thick), 'Flat');
  for (const { way, x, y } of spots) b.on(`gear-${planet}x${size}x${width}x5.3`, flat(low, x, y), 'Flat', { turn: toothTurn({ teethA: sun, turnA: 0, teethB: planet, way }) });
  const d = strong(card, times) > 1.5 ? 8 : 5;
  const { bearing, outside: seat, wide } = OUTPUTS[d];
  const top = Math.max(low + width, shaft.tip) + AIR;
  b.name(b.round(2 * far + 14, 6, [0, 0, top], undefined, [...spots.map(({ x, y }) => [x, y, 5]), [0, 0, d]]), 'Planet carrier');
  for (const { x, y } of spots) b.on(`shaft-5x${Math.floor(top + 6 - low)}`, flat(top + 6 - Math.floor(top + 6 - low), x, y), 'Standing');
  const under = top + 6 + AIR; // of the lid
  if (closed) {
    const cup = b.round(outside + 2 * wall, under + wide - thick, [0, 0, thick], undefined, [[0, 0, seat]]);
    const below = { origin: [0, 0, thick], x: [1, 0, 0], y: [0, -1, 0], normal: [0, 0, -1] };
    b.drill(cup, [[0, 0, outside]], below, under - thick);
    b.drill(cup, sides.map(([x, y]) => [x, y, BITE]), below, 12);
    b.name(cup, 'Housing');
  } else bridge(b, { from: thick, under, wide, half: outside / 2 + 1, deep: Math.min(side, 30), holes: [[0, 0, seat]] });
  b.real(`bearing-${bearing}`, { ...HERE, at: [0, 0, under] });
  output(b, { d, from: top + 1, z: under + wide, disc });
  return { plate, motor: m, notes: [...(closed ? ['Four screws M3 × 12 through the base plate hold its housing.'] : []), ...(sunk ? ['Screw the motor on with flat screws that sink in: gears turn right above them.'] : [])], teeth };
}

/** A lid on two legs, in one piece. half: from the middle to the legs. */
function bridge(b, { from, under, wide, half, deep, holes, shift = 0, leg = 6 }) {
  const [a, c] = [shift - half, shift + half];
  const outline = [[a - leg, from], [a, from], [a, under], [c, under], [c, from], [c + leg, from], [c + leg, under + wide], [a - leg, under + wide]];
  const id = b.plate(0, 0, deep, { frame: FRONT, at: [0, deep / 2, 0], outline });
  b.drill(id, holes, { origin: [0, 0, under + wide], x: [1, 0, 0], y: [0, 1, 0], normal: UP });
  return b.name(id, 'Lid');
}

/** Two gears next to each other: simple, and easy to see what happens. */
function pair(b, { motor, times, size, width, disc }) {
  const { d: bore, reach, boss, rim } = shaftOf(partOf(motor));
  const card = partOf(motor);
  const d = strong(card, times) > 1.5 ? 8 : 5;
  const { bearing, outside: seat, wide } = OUTPUTS[d];
  const { small, large } = pairTeeth(times, bore, size, Math.max(boss / 2 + 5, rim / 2 + 1) + seat / 2); // the seat of the bearing is next to the shaft and its rim
  const far = gearDistance(small, large, size);
  // The output is in the middle of the room later; here the motor is
  const [left, right] = [-Math.max(reach, (small * size) / 2 + 2) - 2, far + Math.max((large * size) / 2 + size, seat / 2) + 2];
  const half = (right - left) / 2;
  const shift = (left + right) / 2;
  const deep = Math.max(2 * reach + 4, seat + 12, 44);
  const { motor: m, thick, low, shaft, sunk } = onMotor(b, motor, 2 * half + 12, deep, [], shift);
  // The lower bearing sits in a round block on the plate, or in the plate if there is no room for one
  const floor = low - AIR - wide;
  const big = low;
  if (floor < 0) throw new ModelError('The shaft of this motor is too short for this. Take the planetary gearbox.');
  const plate = b.m.parts.find((p) => p.name === 'Base plate').id;
  b.drill(plate, [[far, 0, seat]], { origin: [0, 0, thick], x: [1, 0, 0], y: [0, 1, 0], normal: UP });
  if (low - AIR > thick + 0.01) {
    b.name(b.round(seat + 8, low - AIR - thick, [far, 0, thick], undefined, [[0, 0, seat]]), 'Bearing seat');
  }
  b.real(`bearing-${bearing}`, { ...HERE, at: [far, 0, floor] });
  b.on(`gear-${small}x${size}x${width}x${bore}`, flat(low), 'Flat');
  b.on(`gear-${large}x${size}x${width}x${d}`, flat(big, far), 'Flat', { turn: toothTurn({ teethA: small, turnA: 0, teethB: large, way: 0 }) });
  const under = Math.max(low + width, shaft.tip) + AIR;
  bridge(b, { from: thick, under, wide, half, shift, deep: Math.min(deep, seat + 10), holes: [[far, 0, seat]] });
  b.real(`bearing-${bearing}`, { ...HERE, at: [far, 0, under] });
  const from = floor;
  const end = under + wide + AIR + (disc ? 6 : 14);
  b.on(`shaft-${d}x${Math.round(end - from)}`, flat(from, far), 'Standing');
  if (disc) {
    const out = d === 5 ? 9 : 12;
    b.name(b.round(2 * out + 10, 6, [far, 0, under + wide + AIR], undefined, [[0, 0, d], ...[45, 135, 225, 315].map((w) => [out * Math.cos((w * Math.PI) / 180), out * Math.sin((w * Math.PI) / 180), BITE])]), 'Output disc');
  }
  return { plate, motor: m, notes: sunk ? ['Screw the motor on with flat screws that sink in: gears turn right above them.'] : [], teeth: { small, large } };
}

/** A threaded rod: turning becomes pushing. Its table slides on two steel rods. */
function screw(b, { motor, lead, travel }) {
  const { d: bore, reach, tip } = shaftOf(partOf(motor));
  const side = 25; // from the middle to the steel rods: next to them is room for the nut
  const wide = Math.max(2 * side + 24, 2 * reach + 16);
  const deep = Math.max(44, 2 * reach + 4);
  const { motor: m, thick, low } = onMotor(b, motor, wide, deep, [[side, 0, 8], [-side, 0, 8]]);
  const joint = 12; // mm of the rod in the coupling
  const deepIn = tip - low + 0.5; // all of the shaft of the motor
  const coupling = b.round(Math.max(18, bore + 10), deepIn + joint, [0, 0, low], undefined, [[0, 0, bore]]);
  b.drill(coupling, [[0, 0, 8]], { origin: [0, 0, low + deepIn + joint], x: [1, 0, 0], y: [0, 1, 0], normal: UP }, joint);
  b.name(coupling, 'Coupling');
  const from = low + deepIn;
  const start = from + joint + 2 + 14; // the table starts just above the coupling; its nut hangs below
  const table = 10;
  const under = start + travel + table + 6; // of the top plate
  const top = 8;
  b.on(`leadscrew-8x${lead}x${Math.ceil(under + top - from)}`, flat(from), 'Standing');
  for (const x of [side, -side]) b.on(`shaft-8x${Math.ceil(under + top)}`, flat(0, x), 'Standing');
  const t = b.plate(2 * side + 22, 44, table, { at: [0, 0, start], holes: [[0, 0, 10.4], [side, 0, 15], [-side, 0, 15], ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, y]) => [12 * x, 16 * y, BITE])] });
  b.name(t, 'Table');
  b.on(`leadnut-8x${lead}`, flat(start + table), 'Sunk in');
  for (const x of [side, -side]) b.on('bearing-lm8uu', flat(start, x), 'On a rod', { distance: -17 });
  const lid = b.plate(2 * side + 24, 34, top, { at: [0, 0, under], holes: [[0, 0, 22], [side, 0, 8], [-side, 0, 8]] });
  b.name(lid, 'Top plate');
  b.real('bearing-608', { ...HERE, at: [0, 0, under + 0.5] });
  return { motor: m, table: t, notes: [`Its table can go ${travel} mm.`], teeth: { lead } };
}

export const KITS = { planetary, pair, screw, magnets: magnetKit, flat: flatKit, circle: circleKit };
const NO_MOTOR = ['magnets', 'flat', 'circle'];

/** Build one in an empty modeler. Gives { notes, teeth, facts }. */
export function buildKit(b, values) {
  if (!NO_MOTOR.includes(values.kind) && !kitMotor(partOf(values.motor))) throw new ModelError('This motor has no shaft that turns through a plate. Choose another one.');
  const made = KITS[values.kind](b, values);
  return { notes: made.notes, teeth: made.teeth, facts: made.facts ?? [] };
}
