// Your own motors: what they are made of, and if they behave like their numbers say.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PARTS, partOf } from '../src/library/catalogue.js';
import { isOwn, learn, motorSpec, specsOf } from '../src/library/own.js';
import { cleanForm, comesOut, formOf, motorOf, startOf, TYPES, wrongWith } from '../src/library/ownMotor.js';
import { sizeOf } from '../src/library/catalogue.js';
import { fitsOn } from '../src/library/fits.js';
import { constantsOf, strongest } from '../src/machine/motors.js';
import { frontOf, swapPlace } from '../src/library/swap.js';
import { spotOf, wayOf } from '../src/library/place.js';
import { MachineSim } from '../src/machine/machineSim.js';
import { packRecord, recordOf, unpackRecord } from '../src/machine/record.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { Forces } from '../src/machine/forces.js';
import { Strength } from '../src/machine/strength.js';
import { PARTS as CIRCUIT } from '../src/circuit/parts.js';
import { plain, readCircuit } from '../src/circuit/store.js';
import { makeCircuit } from '../src/machine/makeCircuit.js';
import { MachineCircuit } from '../src/machine/machineCircuit.js';
import { motorTool } from '../src/model/ownTools.js';
import { Builder, runMachine } from './machineHelp.js';

const mj = await loadMujoco();
const near = (a, b, share, what) => assert.ok(Math.abs(a - b) <= share * Math.abs(b), `${what}: ${a} instead of ${b}`);
const RPM = (2 * Math.PI) / 60;
const made = (name, form) => { const spec = motorSpec(name, form); learn([spec]); return spec.id; };

test('a recipe always gives the same id, and another number another one', () => {
  const form = startOf('dc');
  assert.equal(motorSpec('A', form).id, motorSpec('A', { ...form }).id);
  assert.notEqual(motorSpec('A', form).id, motorSpec('A', { ...form, stall: 1.01 }).id);
  assert.notEqual(motorSpec('A', form).id, motorSpec('B', form).id);
  assert.ok(isOwn(motorSpec('A', form).id));
});

test('nonsense from a file does no harm', () => {
  const form = cleanForm({ type: 'rocket', volts: 'x', stall: -5, free: NaN, like: '../../x', body: 'same', screw: 7 });
  assert.equal(form.type, 'dc');
  assert.equal(form.body, 'round');
  assert.ok(form.stall > 0 && form.free > 0 && !form.like);
  learn([null, {}, { id: 'mine-<b>', name: 5, form: {} }, { id: 'mine-abc', name: 'x\nimport os', form: {} }, { id: 'mine-xyz', form: null }]);
  assert.equal(partOf('mine-abc').name, 'x import os');
  assert.equal(partOf('mine-<b>'), null);
  assert.equal(partOf('mine-nothere'), null);
});

test('every kind starts with numbers that belong together, and has a full card', () => {
  for (const [type] of TYPES) {
    const form = startOf(type);
    assert.equal(wrongWith(form), null, type);
    const card = partOf(made(`Start ${type}`, form));
    assert.ok(card.mass > 20 && card.mass < 2000, `${type}: ${card.mass} g`);
    assert.ok(sizeOf(card).every((v) => v > 5));
    assert.ok(card.circuit && card.puts.length === 3 && comesOut(form).length > 20);
  }
});

test('every motor of the library can be opened to change it, and gives the same motor back', () => {
  for (const card of PARTS.filter((p) => p.motor)) {
    const form = formOf(card);
    assert.equal(wrongWith(form), null, `${card.id}: ${wrongWith(form)}`);
    const again = partOf(made(`My ${card.id}`, form));
    for (const [key, v] of Object.entries(card.motor)) {
      if (typeof v === 'number') near(again.motor[key], v, 1e-6, `${card.id} ${key}`);
      else assert.equal(again.motor[key], v, `${card.id} ${key}`);
    }
    assert.deepEqual(again.solid, card.solid);
    assert.equal(again.mass, card.mass);
    assert.deepEqual(fitsOn(again).filter((id) => !isOwn(id)), fitsOn(card), card.id);
    // The same with another body
    for (const body of ['round', 'box']) {
      const other = partOf(made(`Body ${card.id} ${body}`, { ...form, body }));
      assert.ok(other.solid.length && sizeOf(other).every((v) => v > 1), card.id);
    }
  }
});

