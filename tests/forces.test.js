// Are the forces between the pieces of a machine right, and what they do to shafts, gears and screws?
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HERE } from '../src/library/place.js';
import { Forces } from '../src/machine/forces.js';
import { MachineSim } from '../src/machine/machineSim.js';
import { Strength, shaftStress, toothShape } from '../src/machine/strength.js';
import { seenFrom } from '../src/model/wrench.js';
import { cross, length, sub } from '../src/model/vec.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { beltPair, Builder, car, fourBar, FRONT, gearPair, lift, planetary, servoArm } from './machineHelp.js';

const mujoco = await loadMujoco();
const G = 9.81;
const near = (value, wanted, share, what) => assert.ok(Math.abs(value - wanted) <= share * Math.abs(wanted), `${what}: ${value} instead of ${wanted}`);

function open(builder, settings = {}) {
  const sim = new MachineSim(mujoco, builder.record(), settings);
  const forces = new Forces(sim);
  return { sim, forces, strength: new Strength(sim, forces) };
}
/** Runs for a while, and measures like the page does. */
function run({ sim, forces, strength }, seconds, every = 0.004) {
  let since = 0;
  sim.advance(seconds, (dt) => {
    since += dt;
    if (since < every - 1e-9) return;
    forces.read();
    strength.sample(since);
    since = 0;
  });
  forces.read();
}
const massOf = (sim, pieces) => pieces.reduce((s, p) => s + sim.built.mass.get(p).mass, 0) / 1000;

/** How far the forces on a piece are from its mass × acceleration, in N. */
function worstMistake({ sim, forces }) {
  const { data, model } = sim;
  forces.wide = new Set(sim.assembled.pieces); // also look at what touches real parts
  forces.read();
  let worst = 0;
  for (const [piece, body] of sim.bodies) {
    const sum = [0, 0, 0];
    const add = (w, times = 1) => sum.forEach((_, i) => { sum[i] += times * w[i]; });
    for (const l of forces.links) { if (l.a === piece) add(l.onA); if (l.b === piece) add(l.onB); }
    for (const s of forces.spots.get(piece) ?? []) add(s.f);
    for (const t of forces.teeth) { if (t.a === piece) add(forces.toStart(piece, t.now.at, t.now.f)); if (t.b === piece) add(forces.toStart(piece, t.now.at, t.now.f), -1); }
    // The acceleration of its balance point; for MuJoCo gravity is part of it
    const root = 3 * model.body_rootid[body];
    const [a, v] = [data.cacc.subarray(6 * body, 6 * body + 6), data.cvel.subarray(6 * body, 6 * body + 6)];
    const arm = [0, 1, 2].map((i) => data.xipos[3 * body + i] - data.subtree_com[root + i]);
    const [turn, speedUp] = [[a[0], a[1], a[2]], [a[3], a[4], a[5]]];
    const w = [v[0], v[1], v[2]];
    const speed = cross(w, arm).map((x, i) => x + v[3 + i]);
    const all = speedUp.map((x, i) => x + cross(turn, arm)[i] + cross(w, speed)[i]).map((x) => x * model.body_mass[body]);
    const seen = [0, 1, 2].map((i) => data.xmat[9 * body + i] * all[0] + data.xmat[9 * body + 3 + i] * all[1] + data.xmat[9 * body + 6 + i] * all[2]);
    worst = Math.max(worst, length(sub(sum, seen)));
  }
  return worst;
}

test('on every piece all forces add up to mass × acceleration', () => {
  for (const [make, command] of [[servoArm, 1], [fourBar, 0.7], [gearPair, 3], [beltPair, 1], [car, 1], [planetary, 3], [lift, 3]]) {
    const all = open(make().b);
    for (const d of all.sim.drives) d.command = command;
    for (let i = 0; i < 10; i++) {
      all.sim.advance(0.03);
      const mistake = worstMistake(all);
      assert.ok(mistake < 0.02 * all.sim.weight, `${make.name}: ${mistake} N`);
    }
  }
});

