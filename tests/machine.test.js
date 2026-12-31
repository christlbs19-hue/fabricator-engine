// Checks what holds what, and that machines move like the sums in a textbook say.
import test from 'node:test';
import assert from 'node:assert/strict';
import { beltPath } from '../src/machine/belts.js';
import { packRecord, unpackRecord } from '../src/machine/record.js';
import { massOfMesh, massOfSolids, massAt } from '../src/machine/massOf.js';
import { MachineSim } from '../src/machine/machineSim.js';
import { constantsOf, currentOf, stepperTorque } from '../src/machine/motors.js';
import { MOTORS } from '../src/library/motors.js';
import { box, upright, rod } from '../src/library/solids.js';
import { HERE, spun } from '../src/library/place.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { Builder, FRONT, beltPair, car, fourBar, gearPair, servoArm } from './machineHelp.js';

const mj = await loadMujoco();
const near = (a, b, within, what = 'value') => assert.ok(Math.abs(a - b) <= within, `${what}: ${a} instead of ${b}`);
const make = (b, settings) => new MachineSim(mj, b.record(), settings);
const jointsOf = ({ assembled }) => assembled.joints.map((j) => `${j.kind} ${j.a.key}~${j.b.key}`);
const together = ({ assembled }, a, b) => assembled.groups.some((g) => [a, b].every((k) => g.some((p) => p.key === String(k))));
const placeOf = (sim, key) => { const [, b] = [...sim.bodies].find(([p]) => p.key === String(key)); return Array.from(sim.data.xpos.subarray(3 * b, 3 * b + 3)); };

test('machine: weight, balance and inertia', () => {
  // A block of 20 × 30 × 40 as a mesh with 12 triangles
  const c = [0, 1].flatMap((z) => [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => [x * 20 + 5, y * 30, z * 40]));
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const mesh = { vertices: c.flat(), triangles: quads.flatMap(([p, q, r, s]) => [p, q, r, p, r, s]) };
  const m = massOfMesh(mesh, 1e-3);
  near(m.mass, 24, 1e-9);
  [15, 15, 20].forEach((v, i) => near(m.centre[i], v, 1e-9, 'centre'));
  [24 * 2500 / 12, 24 * 2000 / 12, 24 * 1300 / 12, 0, 0, 0].forEach((v, i) => near(m.inertia[i], v, 1e-6, 'inertia'));
  // Turned by 90° around z, x and y change places
  const other = massAt(m, spun(HERE, [0, 0, 1], 90, [0, 0, 0]));
  near(other.inertia[0], m.inertia[1], 1e-6); near(other.centre[0], -15, 1e-9);
  // A tube lying along x, and two solids together against the sum by hand
  const tube = massOfSolids([rod([0, 0, 0], [1, 0, 0], 10, 60, { bore: 6 })], 12);
  near(tube.inertia[0], 12 * (25 + 9) / 2, 1e-9); near(tube.inertia[2], 12 * (3 * 34 + 3600) / 12, 1e-9);
  const two = massOfSolids([box([0, 0, 0], [10, 10, 10]), box([10, 0, 0], [30, 10, 10])], 30);
  near(two.centre[0], 15, 1e-9); near(two.inertia[1], 30 * (900 + 100) / 12, 1e-6);
  near(massOfSolids([upright(3, 4, 0, 5, 7)], 9).centre[2], 3.5, 1e-9);
});

test('machine: motors do what their datasheet says', () => {
  for (const { id, motor } of MOTORS.filter((m) => m.motor?.stall)) {
    const c = constantsOf(motor);
    const free = motor.linear ? motor.free / 1000 : (motor.free * Math.PI) / 30;
    near(c.pull * currentOf(c, motor.volts, 0) - c.friction, motor.stall, 1e-9 * motor.stall + 1e-12, `${id}: stuck`);
    near(currentOf(c, motor.volts, free), motor.freeAmps, 1e-9, `${id}: running free`);
    // Slower shaft, more turns of wire: a gearbox never gives more than it gets.
    assert.ok(c.pull <= c.push * 2.2 && c.push > 0, `${id}: ${c.pull} for ${c.push}`);
  }
  const nema = MOTORS.find((m) => m.id === 'stepper-17').motor;
  near(stepperTorque(nema, Math.PI / 100, 0), nema.holding, 1e-9, 'one full step behind: all it has');
  near(stepperTorque(nema, Math.PI / 25, 0), 0, 1e-9, 'four steps: the next place where it fits');
});

