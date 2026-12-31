// A motor of your own: coils in a circle and magnets that turn above them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanActuator } from '../src/library/ownActuator.js';
import { HERE } from '../src/library/place.js';
import { GOOD_FLAT } from '../src/model/flatKit.js';
import { crawlerOf } from '../src/machine/crawl.js';
import { Rhythm } from '../src/machine/rhythm.js';
import { circleLevels } from '../src/machine/circle.js';
import { MachineCircuit } from '../src/machine/machineCircuit.js';
import { MachineSim } from '../src/machine/machineSim.js';
import { makeCircuit } from '../src/machine/makeCircuit.js';
import { trying } from '../src/machine/measure.js';
import { buildKit } from '../src/model/actuatorKits.js';
import { GOOD_CIRCLE, magnetsFor } from '../src/model/circleKit.js';
import { START } from '../src/model/kitTool.js';
import { factsAbout, lookInside } from '../src/model/makeActuator.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { Builder, runMachine } from './machineHelp.js';

const mj = await loadMujoco();
const valuesOf = (more) => ({ ...START, kind: 'circle', ...GOOD_CIRCLE, ...more });
const make = (more = {}) => { const b = new Builder(); buildKit(b, valuesOf(more)); return b; };
const run = (b, rhythm = {}, settings = {}) => { const sim = new MachineSim(mj, b.record(), { stand: 'table', ...settings }); Object.assign(sim.settings.rhythm, rhythm); return sim; };
/** Turns per second over the last while, after it got going. */
const speedOf = (sim, settle = 0.6, look = 0.4, advance = (t) => sim.advance(t)) => {
  const { at } = sim.joints[0];
  advance(settle);
  const from = sim.data.qpos[at];
  advance(look);
  return (sim.data.qpos[at] - from) / 2 / Math.PI / look;
};
const near = (a, b, off, about) => assert.ok(Math.abs(a - b) <= off, `${about}: ${a}, not ${b}`);
const SMALL = { coils: 3, magnets: 4 };

test('every choice fits together, and the poles are found', () => {
  for (const coils of [3, 4, 6]) for (const magnets of magnetsFor(coils)) {
    const found = lookInside(make({ coils, magnets }).record().parts);
    const about = `${coils} coils, ${magnets} magnets`;
    assert.deepEqual(found.assembled.contacts.filter((c) => c.deep > 0).map((c) => `${c.a.part.name} in ${c.b.part.name}`), [], about);
    const facts = Object.fromEntries(factsAbout(found));
    assert.equal(facts['What moves'], 'Output rotor', about);
    assert.match(facts['One turn'], new RegExp(`^${magnets / 2} `), about);
    assert.ok(parseFloat(facts['Turned by'].slice(6)) > 0.05, `${about}: ${facts['Turned by']}`);
  }
});

test('other sizes fit together too', () => {
  for (const more of [{ d: 3, turns: 60, wire: 0.1, coils: 3, magnets: 4 }, { d: 12, turns: 400, wire: 0.3 }, { d: 20, turns: 1000, wire: 0.4 }, { d: 4, turns: 1500, wire: 0.05, coils: 4, magnets: 6 }]) {
    const { assembled, outputs } = lookInside(make(more).record().parts);
    assert.deepEqual(assembled.contacts.filter((c) => c.deep > 0).map((c) => `${c.a.part.name} in ${c.b.part.name}`), [], JSON.stringify(more));
    assert.equal(outputs[0]?.name, 'Output rotor', JSON.stringify(more));
  }
});

test('it turns at exactly the speed of the field, and the other way round if you want', () => {
  const b = make(SMALL);
  const sim = run(b, { speed: 10 });
  assert.equal(sim.settings.rhythm.how, 'circle');
  near(Math.abs(speedOf(sim)), 5, 0.15, 'turns per second');
  const one = Math.sign(sim.data.qvel[0]);
  sim.settings.rhythm.back = true;
  sim.reset();
  near(speedOf(sim), -one * 5, 0.15, 'back');
  sim.settings.rhythm.volts = 0;
  sim.reset();
  near(speedOf(sim), 0, 0.01, 'without current');
});