test('a motor that would give more energy than it takes is refused, with the current it needs', () => {
  const form = { ...startOf('dc'), volts: 6, stall: 2, free: 200, stallAmps: 1, freeAmps: 0.1 };
  const said = wrongWith(form);
  assert.match(said, /more energy than it takes/);
  const least = Number(/at least ([\d.]+) A/.exec(said)[1]);
  assert.equal(wrongWith({ ...form, stallAmps: least * 1.02 }), null);
});

test('KV and ohms give the torque of the textbook: 60 / (2π KV) per A', () => {
  const form = cleanForm({ ...startOf('dc'), by: 'kv', kv: 100, volts: 24, ohms: 0.1, freeAmps: 1, mostAmps: 30, gears: 'none' });
  const motor = motorOf(form);
  const c = constantsOf(motor);
  near(c.pull, 9.5493 / 100, 1e-4, 'N·m per A');
  near(c.push, 9.5493 / 100, 1e-4, 'V per rad/s');
  near(strongest(motor), (9.5493 / 100) * 29, 1e-4, 'at 30 A');
  // 1 : 9 with 90 %
  const geared = motorOf({ ...form, ratio: 9, good: 90 });
  near(strongest(geared), strongest(motor) * 8.1, 1e-6, 'after the gears');
  near(geared.free, motor.free / 9, 1e-6, 'and slower');
});

/** An own motor under a plate, with an arm of 100 mm and 50 g at its end, or whatever hang() adds. */
function onPlate(id, hang) {
  const b = new Builder();
  b.plate(160, 80, 6, { at: [0, 0, 150] });
  const m = b.on(id, { point: [0, 0, 150], normal: [0, 0, -1] }, partOf(id).puts.some((p) => p.name === 'Shaft through') ? 'Shaft through' : partOf(id).puts[0].name);
  b.room([m]);
  hang?.(b, m);
  return { b, m, sim: new MachineSim(mj, b.record(), { stand: 'table' }) };
}

test('it turns as fast as its numbers say, and stuck it pulls and takes what they say', () => {
  const id = made('Fast', { ...startOf('dc'), stall: 1.2, free: 90, stallAmps: 4, freeAmps: 0.3 });
  const { sim } = onPlate(id, (b, m) => b.round(20, 4, [0, 0, b.shaftOf(m).point[2] + 10]));
  const [d] = sim.drives;
  assert.equal(d.kind, 'dc');
  d.command = 1;
  sim.advance(1.5);
  near(d.speed, 90 * RPM, 0.03, 'speed');
  near(d.amps, 0.3, 0.15, 'free current');
  sim.data.qvel.fill(0);
  near(d.force(0, 0, 0.001), constantsOf(d.motor).pull * 4, 1e-6, 'stuck');
  near(d.amps, 4, 1e-6, 'stuck current');
});

test('a servo that turns 270° goes to both ends, by hand and with a circuit', async () => {
  const id = made('Wide', { ...startOf('servo'), range: 270 });
  const { sim } = onPlate(id);
  const [d] = sim.drives;
  assert.equal(d.kind, 'servo');
  for (const goal of [135, -135]) {
    d.command = goal * (Math.PI / 180);
    sim.advance(1.5);
    near(d.angle, d.command, 0.02, `at ${goal}°`);
  }
  sim.reset();
  const { circuit, links } = makeCircuit(sim, null, () => 'Wide');
  assert.equal(circuit.parts.find((p) => p.type === 'servo').values.kind, id);
  assert.match(circuit.parts.find((p) => p.type === 'pico').values.code, /most=135/);
  const machine = new MachineCircuit(circuit, sim, links);
  let most = 0;
  const { error } = await runMachine(machine, 2.2, () => { most = Math.max(most, Math.abs(d.angle)); });
  assert.equal(error, undefined);
  near(most, 30 * (Math.PI / 180), 0.12, 'the program asks for 30°, and it turns 30°');
});

