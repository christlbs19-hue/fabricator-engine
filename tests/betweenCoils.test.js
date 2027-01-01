// A block magnet between two coils that look at each other, in a casing: it must go to and fro.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { learn } from '../src/library/own.js';
import { MachineSim } from '../src/machine/machineSim.js';
import { magnetTool, wayToCoil } from '../src/model/magnetTool.js';
import { listOf, makeActuator, middleOf } from '../src/model/makeActuator.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { Builder } from './machineHelp.js';

const mujoco = await loadMujoco();
const LYING = (s) => ({ x: [0, 1, 0], y: [0, 0, s], z: [s, 0, 0] });
const COIL = 'coilbox-2x3x0.3x3x100x0.1x0'; // 3 mm long
const SIDE = [0, -1, 0];                    // looks at the window, past the coils
const HIGH = 6;

/** gap: air around the magnet. free: how far it can go to each side. way: where its north looks. */
function buzzer({ gap = 0.2, free = 2, way = [1, 0, 0], window = false } = {}) {
  const b = new Builder();
  const [long, wide, high] = [4, 6, 4];
  const half = long / 2 + free;
  const around = 2 * (half + 3); // the coils stand against its ends
  const top = { origin: [0, 0, 10], x: [1, 0, 0], y: [0, 1, 0], normal: [0, 0, 1] };
  const tray = b.plate(around + 4, 14, 9, { at: [0, 0, 1] });
  const cut = (y, height) => b.m.commit({ type: 'extrude', part: tray, frame: top, shapes: [{ kind: 'rectangle', x: 0, y, width: around, height, angle: 0 }], distance: -(10 - (HIGH - high / 2 - gap)) });
  cut(0, wide + 2 * gap);
  if (window) cut(-6, 6);
  b.plate(around + 4, 14, 2, { at: [0, 0, 10] });
  b.real(COIL, { ...LYING(1), at: [-half - 3, 0, HIGH] });
  b.real(COIL, { ...LYING(-1), at: [half + 3, 0, HIGH] });
  const magnet = b.plate(long, wide, high, { at: [0, 0, HIGH - high / 2] });
  b.m.commit({ type: 'magnet', parts: [magnet], magnet: { kind: 'magnet', grade: 42, way } });
  return { b, magnet };
}

/** Lets it run: how far it goes, in mm, and the machine. */
function run({ b, magnet }, record = b.record()) {
  const sim = new MachineSim(mujoco, record, { stand: 'table' });
  Object.assign(sim.settings.rhythm, { volts: 3, speed: 10 });
  const body = sim.bodies.get(sim.assembled.pieces.find((p) => p.part.id === magnet));
  const at = [];
  for (let t = 0; t < 0.3; t += 0.001) { sim.advance(0.001); at.push([...sim.pointOf(body, [0, 0, 0])]); }
  const far = [0, 1, 2].map((i) => (Math.max(...at.map((p) => p[i])) - Math.min(...at.map((p) => p[i]))) * 1000);
  const { joints } = sim.assembled;
  const notes = sim.built.notes.join(' ');
  sim.delete();
  return { far, joints, notes };
}

test('it goes from coil to coil: with a little air, with much, and where it touches the casing', () => {
  for (const gap of [0, 0.2, 0.6, 2]) {
    const { far, joints, notes } = run(buzzer({ gap }));
    assert.deepEqual(joints.map((j) => j.kind), ['slides'], `gap ${gap}`);
    assert.ok(Math.abs(far[0] - 4) < 0.2, `gap ${gap}: ${far}`);
    assert.ok(far[1] < 0.1 && far[2] < 0.1, `gap ${gap}: ${far}`);
    assert.equal(/touches what is around it/.test(notes), gap === 0, `gap ${gap}: ${notes}`);
    assert.doesNotMatch(notes, /poles/);
  }
});

test('poles that look past the coils: it stands still and says why, and turned to them it runs', () => {
  const made = buzzer({ way: SIDE, window: true });
  const still = run(made);
  assert.ok(still.far[0] < 0.5, `${still.far}`);
  assert.match(still.notes, /poles look past the coils.*Turn the poles/);
  const picture = made.b.m.describe(made.b.m.part(made.magnet));
  const coils = [-1, 1].map((s) => ({ at: [s * 5.5, 0, HIGH], axis: [s, 0, 0], across: 4 }));
  const way = wayToCoil(picture, coils);
  assert.ok(Math.abs(way[0]) > 0.999, `${way}`);
  made.b.m.commit({ type: 'magnet', parts: [made.magnet], magnet: { kind: 'magnet', grade: 42, way } });
  assert.ok(run(made).far[0] > 3.5);
  assert.equal(magnetTool([1], [{ ...picture, magnet: null }], coils).step().magnet.way[0], way[0], 'a new magnet starts that way');
  assert.equal(wayToCoil(picture, [{ at: [0, 30, 40], axis: [1, 0, 0], across: 4 }]), null, 'a coil somewhere else');
});

test('saved as an actuator it runs the same', () => {
  for (const gap of [0, 0.2]) {
    const made = buzzer({ gap });
    const { m } = made.b;
    const parts = listOf(m);
    const place = middleOf(parts);
    const { spec, keys } = makeActuator({ name: 'Buzzer', parts, shapes: m.pack(parts.map((p) => p.id), place), place });
    learn([spec]);
    m.commit({ type: 'group', parts: parts.map((p) => p.id), keys, real: spec.id, place });
    const record = { parts: m.parts.map((p) => ({ ...m.describe(p), id: p.id, name: p.name, on: p.on, of: p.of && { copy: p.of.copy, key: p.of.key, joins: p.of.joins } })) };
    assert.ok(run(made, record).far[0] > 3.5, `gap ${gap}`);
  }
});

test('a magnet that only lies beside coils stays where it is glued', () => {
  const b = new Builder();
  b.plate(30, 14, 2, { at: [0, 0, 0] });
  b.real(COIL, { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], at: [-8, 0, 2] });
  b.real(COIL, { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], at: [8, 0, 2] });
  const magnet = b.plate(4, 6, 4, { at: [0, 0, 2] });
  b.m.commit({ type: 'magnet', parts: [magnet], magnet: { kind: 'magnet', grade: 42, way: [0, 0, 1] } });
  assert.equal(run({ b, magnet }).joints.length, 0);
});