test('with magnets drawn by yourself it turns just the same', () => {
  const b = make(SMALL);
  for (const old of b.m.parts.filter((p) => p.real?.startsWith('magnet'))) {
    const [d, long] = old.real.slice(7).split('x').map(Number);
    const { at, z } = old.place;
    b.m.commit({ type: 'delete', parts: [old.id] });
    const id = b.round(d, long, z[2] > 0 ? at : [at[0], at[1], at[2] - long]);
    b.m.commit({ type: 'magnet', parts: [id], magnet: { kind: 'magnet', grade: 42, way: old.real.endsWith('x1') ? z.map((v) => 0 - v) : z } });
  }
  assert.equal(b.record().parts.filter((p) => p.magnet).length, 4);
  near(Math.abs(speedOf(run(b, { speed: 10 }))), 5, 0.15, 'turns per second');
});

test('too little current, and it can’t follow', () => {
  const sim = run(make(SMALL), { speed: 60, volts: 0.02 });
  assert.ok(Math.abs(speedOf(sim)) < 10);
});

test('the quick way to calculate gives the same as the long one', () => {
  const b = make(SMALL);
  const [quick, long] = [run(b, { speed: 10 }), run(b, { speed: 10 })];
  long.magnets.round = null;
  long.magnets.fields.round = null;
  for (const sim of [quick, long]) sim.advance(0.15);
  assert.ok(quick.magnets.fields.round && !long.magnets.fields.round);
  near(quick.data.qpos[0], long.data.qpos[0], 0.02, 'angle');
  quick.magnets.coils.forEach((c, k) => near(c.coil.amps, long.magnets.coils[k].coil.amps, 0.003, 'current'));
});

test('no more work comes out than electricity goes in', () => {
  const sim = run(make(SMALL), { speed: 10 });
  const [{ dof }] = sim.joints;
  let [into, out] = [0, 0];
  const brake = 1e-4; // N·m
  for (let i = 0; i < 4000; i++) {
    const w = sim.data.qvel[dof];
    sim.data.qfrc_applied[dof] = 0;
    sim.advance(0.0002, (dt) => {
      sim.magnets.coils.forEach(({ coil }) => { into += (coil.volts * coil.amps - coil.amps ** 2 * coil.ohms) * dt; });
      out += brake * Math.abs(w) * dt;
    });
    sim.model.dof_frictionloss[dof] = brake;
  }
  assert.ok(out > 1e-4 && into > out, `in ${into} J, out ${out} J`);
});

test('coils and magnets that you placed yourself, one of them upside down', () => {
  const b = make(SMALL);
  // As if put there by hand: one coil lies the other way round
  const record = b.record();
  const mine = record.parts.find((p) => /^Coil 2/.test(p.name));
  const { at, x, z } = mine.place;
  const length = Number(mine.real.split(/[-x]/)[2]);
  mine.place = { at: at.map((v, i) => v + z[i] * length), x, y: mine.place.y.map((v) => -v), z: z.map((v) => -v) };
  const sim = new MachineSim(mj, record, { stand: 'table' });
  assert.equal(sim.settings.rhythm.how, 'circle');
  sim.settings.rhythm.speed = 10;
  near(Math.abs(speedOf(sim)), 5, 0.15, 'turns per second');
});

test('the disc is held and the half with the coils turns: also a motor', () => {
  const record = make({ ...SMALL, magnets: 8 }).record();
  record.parts.find((p) => p.name === 'Shaft').place.at[2] = 0; // it stands on the table, so that is what is screwed down
  const sim = new MachineSim(mj, record, { stand: 'table' });
  assert.equal(sim.magnets.fields.round, undefined);
  assert.equal(sim.settings.rhythm.how, 'circle');
  sim.settings.rhythm.speed = 8;
  near(Math.abs(speedOf(sim, 0.4, 0.5)), 2, 0.2, 'turns per second');
});

test('built by hand: coils on a plate, magnets on a disc that sits loose on its shaft', () => {
  const b = new Builder();
  const ring = (n, z, id) => Array.from({ length: n }, (_, k) => { const a = (2 * Math.PI * k) / n; b.real(id(k), { ...HERE, at: [14 * Math.cos(a), 14 * Math.sin(a), z] }); });
  b.round(44, 6, [0, 0, 0]);
  ring(6, 6, () => 'coil-4x6x200x0.1x0');
  b.real('bearing-625', { ...HERE, at: [0, 0, 6] });
  b.real('shaft-5x30', { ...HERE, at: [0, 0, 6] });
  b.name(b.round(44, 2, [0, 0, 12.5], undefined, [[0, 0, 5.4]]), 'My disc');
  ring(8, 14.5, (k) => `magnet-4x4x0x42x${k % 2}`);
  const { outputs } = lookInside(b.record().parts);
  assert.equal(outputs[0].name, 'My disc');
  assert.ok(outputs[0].facts.some(([name]) => name === 'Turned by'));
  const sim = run(b, { speed: 5 });
  sim.advance(0.7); // it is weak and heavy, so it starts slowly
  const from = sim.magnets.turned;
  sim.advance(0.8);
  assert.ok(sim.magnets.fields.round, 'calculated the quick way');
  near(Math.abs(sim.magnets.turned - from) / 2 / Math.PI / 0.8, 1.25, 0.12, 'turns per second');
});