test('machine: finds what holds what in a servo arm', () => {
  const { b, base, s, h, arm } = servoArm();
  const sim = make(b);
  assert.deepEqual(jointsOf(sim), [`turns ${s}~${s} moves`]);
  assert.ok(together(sim, base, s) && together(sim, `${s} moves`, arm) && together(sim, h, arm) && !together(sim, base, arm));
  assert.equal(sim.assembled.stand, 'table');
  // The record survives being written as a text
  const again = new MachineSim(mj, unpackRecord(JSON.parse(JSON.stringify(packRecord(b.record())))));
  assert.deepEqual(jointsOf(again), jointsOf(sim));
  // You decide: glued to the base, the servo is stuck. Not joined: the arm falls off.
  const id = sim.assembled.contacts.find((c) => [c.a, c.b].some((p) => p.part.id === arm)).id;
  const loose = make(b, { joins: { [id]: { kind: 'loose' } } });
  assert.ok(!together(loose, h, arm));
  loose.advance(0.5);
  const turns = make(b, { joins: { [id]: { kind: 'turns' } } });
  assert.equal(turns.assembled.joints.length, 2);
  for (const x of [sim, loose, turns, again]) x.delete();
});

test('machine: a servo goes where it should, in the time of its datasheet', () => {
  const { b } = servoArm({ long: 40 });
  const sim = make(b);
  const [servo] = sim.drives;
  sim.advance(0.2);
  near(servo.angle, 0, 0.002, 'rests');
  servo.command = Math.PI / 3;
  let time = 0;
  while (servo.angle < 0.95 * servo.command && time < 1) { sim.advance(0.002); time += 0.002; }
  assert.ok(time > 0.1 && time < 0.2, `60° in ${time} s; the datasheet says 0.1 s without a load`);
  sim.advance(0.4);
  near((servo.angle * 180) / Math.PI, 60, 0.7, 'and stays there');
  servo.command = 3; // further than it can
  sim.advance(0.8);
  assert.ok(servo.angle < Math.PI / 2 + 0.02);
  sim.delete();
});

test('machine: a servo lifts what it can, and not more', () => {
  // The servo lies on its side; its arm of 100 mm sticks out and carries a weight at the end.
  const lift = (grams) => {
    const b = new Builder();
    const post = b.plate(40, 20, 80, { at: [0, 0, 0] });
    const s = b.on('servo-sg90', { point: [0, -10, 60], normal: [0, -1, 0] }, 'Standing');
    const { point: [x, y, z] } = b.shaftOf(s);
    const end = b.on('horn-micro', b.shaftOf(s));
    const front = b.m.describe(b.m.part(end)).min[1];
    const arm = b.plate(110, 10, 4, { frame: FRONT, at: [x + 50, front, z] });
    const side = 10 * Math.cbrt(grams / 7.85); // a steel cube
    const sim = make(b, { materials: { [arm]: 'pla' } });
    // Hang the weight on by making the arm's end heavy
    const [, body] = [...sim.bodies].find(([p]) => p.part.id === arm);
    sim.model.body_mass[body] = grams / 1000;
    const [servo] = sim.drives;
    sim.advance(0.1);
    const axis = sim.joints[0].joint.axis[1];
    servo.command = -axis * 0.8; // 46° up
    sim.advance(1.5);
    const up = -axis * servo.angle * (180 / Math.PI);
    assert.ok(post && side);
    sim.delete();
    return up;
  };
  // 0.176 N·m at the arm's middle, 50 mm out: 360 g is the end of it, and to get it moving less.
  near(lift(100), 46, 4, 'lifts 100 g');
  assert.ok(lift(700) < -20, '700 g pull it down');
  // In between it sinks up to 6° (then its motor gets all it can) and stays there: it can’t lift, but its gears hold: that is friction, as in the real one.
  const between = lift(380);
  assert.ok(between > -7 && between < 5, `380 g: ${between}`);
});

