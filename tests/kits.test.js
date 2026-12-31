// "Make an actuator": does what it builds fit together, and does it do what it says?
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { partOf, PARTS } from '../src/library/catalogue.js';
import { factsOf } from '../src/library/facts.js';
import { learn, motorSpec, specOf } from '../src/library/own.js';
import { startOf } from '../src/library/ownMotor.js';
import { HERE, putOn } from '../src/library/place.js';
import { READY_MADE } from '../src/library/readyMade.js';
import { analyse, strengthOf } from '../src/machine/actuatorFacts.js';
import { MachineSim } from '../src/machine/machineSim.js';
import { buildKit, kitMotor, planetTeeth } from '../src/model/actuatorKits.js';
import { kitTool, START } from '../src/model/kitTool.js';
import { listOf, lookInside, makeActuator } from '../src/model/makeActuator.js';
import { placeTool } from '../src/model/realTools.js';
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

test('on a plate it sits on its base plate: the motor and the screws get their holes', () => {
  for (const values of [{ motor: 'motor-micro', times: 4 }, { kind: 'screw', travel: 60 }]) {
    const { spec } = make(values);
    const { m } = new Builder();
    const plate = m.commit({ type: 'box', width: 160, depth: 120, height: 6, x: 0, y: 0 }).parts[0];
    const picture = m.describe(m.part(plate));
    const face = picture.faces.find((f) => f.kind === 'flat' && f.normal[2] > 0.99);
    const card = partOf(spec.id);
    const tool = placeTool({ id: spec.id, free: { point: [0, 0, 0], normal: [0, 0, 1] } });
    const spot = { hit: { point: [0, 0, 6], normal: [0, 0, 1] }, face, picture, part: plate, eye: [0, 0, 300] };
    assert.ok(tool.useSpot(spot, 1));
    assert.equal(card.puts[tool.values.put].name, 'Base plate');
    assert.equal(tool.values.room, true);
    m.commit(tool.step());
    const base = m.parts.find((p) => p.name === 'Base plate');
    near(m.describe(base).min[2], 6, 1e-6, 'it lies on the plate');
    const holes = m.describe(m.part(plate)).faces.filter((f) => f.kind === 'round' && f.hole && Math.abs(f.diameter - 3.4) < 0.3);
    assert.ok(holes.length >= 4, `${holes.length} holes for screws`);
    const { deep } = Object.groupBy(lookInside(partsOf(m)).assembled.contacts, (c) => (c.deep > 0 ? 'deep' : 'fine'));
    assert.equal(deep, undefined);
    // On another actuator nothing can be cut, so it stands there
    tool.useSpot({ ...spot, whole: true }, 1);
    assert.equal(card.puts[tool.values.put].name, 'Standing');
  }
});

test('change it when it is in use: its hole grows, and the arm on it goes up with its end', () => {
  const one = make({ motor: 'motor-micro', times: 4 }).spec;
  const two = make({ motor: 'stepper-17', times: 5, width: 10 }).spec;
  const { m } = new Builder();
  const plate = m.commit({ type: 'box', width: 160, depth: 120, height: 6, x: 0, y: 0 }).parts[0];
  const base = partOf(one.id).puts.find((p) => p.name === 'Base plate');
  const place = putOn(base, { point: [0, 0, 6], normal: [0, 0, 1] });
  m.commit({ type: 'real', real: one.id, place, on: plate, room: { space: 0.2, screws: 'through', wires: true } });
  const disc = () => m.parts.find((p) => p.name === 'Output disc');
  const [arm] = m.commit({ type: 'box', width: 100, depth: 20, height: 5, x: 40, y: 0 }).parts;
  m.commit({ type: 'against', part: arm, place: { ...HERE, at: [0, 0, m.describe(disc()).max[2]] }, on: disc().id });
  const before = m.describe(m.part(arm)).min[2];
  m.commit({ type: 'remake', from: one.id, real: two.id });
  const top = m.describe(disc()).max[2];
  assert.ok(Math.abs(top - before) > 1, 'its end is somewhere else now');
  near(m.describe(m.part(arm)).min[2], top, 1e-6, 'the arm lies on the disc');
  const made = lookInside(partsOf(m));
  assert.deepEqual(made.assembled.contacts.filter((c) => c.deep > 0).map((c) => `${c.a.part.name} in ${c.b.part.name}`), []);
  assert.ok(made.outputs[0].out.pieces.some((p) => p.part.id === arm), 'the arm turns with it');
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
  for (const { kit, name } of READY_MADE) assert.ok(kit.kind && (kit.kind === 'magnets' || partOf({ ...START, ...kit }.motor)) && name);
  set('kind', 'magnets'); set('middle', 'iron'); set('out', 'crank');
  await rest();
  const { motor, ...asks } = asked.at(-1);
  assert.ok(motor === undefined && asks.middle === 'iron' && asks.d === 10, 'sizes that work, and no motor');
  assert.ok(!tool.fields.some((f) => f.key === 'springs'), 'a crank and springs work against each other');
});

test('a stepper with a heavy arm: it speeds up bit by bit and keeps its steps', async () => {
  const { b, spec } = make({ times: 5 });
  const [arm] = b.m.commit({ type: 'box', width: 160, depth: 40, height: 12, x: 60, y: 0 }).parts;
  const disc = b.m.parts.find((p) => p.name === 'Output disc');
  b.m.commit({ type: 'against', part: arm, place: { ...HERE, at: [0, 0, b.m.describe(disc).max[2]] }, on: disc.id });
  assert.ok(spec);
  const sim = new MachineSim(await loadMujoco(), b.record(), { stand: 'table' });
  const [motor] = sim.drives;
  motor.command = 0.6 * motor.fastest;
  sim.advance(1.5);
  const skipped = () => Math.abs(motor.field - sim.data.qpos[motor.at]) * (motor.motor.steps / 4) / (2 * Math.PI);
  assert.ok(sim.data.qpos[motor.at] > 0.5 * motor.command, 'it really turns');
  assert.ok(skipped() < 0.5, `skipped ${skipped()} times`);
  motor.pace = -motor.command; // a program that jumps to the other way at once
  motor.command = -motor.command;
  sim.advance(0.3);
  assert.ok(skipped() > 1, 'then it does skip');
  sim.delete();
});

test('saving: every part keeps its own shape, whichever part was tapped first', () => {
  const b = new Builder();
  b.name(b.plate(30, 20, 4), 'Plate');
  b.real('shaft-5x40', { ...HERE, at: [0, 0, 4] });
  b.name(b.round(12, 3, [0, 0, 30]), 'Disc');
  const ids = b.m.parts.map((p) => p.id);
  const sizes = [ids, [ids[1], ids[2], ids[0]]].map((order) => {
    const { spec } = makeActuator({ name: 'Order', parts: listOf(b.m, order), shapes: b.m.pack(order, HERE), place: HERE });
    learn([spec]);
    const m = new Builder().m;
    m.commit({ type: 'real', real: spec.id, place: HERE });
    return Object.fromEntries(m.parts.map((p) => { const { min, max } = m.describe(p); return [p.name, max.map((v, i) => Math.round(v - min[i]))]; }));
  });
  assert.deepEqual(sizes[0].Plate, [30, 20, 4]);
  assert.deepEqual(sizes[1], sizes[0]);
});
