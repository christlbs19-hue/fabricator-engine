// An actuator of your own pushes a rack, and its teeth turn a gear on an axle, also if they don't sit exactly right.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MachineSim } from '../src/machine/machineSim.js';
import { partOf } from '../src/library/catalogue.js';
import { spun } from '../src/library/place.js';
import { intoTeeth, phaseOf } from '../src/model/teeth.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { abc } from './machineHelp.js';

const mj = await loadMujoco();
const ALONG = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 0, -1], normal: [0, 1, 0] };
function rackMachine({ axle = 2, bore = 2.3, size = 0.5, rackSize = size, off = 0, up = 0, base = true, wall = 1, turn = 11.25, hole = 2 } = {}) {
  const made = abc({ gap: 3 });
  const { b, C } = made;
  const mid = 14;
  const rack = b.real(`rack-9x${rackSize}x3`, { at: [12, -1.5, mid], x: [0, 0, 1], y: [1, 0, 0], z: [0, 1, 0] });
  b.m.commit({ type: 'attach', parts: [rack], to: C, rod: 1.5 });
  const x = 12 + 8 * size + off;
  const t = (turn * Math.PI) / 180;
  const g = b.real(`gear-16x${size}x3x${bore}`, { at: [x, -1.5 + up, mid], x: [Math.cos(t), 0, -Math.sin(t)], y: [-Math.sin(t), 0, -Math.cos(t)], z: [0, 1, 0] });
  const y = (s) => s * (1.5 + wall + 1);
  const from = base ? 15 : 16.5;
  const cheeks = [-1, 1].map((s) => b.plate(0, 0, 2, { frame: ALONG, at: [0, y(s) - 1, 0], outline: [[from, 0], [x + 6, 0], [x + 6, -mid - 4], [x - 2, -mid - 4], [x - 2, -3], [from, -3]], holes: [] }));
  for (const c of cheeks) b.m.commit({ type: 'extrude', part: c, frame: { ...ALONG, origin: [0, 30, 0] }, shapes: [{ kind: 'circle', x, y: -mid, diameter: hole }], distance: 0, through: true });
  if (!base) b.plate(10, 2 * (1.5 + wall), 3, { at: [x + 1, 0, 0] });
  const pin = b.round(axle, 2 * (1.5 + wall + 2) + 1, [x, -(1.5 + wall + 2.5), mid], ALONG);
  return { ...made, rack, g, cheeks, pin, x, mid };
}

/** The gear lies across: its axle is upright, the teeth of the rack look up, and it reaches in from the side. Here "up" is +x. */
function acrossMachine({ far = 3.5, axle = 2, low = 0.5 }) {
  const { b, C } = abc({ gap: 3 });
  const rack = b.real('rack-9x0.5x3', { at: [14, -1.5, 14], x: [0, 0, 1], y: [1, 0, 0], z: [0, 1, 0] });
  b.m.commit({ type: 'attach', parts: [rack], to: C, rod: 1.5 });
  const g = b.real('gear-16x0.5x3x2.3', { at: [13 - low, 1.5 + far, 14], x: [0, -1, 0], y: [0, 0, -1], z: [1, 0, 0] });
  b.round(axle, 14, [8, 1.5 + far, 14], { origin: [0, 0, 0], x: [0, 1, 0], y: [0, 0, 1], normal: [1, 0, 0] });
  b.plate(3, 8, 20, { at: [9, 4.5 + far, 0] });
  return { b, rack, g };
}

/** Lets it run: how far the rack went (mm), and the gear turned (degrees). */
function run(options) {
  const m = options.across ? acrossMachine(options) : rackMachine(options);
  const sim = new MachineSim(mj, m.b.record(), { stand: 'table' });
  Object.assign(sim.settings.rhythm, { volts: 3, speed: 5 });
  const [R, G] = [m.rack, m.g].map((id) => sim.bodies.get(sim.assembled.pieces.find((p) => p.part.id === id)));
  const way = () => (options.across ? Math.atan2(sim.data.xmat[9 * G + 7], sim.data.xmat[9 * G + 4]) : Math.atan2(-sim.data.xmat[9 * G + 6], sim.data.xmat[9 * G]));
  const [high, turned] = [[], [0]];
  let last = way();
  for (let t = 0; t < 0.4; t += 0.001) {
    sim.advance(0.001);
    high.push(sim.pointOf(R, [0, 0, 0])[2] * 1000);
    const now = way();
    turned.push(turned.at(-1) + Math.atan2(Math.sin(now - last), Math.cos(now - last)));
    last = now;
  }
  const span = (list) => Math.max(...list) - Math.min(...list);
  const found = { mm: span(high), degrees: (span(turned) * 180) / Math.PI, notes: sim.built.notes.join(' '), sums: sim.built.couplings.length };
  sim.delete();
  return found;
}