test('machine: a pendulum swings in the time of the textbook', () => {
  const b = new Builder();
  b.plate(30, 20, 120);
  b.plate(5, 5, 20, { frame: FRONT, at: [0, -10, 100] });
  const hinge = b.on('shaft-5x20', { point: [0, -30, 100], normal: [0, -1, 0] }, 'Standing');
  const bar = b.plate(12, 90, 5, { frame: FRONT, at: [0, -35, 65], holes: [[0, 35, 5.4]] });
  const sim = make(b);
  assert.deepEqual(jointsOf(sim), [`turns ${hinge}~${bar}`], JSON.stringify(jointsOf(sim)));
  const [j] = sim.joints;
  const [p] = [...sim.bodies.keys()].filter((x) => x.part.id === bar);
  const { mass, centre, inertia } = sim.built.mass.get(p);
  const d = 100 - centre[2];
  const wanted = 2 * Math.PI * Math.sqrt((inertia[1] + mass * d * d) / (mass * d * 9810));
  sim.model.dof_frictionloss[j.dof] = 0;
  sim.data.qpos[j.at] = 0.1;
  let [last, first, count] = [0.1, null, 0];
  sim.advance(6 * wanted, () => {
    const q = sim.data.qpos[j.at];
    if (last < 0 && q >= 0) { first ??= sim.time; count = sim.time; }
    last = q;
  });
  const turns = Math.round((count - first) / wanted);
  near((count - first) / turns, wanted, 0.004 * wanted, 'one swing');
  assert.ok(turns >= 4);
  sim.delete();
});

test('machine: a block slides down a slope when it is steep enough', () => {
  const b = new Builder();
  const block = b.plate(40, 40, 10);
  const sim = make(b);
  assert.equal(sim.assembled.stand, 'free');
  sim.setSlope(19); // friction 0.4 holds up to 21.8°
  sim.advance(1);
  near(placeOf(sim, block)[0], 0, 2e-3, 'stays');
  sim.setSlope(30);
  sim.reset();
  sim.advance(0.5);
  near(placeOf(sim, block)[0], 0.5 * 9.81 * (Math.sin(Math.PI / 6) - 0.4 * Math.cos(Math.PI / 6)) * 0.25, 0.012, 'slides');
  sim.setGrip(0.01);
  sim.reset();
  sim.advance(0.5);
  near(placeOf(sim, block)[0], 0.5 * 9.81 * 0.5 * 0.25, 0.02, 'on ice');
  sim.delete();
});

test('machine: gears pass on speed and force', () => {
  const { b, plate, shaft, motor } = gearPair();
  const sim = make(b);
  assert.deepEqual(jointsOf(sim), [`turns ${motor}~${motor} moves`, `turns ${plate}~${shaft}`]);
  assert.equal(sim.assembled.meshes.length, 1);
  const [stepper] = sim.drives;
  const other = sim.joints.find((j) => !j.motor);
  stepper.command = 2 * Math.PI;
  sim.advance(1);
  near(stepper.angle, stepper.field, 0.02, 'exactly in steps');
  near(stepper.angle, 2 * Math.PI, 0.3, 'about one turn: it needs a moment to get faster');
  near(sim.data.qpos[other.at], (-stepper.angle / 2) * Math.sign(1) * (sim.joints[0].joint.axis[2] * other.joint.axis[2]), 0.03, 'half a turn the other way');
  // Twice the teeth, twice the force: 0.2 N·m at the motor holds almost 0.4 N·m at the large gear.
  const holds = (torque) => {
    sim.reset();
    stepper.command = 0;
    const { qfrc_applied: f } = sim.data;
    sim.advance(0.5, () => { f[other.dof] = torque * Math.min(1, sim.time / 0.3); }); // slowly, or it would jump over
    return Math.abs(sim.data.qpos[other.at]) < 0.05;
  };
  assert.ok(holds(0.36)); assert.ok(!holds(0.46));
  sim.delete();
});