test('a coil far away stays off, and doesn’t disturb the motor', () => {
  const b = make(SMALL);
  b.plate(20, 10, 3, { at: [70, 0, 0] });
  b.name(b.real('coil-4x6x200x0.1x0', { ...HERE, at: [70, 0, 3] }), 'Another coil');
  const sim = run(b, { speed: 10 });
  assert.equal(sim.settings.rhythm.how, 'circle');
  near(Math.abs(speedOf(sim)), 5, 0.2, 'turns per second');
  const lone = sim.magnets.coils.findIndex((c) => c.piece.part.name === 'Another coil');
  assert.deepEqual(sim.magnets.circle.coils.map((c) => c.idle), sim.magnets.coils.map((_, i) => i === lone));
  assert.ok(Math.abs(sim.magnets.coils[lone].coil.amps) < 0.001);
});

test('levels: magnets are pulled and pushed, iron is only pulled', () => {
  const coils = [0, 1, 2].map((k) => ({ phase: (2 * Math.PI * k) / 3 }));
  for (let t = 0.02; t < 1; t += 0.05) {
    const both = circleLevels({ coils, pulls: false }, t, 0.66);
    assert.equal(both.filter(Boolean).length, 2);
    assert.equal(both.reduce((a, b) => a + b), 0);
    assert.ok(circleLevels({ coils, pulls: true }, t, 0.66).every((v) => v >= 0));
  }
});

test('“Measure” waits until it is going', () => {
  const sim = run(make(SMALL), { speed: 20 });
  const each = trying(sim);
  let step = each.next();
  while (!step.done) step = each.next();
  near(Math.abs(step.value.spin), 10, 0.2, 'turns per second');
});

test('with H-bridges and its program it turns just the same', { timeout: 60_000 }, async () => {
  const sim = run(make(SMALL), { speed: 10, back: true });
  const way = Math.sign(speedOf(sim, 0.3, 0.1));
  sim.reset();
  const made = makeCircuit(sim, null, (id) => `part ${id}`);
  assert.deepEqual(made.notes, []);
  const machine = new MachineCircuit(made.circuit, sim, made.links);
  const angles = [];
  const { state, error } = await runMachine(machine, 1, (t) => angles.push([t, sim.data.qpos[0]]));
  assert.equal(state, 'running', error?.text);
  const [from, to] = [angles.find(([t]) => t > 0.6), angles.at(-1)];
  near((to[1] - from[1]) / 2 / Math.PI / (to[0] - from[0]), way * 5, 0.25, 'turns per second');
});

test('crawling: its circuit and program bring it the same way', { timeout: 100_000 }, async () => {
  const b = new Builder();
  buildKit(b, { ...START, kind: 'flat', ...GOOD_FLAT });
  for (const back of [false, true]) {
    const sim = new MachineSim(mj, b.record(), { stand: 'free' });
    const alone = crawlerOf(sim);
    Object.assign(sim.settings.rhythm, Rhythm.change(sim.magnets, sim.settings.rhythm, 'crawl'), { back });
    sim.advance(1);
    const way = Math.sign(alone.look());
    sim.reset();
    const made = makeCircuit(sim, null, (id) => `part ${id}`);
    assert.deepEqual(made.notes, []);
    const machine = new MachineCircuit(made.circuit, sim, made.links);
    const crawler = crawlerOf(sim);
    const { state, error } = await runMachine(machine, 1);
    assert.equal(state, 'running', error?.text);
    assert.ok(way * crawler.look() > 0.002, `${way} ${crawler.look()}`);
    sim.delete();
  }
});

test('its numbers survive in a file, and nonsense doesn’t', () => {
  const kit = { kind: 'circle', ...GOOD_CIRCLE };
  const spec = (numbers) => cleanActuator({ name: 'x', parts: [{ key: 0, name: 'a', shape: 'x' }], card: { solid: [], puts: [], mass: 1 }, kit: numbers }).kit;
  assert.deepEqual(spec(kit), kit);
  assert.throws(() => spec({ ...kit, coils: -3 }));
});
