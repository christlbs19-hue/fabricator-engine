// Coils, magnets and iron in a machine: what holds what, and does it move the way magnets push?
import assert from 'node:assert/strict';
import test from 'node:test';
import { MachineSim } from '../src/machine/machineSim.js';
import { levelsAt } from '../src/machine/rhythm.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { Builder } from './machineHelp.js';

const mj = await loadMujoco();
const up = (z, x = 0) => ({ at: [x, 0, z], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] });
const down = (z) => ({ at: [0, 0, z], x: [1, 0, 0], y: [0, -1, 0], z: [0, 0, -1] });

/** The user's drive: coil A below, coil B above, both with their first wire outside, and C in a tube between them. */
function abc({ middle = 'magnet-4x4x0x42x0', coil = 'coil-3.6x6x200x0.1x0', gap = 2, start = gap, bore = 4.4 } = {}) {
  const b = new Builder();
  const long = Number(middle.split('x')[1]) + 2 * gap;
  b.plate(30, 20, 3);
  const A = b.real(coil, up(3));
  const tube = b.round(8, long, [0, 0, 9], undefined, [[0, 0, bore]]);
  const B = b.real(coil, down(9 + long + 6));
  const C = b.real(middle, up(9 + start));
  return { b, A, B, C, tube };
}
const run = ({ b }, settings = {}) => new MachineSim(mj, b.record(), { stand: 'table', ...settings });
const jointsOf = (sim) => sim.assembled.joints.filter((j) => j.glides);

test('magnet in a tube: it slides by itself, exactly as far as from coil to coil', () => {
  for (const [start, low, high] of [[2, -2, 2], [0.5, -0.5, 3.5]]) {
    const [joint] = jointsOf(run(abc({ start })));
    const sign = joint.b === joint.glides ? 1 : -1;
    const range = sign * joint.axis[2] > 0 ? joint.range : [-joint.range[1], -joint.range[0]];
    assert.ok(Math.abs(range[0] - low) < 0.01 && Math.abs(range[1] - high) < 0.01, `${start}: ${range}`);
  }
});

test('magnet in a pocket of its own depth, or in a tight hole: glued', () => {
  const b = new Builder();
  const plate = b.plate(20, 20, 6);
  b.drill(plate, [[0, 0, 4.3]], { origin: [0, 0, 6], x: [1, 0, 0], y: [0, 1, 0], normal: [0, 0, 1] }, 4);
  b.real('magnet-4x4x0x42x0', up(2));
  b.drill(plate, [[7, 0, 4]], { origin: [0, 0, 6], x: [1, 0, 0], y: [0, 1, 0], normal: [0, 0, 1] });
  b.real('magnet-4x4x0x42x0', up(1, 7));
  const sim = run({ b });
  assert.equal(sim.assembled.joints.length, 0);
  assert.equal(sim.assembled.groups.length, 1);
});

test('pull and push: the magnet goes to and fro between the coils, and nothing without current', () => {
  const sim = run(abc());
  const { magnets } = sim;
  assert.equal(sim.settings.rhythm.how, 'both');
  const [s] = magnets.sliders;
  const far = (seconds) => { let [low, high] = [Infinity, -Infinity]; for (let t = 0; t < seconds; t += 0.0005) { sim.advance(0.0005); const z = s.thing.at[2] * 1000; low = Math.min(low, z); high = Math.max(high, z); } return [low, high]; };
  Object.assign(sim.settings.rhythm, { volts: 1.5, speed: 40 });
  const [low, high] = far(0.1);
  assert.ok(high - low > 2, `only ${high - low} mm`);
  assert.ok(low > 10.8 && high < 15.2, `through the coils: ${low} … ${high}`); // its middle, mm
  // Both coils always push it the same way
  for (let i = 0; i < 40; i++) {
    sim.advance(0.0007);
    const [a, c] = magnets.coils.map((x) => magnets.pushOf(x, s.thing)[2]);
    if (Math.abs(magnets.coils[0].coil.amps) > 0.05) assert.ok(a * c > 0, `${a} and ${c}`);
  }
  sim.settings.rhythm.how = 'hand';
  const [, still] = [far(0.2), far(0.05)];
  assert.ok(still[1] - still[0] < 0.02 && still[0] < 11.1, `without current it falls: ${still}`);
});

test('take turns: iron goes to the coil that is on, whichever way the current runs', () => {
  const sim = run(abc({ middle: 'iron-4x4x0', coil: 'coil-3x6x400x0.15x0', gap: 1 }));
  assert.equal(sim.settings.rhythm.how, 'turns');
  const { magnets } = sim;
  const [s] = magnets.sliders;
  Object.assign(sim.settings.rhythm, { how: 'hand', volts: 12 });
  for (const [k, level, z] of [[1, 1, 13], [0, 1, 11], [1, -1, 13], [0, -1, 11]]) {
    sim.settings.rhythm.hand = { [magnets.coils[k].id]: level };
    sim.advance(0.05);
    assert.ok(Math.abs(s.thing.at[2] * 1000 - z) < 0.15, `coil ${k}, ${level}: at ${s.thing.at[2] * 1000}`);
  }
});

test('swapped wires: the coils work against each other', () => {
  const sim = run(abc());
  const { magnets } = sim;
  sim.settings.rhythm.swapped[magnets.coils[0].id] = true;
  sim.advance(0.003);
  const [a, c] = magnets.coils.map((x) => magnets.pushOf(x, magnets.sliders[0].thing)[2]);
  assert.ok(a * c < 0 && Math.abs(a + c) < 0.2 * Math.abs(a));
});

test('free on a plate: side by side with the same pole up they flee, with one turned over they jump together', () => {
  const far = [0, 1].map((flip) => {
    const b = new Builder();
    b.plate(200, 60, 3);
    b.real('magnet-8x4x0x42x0', up(3));
    const loose = b.real(`magnet-8x4x0x42x${flip}`, up(3, 11));
    const sim = run({ b }, { joins: { '1|3': { kind: 'loose' } } });
    const thing = sim.magnets.things.find((t) => t.piece.part.id === loose);
    sim.advance(0.15);
    return Math.hypot(thing.at[0], thing.at[1]) * 1000;
  });
  assert.ok(far[0] > 13 && far[0] < 600, `flee: ${far[0]} mm`);
  assert.ok(far[1] > 7.5 && far[1] < 8.3, `together: ${far[1]} mm`);
});

test('levels: how long each coil is on', () => {
  const share = (how, part, n) => { const sum = Array(n).fill(0); for (let i = 0; i < 1200; i++) levelsAt(how, i / 1200, part, n).forEach((v, k) => { sum[k] += Math.abs(v) / 1200; }); return sum.map((v) => Number(v.toFixed(2))); };
  assert.deepEqual(share('both', 1, 2), [1, 1]);
  assert.deepEqual(share('both', 0.5, 2), [0.5, 0.5]);
  assert.deepEqual(share('turns', 1, 2), [0.5, 0.5]);
  assert.deepEqual(share('turns', 0.5, 4), [0.13, 0.13, 0.13, 0.13]);
  assert.deepEqual(levelsAt('both', 0.7, 1, 2), [-1, -1]);
});