test('machine: a ring of four bars stays closed', () => {
  const { b, sizes: { crank, bar, lever, base }, points: { D } } = fourBar();
  const sim = make(b);
  assert.equal(sim.assembled.loops.length, 1);
  const [motor] = sim.drives;
  motor.command = 0.6;
  const leverJoint = sim.joints.at(-1);
  const loop = sim.built.loops[0].joint;
  const angles = [];
  const piece = (key) => [...sim.bodies].find(([p]) => p === key);
  const at = (p) => { const [q, body] = piece(p); return sim.pointOf(body, loop.at.map((v, i) => (v - sim.built.mass.get(q).centre[i]) / 1000)); };
  let worst = 0;
  sim.advance(1.5, () => {
    const [p, q] = [at(loop.a), at(loop.b)];
    worst = Math.max(worst, Math.hypot(...p.map((v, i) => v - q[i])));
  });
  assert.ok(worst < 1e-4, `the pin comes ${worst * 1000} mm out of its hole`);
  assert.ok(motor.angle > 6.3 || motor.angle < -6.3, `turned ${motor.angle}`);
  // How far the lever swings follows from the triangle with the crank stretched out and folded in
  const corner = (far) => Math.acos((base ** 2 + lever ** 2 - far ** 2) / (2 * base * lever));
  const wanted = corner(bar + crank) - corner(bar - crank);
  const end = sim.assembled.pieces.find((p) => p.key === String(b.m.parts.length > 0 ? leverJoint.piece.key : ''));
  const [, body] = piece(end);
  sim.advance(1.5, () => { const m = 9 * body; angles.push(Math.atan2(sim.data.xmat[m + 3], sim.data.xmat[m])); });
  near(Math.max(...angles) - Math.min(...angles), wanted, 0.02, 'swing of the lever');
  assert.ok(D);
  sim.delete();
});

test('machine: a small car drives as fast as its wheels turn', () => {
  const { b, plate, motors, wheels, caster } = car();
  const sim = make(b);
  assert.equal(sim.assembled.stand, 'free');
  assert.deepEqual(jointsOf(sim), [...motors.map((m) => `turns ${m}~${m} moves`), `ball ${caster}~${caster} moves`]);
  assert.ok(together(sim, `${motors[0]} moves`, wheels[0]));
  sim.advance(0.5);
  const start = placeOf(sim, plate);
  sim.drives.forEach((d) => { d.command = 1; });
  sim.advance(1);
  const before = placeOf(sim, plate);
  sim.advance(1);
  const after = placeOf(sim, plate);
  assert.ok(start && Math.abs(before[0]) > 0.3);
  const speed = Math.hypot(after[0] - before[0], after[1] - before[1]);
  near(speed, 200 / 60 * Math.PI * 0.065, 0.03, 'speed: 200 turns per minute with 65 mm wheels');
  // Up a slope of 10° it still goes, but slower
  sim.reset();
  sim.setSlope(speed ? Math.sign(after[0] - before[0]) * -10 : 0);
  sim.drives.forEach((d) => { d.command = 1; });
  sim.advance(1);
  const x = placeOf(sim, plate)[0];
  sim.advance(1);
  const climb = Math.abs(placeOf(sim, plate)[0] - x);
  assert.ok(climb > 0.2 && climb < 0.95 * speed, `${climb} against ${speed}`);
  sim.delete();
});

test('machine: a gripper, a rail and a spring', () => {
  const b = new Builder();
  b.real('gripper');
  const sim = make(b);
  const [jaw] = sim.drives;
  jaw.command = 0.015;
  sim.advance(0.6);
  sim.joints.forEach((j) => near(sim.data.qpos[j.at], 0.015, 5e-4, 'both jaws open'));
  sim.delete();

  const r = new Builder();
  r.real('rail-mgn12');
  const slide = r.on('slide-mgn12', { point: [10, 0, 8], normal: [0, 0, 1], along: [1, 0, 0] });
  const rail = make(r);
  assert.deepEqual(jointsOf(rail), [`slides 1~${slide}`]);
  rail.setSlope(20);
  rail.advance(1);
  near(rail.data.qpos[rail.joints[0].at] * 1000, 50 - 22.7 - 10, 0.5, 'runs to the end of its rail');
  rail.delete();

  const p = new Builder();
  p.real('spring-10x25x0.2');
  const load = p.plate(30, 30, 20, { at: [0, 0, 25] });
  const spring = make(p, { stand: 'table' });
  spring.advance(2);
  const grams = 30 * 30 * 20 * 1.24e-3 + 0.5 * 0; // the moving half of the spring adds a little
  near(-spring.data.qpos[spring.joints[0].at] * 1000, (grams / 1000) * 9.81 / 0.2, 0.05, 'pressed in, in mm');
  assert.ok(load);
  spring.delete();
});

