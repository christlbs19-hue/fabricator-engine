// "Make an actuator": does what it builds fit together, and does it do what it says?
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { partOf, PARTS } from '../src/library/catalogue.js';
import { factsOf } from '../src/library/facts.js';
import { learn, motorSpec, specOf } from '../src/library/own.js';
import { startOf } from '../src/library/ownMotor.js';
import { HERE } from '../src/library/place.js';
import { READY_MADE } from '../src/library/readyMade.js';
import { analyse, strengthOf } from '../src/machine/actuatorFacts.js';
import { MachineSim } from '../src/machine/machineSim.js';
import { buildKit, kitMotor, planetTeeth } from '../src/model/actuatorKits.js';
import { kitTool, START } from '../src/model/kitTool.js';
import { lookInside, makeActuator } from '../src/model/makeActuator.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { Builder } from './machineHelp.js';

const near = (value, wanted, off, what) => assert.ok(Math.abs(value - wanted) <= off, `${what}: ${value} instead of ${wanted}`);
const partsOf = (m) => m.parts.map((p) => ({ ...m.describe(p), id: p.id, name: p.name, on: p.on }));
/** What modelWorker.js does for it. */
function make(values) {
  const b = new Builder();
  const kit = { ...START, ...values };
  const made = buildKit(b, kit);
  const parts = partsOf(b.m);
  const found = lookInside(parts);
  const { spec } = makeActuator({ name: 'Test', parts, shapes: b.m.pack(parts.map((p) => p.id), HERE), place: HERE, kit, found });
  learn([spec]);
  return { b, found, spec, ...made };
}
/** Nothing sits in anything else, nothing is stuck, and it is as strong as its gears say. */
function check(made, what, times) {
  const { found } = made;
  assert.equal(found.stuck.length, 0, `${what}: stuck`);
  const inside = found.assembled.contacts.filter((c) => c.deep > 0).map((c) => `${c.a.part.name} in ${c.b.part.name}: ${c.deep}`);
  assert.deepEqual(inside, [], what);
  assert.equal(found.motors.length, 1);
  assert.ok(!/nothing holds/.test(found.notes.join()), `${what}: ${found.notes}`);
  const { motor, out } = found.outputs[0];
  if (times) near(1 / Math.abs(out.per), times, 1e-6, `${what}: turns`);
  assert.ok(strengthOf(found, motor, out).good > (times ? 0.9 : 0.3), what);
  assert.ok(partOf(made.spec.id).moves, 'it has something that moves');
  return found.outputs[0];
}

test('planetary: fits together for every motor and every number', () => {
  const motors = PARTS.filter(kitMotor).map((p) => p.id);
  assert.deepEqual(motors, ['motor-micro', 'motor-37', 'stepper-17', 'stepper-23', 'stepper-28']);
  motors.forEach((motor, i) => {
    const values = { motor, times: 3 + i, closed: i % 2 === 0, disc: i % 3 !== 1 };
    const made = make(values);
    check(made, JSON.stringify(values), values.times);
    const { sun, planet, ring } = made.teeth;
    assert.equal(ring, sun + 2 * planet);
    assert.equal((sun + ring) % 3, 0);
  });
  for (const times of [3, 4, 5, 6, 7, 8]) for (const bore of [3, 5, 8]) for (const size of [1, 1.5, 2]) assert.ok(planetTeeth(times, bore, size), `${times} with ${bore}`);
  assert.throws(() => make({ times: 20 }), /No gears for 20 times/);
});

test('two gears and threaded rod: fit together too, or say why not', () => {
  for (const [motor, times] of [['stepper-17', 1], ['stepper-23', 1], ['stepper-23', 2.5], ['motor-37', 1], ['motor-37', 6]]) {
    const made = make({ kind: 'pair', motor, times, width: 8 });
    check(made, `pair ${motor}`, made.teeth.large / made.teeth.small);
    near(made.teeth.large / made.teeth.small, times, 0.05, 'about the number that was asked');
  }
  assert.throws(() => make({ kind: 'pair', motor: 'motor-micro' }), /too short/);
  assert.throws(() => make({ motor: 'servo-sg90' }), /no shaft/);
  for (const [motor, lead] of [['stepper-17', 8], ['motor-micro', 2], ['motor-37', 4], ['stepper-23', 8], ['stepper-28', 2]]) {
    const { out } = check(make({ kind: 'screw', motor, lead, travel: 60 }), `screw ${motor}`);
    near(Math.abs(out.per), lead / 1000 / (2 * Math.PI), 1e-9, 'm for every radian');
  }
});