test('one that pushes straight lifts what it can, and not more', () => {
  const form = { ...startOf('linear'), stall: 40, free: 40 };
  const id = made('Push', form);
  for (const [height, able] of [[40, true], [160, false]]) { // 60 × 60 × h of PLA: 1.8 N and more; steel weights make the rest
    const b = new Builder();
    const m = b.on(id, { point: [0, 0, 0], normal: [0, 0, 1] }, 'Standing');
    const block = b.plate(100, 100, height, { at: [0, 0, b.shaftOf(m).point[2] + 14.5] });
    const sim = new MachineSim(mj, b.record(), { stand: 'table', materials: { [block]: 'aluminium' } });
    const [d] = sim.drives;
    const weight = sim.built.mass.get(sim.assembled.pieces.find((p) => p.part.id === block)).mass * 9.81e-3;
    assert.equal(d.kind, 'dc');
    d.command = 1;
    sim.advance(3);
    assert.equal(d.angle > 0.045, able, `${weight.toFixed(1)} N: came out ${(d.angle * 1000).toFixed(1)} mm`);
    if (able) assert.ok(d.angle < 0.0505, 'it stops at its end');
  }
});

test('its load is measured like that of any motor', () => {
  const id = made('Disc', { ...startOf('dc'), out: 'disc', disc: 24, d: 32 });
  const { sim } = onPlate(id, (b, m) => b.plate(140, 24, 6, { at: [50, 0, b.shaftOf(m).point[2]] }));
  const strength = new Strength(sim, new Forces(sim));
  assert.ok(strength.checks.some((c) => c.what === 'Its turning force'));
  assert.ok(strength.checks.some((c) => c.what === 'Heat'));
});

test('files carry the recipes: model, machine and circuit', () => {
  const spec = motorSpec('Travels', { ...startOf('stepper'), holding: 0.77 });
  learn([spec]);
  const b = new Builder();
  b.real(spec.id);
  assert.deepEqual(JSON.parse(b.m.save()).own, [spec]);
  assert.deepEqual(recordOf([{ id: 1, name: 'x', real: spec.id, place: {} }]).own, [spec]);
  const again = unpackRecord(JSON.parse(JSON.stringify(packRecord(b.record()))));
  assert.deepEqual(again.own, [spec]);
  assert.equal(specsOf(['servo-sg90']), undefined);
  const stepper = { id: 'M1', type: 'stepper', x: 0, y: 0, turn: 0, values: { kind: spec.id } };
  const kept = plain({ name: 'x', parts: [stepper], wires: [] });
  assert.deepEqual(kept.own, [spec]);
  assert.equal(readCircuit(JSON.stringify(kept)).parts[0].values.kind, spec.id);
  assert.ok(CIRCUIT.stepper.fields[0].options.some(([id]) => id === spec.id));
});

test('changing a motor keeps its shaft where it is, and what sits on it', () => {
  const b = new Builder();
  const m = b.on('motor-tt', { point: [0, 0, 0], normal: [0, 0, 1] }, 'Lying');
  const wheel = b.on('wheel-65', b.shaftOf(m));
  const before = b.m.part(m);
  const tool = motorTool({ id: 'motor-tt', parts: [m] });
  tool.values.force *= 2; tool.values.stallAmps *= 2;
  tool.changed('force');
  b.m.commit(tool.step());
  assert.deepEqual(b.m.part(m).place, before.place);
  assert.equal(partOf(b.m.part(m).real).motor.stall.toFixed(3), (2 * partOf('motor-tt').motor.stall).toFixed(3));
  // Now a round body: the front of the shaft and its direction stay
  const now = motorTool({ id: b.m.part(m).real, parts: [m] });
  now.values.body = 'round';
  b.m.commit(now.step());
  const card = partOf(b.m.part(m).real);
  const [old, front] = [frontOf(partOf('motor-tt')), frontOf(card)];
  spotOf(b.m.part(m).place, front.at).forEach((v, i) => near(v + 100, spotOf(before.place, old.at)[i] + 100, 1e-6, 'front'));
  wayOf(b.m.part(m).place, front.axis).forEach((v, i) => near(v + 2, wayOf(before.place, old.axis)[i] + 2, 1e-6, 'direction'));
  assert.equal(b.m.part(wheel).on, undefined);
  b.m.undo(); b.m.undo();
  assert.equal(b.m.part(m).real, 'motor-tt');
  assert.deepEqual(swapPlace(partOf('servo-sg90'), partOf('servo-sg90'), before.place).at, before.place.at);
});