const good = { 'sits right': {}, 'holder stands apart': { base: false }, 'gear touches its holder': { wall: 0 }, 'thin axle in a wide hole': { axle: 1.3, hole: 1.3, bore: 3.5 }, 'tooth on tooth': { turn: 0 } };
for (const [name, options] of Object.entries(good)) test(`rack and gear: ${name}`, () => {
  const { mm, degrees, notes } = run(options);
  assert.ok(mm > 4, `the rack only goes ${mm} mm`);
  const right = ((mm / 4) * 180) / Math.PI; // the gear's pitch radius is 4 mm
  assert.ok(Math.abs(degrees - right) < 0.02 * right, `${degrees}° instead of ${right}°`);
  if (options.turn !== 0) assert.equal(notes, '');
  else assert.match(notes, /stand on each other/);
});

for (const [off, says] of [[0.5, 'too far apart'], [-0.5, 'too close']]) test(`rack and gear: ${says} still turns, and it is said`, () => {
  const { mm, degrees, notes } = run({ off });
  assert.ok(mm > 4 && degrees > 50, `${mm} mm, ${degrees}°`);
  assert.match(notes, new RegExp(says));
});

test('rack and gear: teeth of different sizes push each other, they don’t glide through', () => {
  const { mm, degrees, notes, sums } = run({ rackSize: 0.6, turn: 0 });
  assert.equal(sums, 0);
  assert.ok(degrees > 10 && mm < 5, `${mm} mm, ${degrees}°`);
  assert.match(notes, /different sizes/);
});

test('rack and gear: as tight as its axle it still turns, and it is said', () => {
  const { mm, degrees, notes } = run({ axle: 2.3, hole: 2.3 });
  assert.ok(mm > 4 && degrees > 50, `${mm} mm, ${degrees}°`);
  assert.match(notes, /as wide as the axle/);
});

for (const [name, options] of Object.entries({ 'from the side': {}, 'deeper': { far: 3 }, 'on a tight axle': { axle: 2.3 }, 'brushing what carries the rack': { low: 1.5 } })) test(`a gear across a rack: ${name}`, () => {
  const { mm, degrees, notes } = run({ across: true, ...options });
  const right = ((mm / 4) * 180) / Math.PI;
  assert.ok(mm > 4 && Math.abs(degrees - right) < 0.02 * right, `${mm} mm, ${degrees}° instead of ${right}°`);
  assert.match(notes, /lies across/);
});

test('dragging a gear: it catches where the teeth fit', () => {
  const Z = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  const gear = (at) => ({ card: partOf('gear-16x0.5x3x2'), place: { ...Z, at } });
  const rack = { card: partOf('rack-9x0.5x3'), place: { ...Z, at: [0, 0, 0] } };
  assert.equal(intoTeeth(gear([0, 20, 0]), [rack], [1, -15.7, 0], [0, 1]).at.y, -16, 'its middle 4 mm above the rack');
  assert.equal(intoTeeth(gear([0, 20, 0]), [rack], [0, -12, 0], [0, 1]), null, 'far away it is free');
  const into = intoTeeth(gear([0, 20, 0]), [rack], [1, -15.7, 0], [0, 1]);
  const put = { card: partOf('gear-16x0.5x3x2'), place: spun({ ...Z, at: [1, 4, 0] }, into.spin.axis, into.spin.angle, [1, 4, 0]) };
  assert.ok(Math.abs(phaseOf(put, rack)) < 0.01, 'its teeth stand in the gaps');
  const { at } = intoTeeth(gear([0, 0, 0]), [gear([0, 0, 0])], [6, 5, 0], [0]);
  assert.ok(Math.abs(Math.hypot(at.x, at.y) - 8) < 1e-3 && at.y === 5, 'two gears, only along x');
  assert.equal(intoTeeth({ card: partOf('gear-16x1x3x2'), place: { ...Z, at: [0, 8, 0] } }, [rack], [0, 0, 0], [1]), null, 'another size never fits');
});