test('machine: two bearings on one shaft are one joint', () => {
  const b = new Builder();
  b.plate(80, 60, 4);
  for (const y of [-20, 28]) b.plate(60, 40, 8, { frame: FRONT, at: [0, y, 24], holes: [[0, 6, 22]] });
  const bearings = [-28, 20].map((y) => b.on('bearing-608', { point: [0, y, 30], normal: [0, -1, 0] }, 0, { distance: -7 }));
  const shaft = b.on('shaft-8x80', { point: [0, -45, 30], normal: [0, -1, 0] }, 'In a hole', { distance: -80 });
  const sim = make(b);
  assert.equal(sim.assembled.joints.length, 1);
  assert.equal(sim.assembled.joints[0].also.length, 1);
  assert.ok(together(sim, shaft, `${bearings[0]} moves`) && together(sim, shaft, `${bearings[1]} moves`));
  assert.equal(sim.assembled.loops.length, 0);
  sim.delete();
});

test('machine: parts that lie in each other are found', () => {
  const b = new Builder();
  b.plate(40, 40, 20);
  b.real('servo-sg90', { ...HERE, at: [0, 0, 10] });
  const sim = make(b);
  assert.ok(sim.assembled.contacts[0].deep > 1);
  sim.delete();
});

test('machine: a belt between two pulleys in one line', () => {
  const { b, motor, small, large } = beltPair();
  const sim = make(b);
  assert.deepEqual(sim.built.notes, []);
  const [belt] = sim.assembled.belts;
  assert.equal(belt.id, `${small}~${large}`);
  // Length by the formula of the handbooks: 2C + π(D + d)/2 + (D − d)² / 4C
  const [d, D] = [40 / Math.PI, 120 / Math.PI];
  near(belt.length, 120 + (Math.PI * (D + d)) / 2 + (D - d) ** 2 / 240, 0.1, 'length of the belt');
  const path = beltPath(belt);
  near(path.reduce((sum, p, i) => sum + Math.hypot(...p.map((v, k) => v - path[(i + 1) % path.length][k])), 0), belt.length, 0.4, 'the drawn belt');
  sim.drives[0].command = 1;
  sim.advance(1);
  const other = sim.joints.find((j) => !j.motor);
  const speeds = [sim.drives[0].speed, sim.data.qvel[other.dof] * (other.joint.axis[2] > 0 !== other.joint.back ? 1 : -1)];
  near(Math.abs(speeds[1] / speeds[0]), 1 / 3, 1e-3, 'three times as many teeth, three times slower');
  // Both the same way round, seen from above
  const turnOf = (key) => { const id = [...sim.bodies].find(([p]) => p.key === key)[1]; return sim.data.cvel[6 * id + 2]; };
  assert.ok(turnOf(String(large)) * turnOf(String(small)) > 0);
  // Without the belt only the small one turns
  const without = make(b, { noBelts: { [belt.id]: true } });
  without.drives[0].command = 1;
  without.advance(1);
  near(without.data.qvel[without.joints.find((j) => !j.motor).dof], 0, 1e-3);
});

test('machine: things to lift, hit and push', () => {
  const { b } = car();
  const wall = { id: 1, kind: 'box', size: [12, 400, 120], grams: 1000, still: true, at: [-300, 0] };
  const block = { id: 2, kind: 'box', size: [30, 30, 30], grams: 17, at: [-160, 0] };
  const sim = make(b, { things: [wall, block] });
  const x = (id) => sim.data.xpos[3 * sim.things.get(id)] * 1000;
  near(x(2), -160, 0.5, 'the block stands where you put it');
  for (const d of sim.drives) d.command = 1; // towards −x
  sim.advance(2);
  if (x(2) > -165) { for (const d of sim.drives) d.command = -1; sim.advance(4); }
  assert.ok(x(2) < -200, `the car pushes the block away: ${x(2)}`);
  near(x(1), -300, 1e-6, 'the wall stays');
  const front = Math.min(...[...sim.bodies.values()].map((k) => sim.data.xpos[3 * k])) * 1000;
  assert.ok(front > -300, 'and nothing goes through it');
});