test('the horn of a servo carries the arm, and both feet carry the rest', () => {
  const { b, arm } = servoArm({ long: 100 });
  const all = open(b);
  run(all, 0.5);
  const { sim, forces } = all;
  const moving = sim.assembled.pieces.filter((p) => p.half === 'moves' || p.part.id === arm || p.card?.horn);
  const [joint] = forces.links.filter((l) => l.kind === 'joint');
  const w = seenFrom(joint.joint.at, joint.onB);
  near(w[2], massOf(sim, moving) * G, 1e-3, 'weight on the shaft');
  // The arm sticks out along x, so it bends the shaft around y
  const bend = moving.reduce((s, p) => { const { mass, centre } = sim.built.mass.get(p); return s + (mass / 1000) * G * (centre[0] - joint.joint.at[0]); }, 0);
  near(Math.abs(w[4]), Math.abs(bend), 1e-3, 'bending at the shaft');
  const feet = forces.links.filter((l) => l.kind === 'table');
  assert.equal(feet.length, 2);
  near(feet.reduce((s, l) => s + l.onA[2], 0), sim.weight, 1e-3, 'both feet together');
  assert.ok(feet.every((l) => l.onA[2] > 0.3 * sim.weight), 'both feet help');
});

/** An upright plate with a steel shaft in a tight hole, and a block on the other end. */
function hangingShaft(d = 5, far = 80) {
  const b = new Builder();
  b.plate(60, 60, 10, { frame: FRONT, at: [0, 0, 30], holes: [[0, 0, d]] });
  // The plate goes from y = 0 to −10. The shaft sticks out to −y
  b.real(`shaft-${d}x${far + 20}`, { ...HERE, at: [0, 0, 30], x: [1, 0, 0], y: [0, 0, 1], z: [0, -1, 0] });
  const block = b.plate(30, 30, 10, { frame: FRONT, at: [0, -10 - far, 30], holes: [[0, 0, d]] });
  return { b, block };
}

test('a steel shaft bends like the formula for a beam', () => {
  const { b, block } = hangingShaft();
  const all = open(b, { stand: 'table', materials: { [block]: 'aluminium' } });
  run(all, 0.1);
  const { sim, strength } = all;
  const blockMass = massOf(sim, sim.assembled.pieces.filter((p) => p.part.id === block));
  const lever = 80 + 5; // from the plate to the middle of the block
  const bend = blockMass * G * lever;
  const check = strength.checks.find((c) => c.what === 'Bending');
  // The highest place lies a bit inside the hole, and the shaft has a weight of its own
  near(check.now * 300, (32 * bend) / (Math.PI * 5 ** 3), 0.2, 'stress in the shaft');
  near(shaftStress(5, 1000, 0), 81.5, 0.001, 'bending');
  near(shaftStress(5, 0, 1000), 70.6, 0.001, 'turning');
});

test('teeth push with torque / radius, and the wheels push each other apart', () => {
  const { b, large } = gearPair();
  const all = open(b);
  const { sim, forces, strength } = all;
  // Turn the large wheel against the holding motor: a weight of 1 N at 30 mm
  const body = sim.bodies.get(sim.assembled.pieces.find((p) => p.part.id === large));
  const load = 0.03;
  sim.advance(1, () => { sim.data.xfrc_applied[6 * body + 5] = load; });
  forces.read();
  const [tooth] = forces.teeth;
  near(tooth.force, (load * 1000) / 20, 0.05, 'force on a tooth');
  const f = tooth.now.f;
  const pushed = Math.hypot(...f);
  near(pushed, tooth.force / Math.cos((20 * Math.PI) / 180), 0.001, 'with the part that pushes them apart');
  // The shaft of the large wheel has to take that force
  const shaft = forces.links.find((l) => l.kind === 'joint' && l.b.card?.shaft);
  near(Math.hypot(shaft.onB[0], shaft.onB[1]), pushed, 0.05, 'on the shaft');
  strength.sample(1);
  const check = strength.checks.find((c) => c.what === 'Its teeth');
  near(check.now, tooth.force / (35 * 6 * 1 * toothShape(20)), 0.001, 'Lewis');
  near(toothShape(17), 0.303, 0.02, 'shape of 17 teeth, from the book');
});