test('they really move like that: a simulation with forces only', async () => {
  const mujoco = await loadMujoco();
  for (const values of [{ times: 5 }, { kind: 'pair', times: 3 }, { kind: 'screw', lead: 8, travel: 100 }]) {
    const { b } = make(values);
    const found = analyse(b.record());
    const [{ rate, outputs: [out] }] = found.motors;
    const sim = new MachineSim(mujoco, b.record(), { stand: 'table' });
    const [motor] = sim.drives;
    motor.command = 3;
    sim.advance(1.5);
    const { qpos } = sim.data;
    assert.ok(qpos[motor.at] > 3, 'the motor turns');
    assert.ok(out.moves.length, 'the output has a joint');
    for (const { name } of out.moves) {
      const pair = ({ joint: { a, b: other } }) => [a.part.id, other.part.id].sort().join();
      const joint = sim.joints.find((x) => pair(x) === pair(found.joints.find((j) => j.name === name)));
      const wanted = qpos[motor.at] * rate[found.names.indexOf(name)];
      near(Math.abs(qpos[joint.at]), Math.abs(wanted), 0.03 * Math.abs(wanted), `${JSON.stringify(values)}: the output follows`);
    }
    assert.deepEqual(sim.bumps(), [], 'nothing pushes against each other');
    sim.delete();
  }
});

test('own motor inside, numbers kept, changed later: all copies change', () => {
  const own = motorSpec('Mine', { ...startOf('dc') });
  learn([own]);
  const { spec } = make({ motor: own.id, times: 4 });
  assert.equal(specOf(spec.id).kit.times, 4);
  assert.ok(factsOf(partOf(spec.id)).length > 4);
  const next = make({ motor: own.id, times: 5 }).spec;
  const { m } = new Builder();
  const one = m.commit({ type: 'real', real: spec.id, place: HERE }).parts;
  const two = m.commit({ type: 'real', real: spec.id, place: { ...HERE, at: [200, 0, 0] } }).parts;
  m.commit({ type: 'box', width: 5, depth: 5, height: 5, x: 0, y: 200 });
  m.commit({ type: 'remake', from: spec.id, real: next.id });
  assert.ok(m.parts.filter((p) => p.of).every((p) => p.of.act === next.id));
  assert.deepEqual(m.parts.filter((p) => p.of).map((p) => p.id), [...one, ...two], 'the parts keep their numbers');
  assert.deepEqual([...new Set(m.parts.filter((p) => p.of).map((p) => p.of.name))], ['Test', 'Test 2']);
  assert.deepEqual(m.parts.find((p) => p.id === two[0]).of.place.at, [200, 0, 0]);
  assert.throws(() => m.commit({ type: 'remake', from: spec.id, real: next.id }), /isn’t in the model/);
});

test('the tool: builds when the numbers rest, names it, and keeps your own name', async () => {
  const asked = [];
  let told = 0;
  const tool = kitTool({ motors: [['stepper-17', 'NEMA 17']], free: 0, taken: ['Gearbox 6:1'], tell: () => { told++; }, build: async (v) => { asked.push(v); if (v.times === 7) throw new Error('No'); return { spec: { id: 'x' }, facts: [['Gears', '6']], notes: [] }; } });
  const rest = () => new Promise((ok) => { setTimeout(ok, 420); });
  const set = (key, value) => { tool.values[key] = value; tool.changed(key); };
  assert.equal(tool.ready, false);
  set('times', 8); set('times', 6);
  await rest();
  assert.deepEqual(asked.map((v) => v.times), [6], 'only the last one');
  assert.ok(tool.ready && told === 1 && tool.values.name === 'Gearbox 6:1 2' && /Gears: 6/.test(tool.result));
  assert.ok(!('name' in asked[0]), 'the name is not a reason to build again');
  set('name', 'Left knee');
  set('kind', 'pair'); set('times', 7);
  assert.equal(tool.values.times, 6, 'the most for two gears');
  await rest();
  assert.equal(tool.values.name, 'Left knee');
  set('kind', 'planetary'); set('times', 7);
  await rest();
  assert.ok(tool.wrong && tool.result === 'No' && tool.step() === null && !tool.ready);
  for (const { kit, name } of READY_MADE) assert.ok(kit.kind && partOf({ ...START, ...kit }.motor) && name);
});