test('the units of the fields: kg·cm, and seconds for 60°', () => {
  const tool = motorTool({ id: 'servo-sg90', parts: [1] });
  tool.values.unit = 'kg·cm';
  tool.changed('unit');
  near(tool.values.force, 1.8, 1e-3, 'kg·cm');
  near(tool.values.quick, 0.1, 1e-3, 's for 60°');
  tool.values.type = 'stepper';
  tool.changed('type');
  assert.equal(tool.values.unit, 'N·m');
  assert.equal(tool.form.body, 'same');
  assert.ok(tool.spec);
});

/** A machine with this motor and a disc, driven by the circuit and program that are made for it. */
async function driven(id, seconds, look) {
  const { sim } = onPlate(id, (b, m) => { const { point } = b.shaftOf(m); b.round(24, 5, [point[0], point[1], point[2] - 6]); });
  const { circuit, links, notes } = makeCircuit(sim, null, () => 'Mine');
  const machine = new MachineCircuit(circuit, sim, links);
  const { error } = await runMachine(machine, seconds, () => look(sim.drives[0], machine));
  assert.equal(error, undefined);
  const said = circuit.parts.map((p) => [p.id, machine.electric.problem(p)]).filter(([, p]) => p?.state === 'bad');
  assert.deepEqual(said, [], 'nothing in the circuit complains');
  assert.ok(circuit.parts.every((p) => !p.broken));
  return { circuit, notes, d: sim.drives[0] };
}
const has = (circuit, type) => circuit.parts.filter((p) => p.type === type);

test('a joint motor of a robot (24 V, brushless): right battery, turns both ways as fast as it should', async () => {
  const id = made('Joint', { ...startOf('dc'), by: 'kv', kv: 100, volts: 24, ohms: 0.3, freeAmps: 0.6, mostAmps: 20, ratio: 9, good: 90, brushless: true, gears: 'metal', d: 80, long: 40 });
  let [ahead, back, amps] = [0, 0, 0];
  const { circuit } = await driven(id, 4.4, (d) => { ahead = Math.max(ahead, d.speed); back = Math.min(back, d.speed); amps = Math.max(amps, Math.abs(d.amps)); });
  assert.equal(has(circuit, 'battery')[0].values.kind, 'lipo6');
  assert.equal(has(circuit, 'brushless').length, 1);
  const wants = 0.7 * 22.2 * 100 * RPM / 9; // the program asks for 70 %
  near(ahead, wants, 0.05, 'ahead');
  near(-back, wants, 0.05, 'back');
  assert.ok(amps < 20.5, `its driver keeps the current below 20 A: ${amps}`);
});

test('a strong motor of 20 A gets a strong driver, a 12 V servo its 12 V, a small one what it always got', async () => {
  const strong = made('Wiper', { ...startOf('dc'), stall: 9, free: 90, stallAmps: 20, freeAmps: 1.5, d: 60, long: 90 });
  let fast = 0;
  const { circuit } = await driven(strong, 1.4, (d) => { fast = Math.max(fast, d.speed); });
  assert.equal(has(circuit, 'motorDriverBig').length, 1);
  near(fast, 0.7 * 90 * RPM * (11.1 / 12), 0.08, 'speed');
  const servo = made('High volts', { ...startOf('servo'), volts: 12, stall: 4 });
  const made12 = await driven(servo, 0.6, () => {});
  assert.equal(has(made12.circuit, 'converter').length, 1, 'only the Pico needs a converter');
  const small = await driven('servo-metal', 0.3, () => {});
  assert.equal(has(small.circuit, 'battery')[0].values.kind, 'lipo2');
});
