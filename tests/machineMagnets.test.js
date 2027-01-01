// Coils, magnets and iron in a machine: what holds what, and does it move the way magnets push?
import assert from 'node:assert/strict';
import test from 'node:test';
import { MachineCircuit } from '../src/machine/machineCircuit.js';
import { MachineSim } from '../src/machine/machineSim.js';
import { makeCircuit } from '../src/machine/makeCircuit.js';
import { levelsAt } from '../src/machine/rhythm.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { circuit } from './circuitHelp.js';
import { abc, Builder, runMachine } from './machineHelp.js';

const mj = await loadMujoco();
const up = (z, x = 0) => ({ at: [x, 0, z], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] });
const down = (z) => ({ at: [0, 0, z], x: [1, 0, 0], y: [0, -1, 0], z: [0, 0, -1] });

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

/** The circuit that the page makes, with its program, against the plain rhythm: how far does C go? */
async function byCircuit(sim, rhythm, seconds = 0.12) {
  Object.assign(sim.settings.rhythm, rhythm);
  const c = sim.magnets.sliders[0].thing;
  const far = () => { let [low, high] = [Infinity, -Infinity]; return { add: () => { low = Math.min(low, c.at[2] * 1000); high = Math.max(high, c.at[2] * 1000); }, get now() { return [low, high]; } }; };
  const plain = far();
  sim.advance(0.04);
  sim.advance(Math.max(0.08, 1 / rhythm.speed), () => plain.add());
  sim.reset();
  const made = makeCircuit(sim, null, (id) => `part ${id}`);
  const machine = new MachineCircuit(made.circuit, sim, made.links);
  const real = far();
  const { state, error } = await runMachine(machine, seconds, (t) => { if (t > 0.02) machine.watching = true; }, () => { if (machine.watching) real.add(); });
  assert.equal(state, 'running', error?.text);
  return { machine, made, plain: plain.now, real: real.now };
}

test('with an H-bridge and a program the magnet moves as with the plain rhythm', { timeout: 60_000 }, async () => {
  const sim = run(abc());
  const { made, machine, plain, real } = await byCircuit(sim, { volts: 1.5, speed: 50 });
  assert.deepEqual(made.notes, []);
  assert.ok(plain[1] - plain[0] > 3.5, `${plain}`);
  plain.forEach((v, i) => assert.ok(Math.abs(v - real[i]) < 0.3, `${plain} and ${real}`));
  assert.ok(Math.abs(sim.magnets.tempo - 50) < 2, `rounds per second: ${sim.magnets.tempo}`);
  assert.equal(made.circuit.parts.filter((p) => p.type === 'motorDriverSmall').length, 1, 'one board has two bridges');
  // Pulses heat a small coil more than a steady current would, but not much more
  const { coil } = sim.magnets.coils[0];
  assert.ok(machine.electric.devices.get('L1').watts > 0.8 * coil.ohms * 0.24 ** 2);
  // The sliders have their coils back
  machine.letGo();
  sim.reset();
  sim.advance(0.01);
  assert.ok(Math.abs(coil.amps) > 0.05 && coil.driven === null);
});

test('with an H-bridge and a program iron goes from coil to coil', { timeout: 60_000 }, async () => {
  const sim = run(abc({ middle: 'iron-4x4x0', coil: 'coil-3x6x400x0.15x0', gap: 1 }));
  const { made, plain, real } = await byCircuit(sim, { volts: 12, speed: 15 }, 0.17);
  assert.match(made.circuit.parts.find((p) => p.type === 'pico').values.code, /Take turns/);
  assert.equal(made.circuit.parts.filter((p) => p.type === 'motorDriverOne').length, 2, 'too much voltage for the small driver');
  assert.ok(plain[1] - plain[0] > 1.9, `${plain}`);
  plain.forEach((v, i) => assert.ok(Math.abs(v - real[i]) < 0.1, `${plain} and ${real}`));
});

test('a moving magnet makes a current in a coil without a battery, and is braked by just as much', () => {
  const sim = run(abc({ gap: 8 }));
  sim.model.opt.gravity.fill(0);
  const [s] = sim.magnets.sliders;
  const machine = new MachineCircuit(circuit({ L1: ['coil'], R1: ['resistor', { ohms: 5 }] }, 'L1.1-R1.1 L1.2-R1.2'), sim);
  const { coil } = machine.coils[0];
  assert.equal(coil, sim.magnets.coils[0].coil);
  sim.model.dof_damping[s.dof] = 0; // only the coil may brake it
  const mass = sim.model.body_mass[s.thing.body];
  const energy = () => 0.5 * mass * sim.data.qvel[s.dof] ** 2;
  sim.data.qvel[s.dof] = -Math.sign(s.axis[2]) * 1; // m/s, towards coil A
  const start = energy();
  let [heat, rubbed, most] = [0, 0, 0];
  const steps = 60;
  for (let i = 0; i < steps; i++) {
    sim.advance(0.0001, (dt) => machine.step(dt));
    heat += coil.driven ** 2 * (coil.ohms + 5) * 0.0001;
    rubbed += sim.model.dof_frictionloss[s.dof] * Math.abs(sim.data.qvel[s.dof]) * 0.0001;
    most = Math.max(most, Math.abs(coil.driven));
  }
  const lost = start - energy() - rubbed;
  assert.ok(most > 0.002, `only ${most} A`);
  assert.ok(Math.abs(lost - heat) < 0.1 * lost, `lost ${lost} J, heat ${heat} J`);
});

test('coils with a rectangular hole: a magnet moves between them, and through them', () => {
  const sim = run(abc({ coil: 'coilbox-3.4x3.4x0.5x6x200x0.1x0' }));
  const [s] = sim.magnets.sliders;
  Object.assign(sim.settings.rhythm, { volts: 1.5, speed: 40 });
  let [low, high] = [Infinity, -Infinity];
  for (let t = 0; t < 0.15; t += 0.0005) { sim.advance(0.0005); const z = s.thing.at[2] * 1000; low = Math.min(low, z); high = Math.max(high, z); }
  assert.ok(high - low > 2 && low > 10.7 && high < 15.3, `${low} … ${high}`);
  // A wider hole than the magnet: nothing stops it there
  const [[joint], [wide]] = ['coilbox-3.4x9x0.5x6x200x0.1x0', 'coilbox-9x5x0.5x6x200x0.1x0'].map((coil) => jointsOf(run(abc({ coil }))));
  const far = ({ range }) => range[1] - range[0];
  assert.ok(Math.abs(far(joint) - 4) < 0.01, `too narrow one way: ${joint.range}`);
  assert.ok(!wide || far(wide) > 8, `through both: ${wide?.range}`);
});

test('a tenth of the size: still a machine, not glued', () => {
  const b = new Builder();
  b.plate(3, 2, 0.3);
  b.real('coil-0.36x0.6x40x0.03x0', up(0.3));
  b.round(0.8, 0.8, [0, 0, 0.9], undefined, [[0, 0, 0.44]]);
  b.real('coil-0.36x0.6x40x0.03x0', down(2.3));
  b.real('magnet-0.4x0.4x0x42x0', up(1.1));
  const sim = run({ b });
  Object.assign(sim.settings.rhythm, { volts: 0.3, speed: 40 });
  const [s] = sim.magnets.sliders;
  let [low, high] = [Infinity, -Infinity];
  for (let t = 0; t < 0.1; t += 0.0005) { sim.advance(0.0005); const z = s.thing.at[2] * 1000; low = Math.min(low, z); high = Math.max(high, z); }
  assert.ok(high - low > 0.3 && low > 1 && high < 1.6, `${low} … ${high}`);
});