test('two screws share what hangs on them', () => {
  const b = new Builder();
  const top = b.plate(80, 30, 6, { at: [0, 0, 50], holes: [[-20, 0, 3.4], [20, 0, 3.4]] });
  for (const x of [-50, 50]) b.plate(30, 30, 50, { at: [x, 0, 0] });
  const low = b.plate(60, 30, 30, { at: [0, 0, 20], holes: [[-20, 0, 2.6], [20, 0, 2.6]] });
  for (const x of [-20, 20]) b.on('screw-m3x16', { point: [x, 0, 56], normal: [0, 0, 1] }, 'In a hole');
  const all = open(b, { stand: 'table', materials: { [low]: 'aluminium' } });
  run(all, 0.2);
  const { strength, sim, forces } = all;
  const screws = strength.checks.filter((c) => c.what === 'Pulling and sliding');
  assert.equal(screws.length, 2);
  assert.ok(!strength.unscrewed.some((u) => [u.a.id, u.b.id].includes(top) && [u.a.id, u.b.id].includes(low)), 'this pair has screws');
  const link = forces.links.find((l) => l.kind === 'fixed' && [l.a.part.id, l.b.part.id].includes(low) && [l.a.part.id, l.b.part.id].includes(top));
  const hangs = massOf(sim, sim.assembled.pieces.filter((p) => p.part.id === low)) * G;
  near(Math.abs(link.onA[2]), hangs, 0.03, 'the block hangs on the plate');
  // The thread in the block gives way at last: 13 N on two screws is nothing
  assert.ok(screws[0].now > 0 && screws[0].now < 0.02, `${screws[0].now}`);
  assert.ok(Math.abs(screws[0].now - screws[1].now) < 1e-6 + 0.05 * screws[0].now, 'both the same');
});

test('a stuck servo gets hot, a resting one stays cool', () => {
  const all = open(servoArm().b);
  const { strength, sim } = all;
  const heat = strength.checks.find((c) => c.heat);
  sim.drives[0].amps = 0.48;
  for (let t = 0; t < 40; t += 0.1) strength.sample(0.1);
  assert.ok(heat.ends > 75 && heat.ends < 110, `ends at ${heat.ends} °C`);
  assert.ok(heat.degrees > 30 && heat.degrees < 45, `after 40 s ${heat.degrees} °C`);
  sim.drives[0].amps = 0;
  for (let t = 0; t < 60; t += 0.1) strength.sample(0.1);
  assert.ok(heat.ends < 25, 'cools down again');
});

test('your finger pulls: the shaft of the servo feels it', () => {
  const { b, arm } = servoArm({ long: 100 });
  const all = open(b);
  const { sim, strength } = all;
  const shaft = strength.checks.find((c) => c.what === 'Its shaft');
  run(all, 0.3);
  const before = shaft.now;
  const piece = sim.assembled.pieces.find((p) => p.part.id === arm);
  const body = sim.bodies.get(piece);
  const force = 5;
  const at = sim.assembled.joints[0].at[0];
  const { centre } = sim.built.mass.get(piece);
  sim.data.xfrc_applied[6 * body + 2] = -force;
  run(all, 0.3);
  const extra = (shaft.now - before) * 40;
  const bend = force * Math.abs(centre[0] - at);
  near(extra, shaftStress(4.6, bend, 0), 0.05, 'bending by the finger');
});

test('two bearings hold a shaft: the near one pushes up, the far one down', () => {
  const b = new Builder();
  b.plate(80, 60, 4);
  for (const y of [-20, 28]) b.plate(60, 40, 8, { frame: FRONT, at: [0, y, 24], holes: [[0, 6, 22]] });
  for (const y of [-28, 20]) b.on('bearing-608', { point: [0, y, 30], normal: [0, -1, 0] }, 0, { distance: -7 });
  const shaft = b.on('shaft-8x80', { point: [0, -45, 30], normal: [0, -1, 0] }, 'In a hole', { distance: -80 });
  const all = open(b, { stand: 'table' });
  const { sim, strength } = all;
  // 100 N down at the end that sticks out: at its middle, with the turning force that moves it there
  const body = sim.bodies.get(sim.assembled.pieces.find((p) => p.part.id === shaft));
  sim.advance(0.5, () => { sim.data.xfrc_applied.set([0, 0, -100, 4, 0, 0], 6 * body); });
  all.forces.read();
  strength.sample(1);
  const balls = strength.checks.filter((c) => c.what === 'Its balls').map((c) => c.now * 1370);
  assert.equal(balls.length, 2);
  // Like a seesaw. The bearings are 48 mm apart (middles at −24.5 and 23.5), the push is at −45, the weight at −5
  const weight = massOf(sim, sim.assembled.pieces.filter((p) => p.part.id === shaft)) * G;
  near(balls[0], (100 * 68.5 + weight * 28.5) / 48, 0.02, 'the near one, N');
  near(balls[1], (100 * 20.5 - weight * 19.5) / 48, 0.04, 'the far one, N');
});
