// Gearboxes and threaded rods: compared with the formulas of a book on machine parts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { partOf } from '../src/library/catalogue.js';
import { gearDistance, gearOutline, ringOutline, toothTurn } from '../src/library/gears.js';
import { distanceTo } from '../src/library/solids.js';
import { goodOf, staysPut, threadOf, turnFor } from '../src/library/threads.js';
import { HERE, spotIn, spotOf, spun, wayOf } from '../src/library/place.js';
import { placeTool } from '../src/model/realTools.js';
import { add } from '../src/model/vec.js';
import { Forces } from '../src/machine/forces.js';
import { MachineSim } from '../src/machine/machineSim.js';
import { Strength } from '../src/machine/strength.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { gearPair, lift, planetary } from './machineHelp.js';

const mujoco = await loadMujoco();
const near = (value, wanted, share, what) => assert.ok(Math.abs(value - wanted) <= share * Math.abs(wanted) + 1e-12, `${what}: ${value} instead of ${wanted}`);
const make = (b, settings) => new MachineSim(mujoco, b.record(), settings);
const jointOf = (sim, partId) => sim.joints.find((j) => j.joint.b.part.id === partId || j.joint.a.part.id === partId);

/** The deepest that one outline sits in another, for gears at their places. Less than 0: inside each other. */
function closest(outline, turn, centre, solid) {
  const a = (turn * Math.PI) / 180;
  return Math.min(...outline.map(([x, y]) => distanceTo(solid, [centre[0] + x * Math.cos(a) - y * Math.sin(a), centre[1] + x * Math.sin(a) + y * Math.cos(a), 0.5])));
}

test('teeth: a gear runs in a ring gear, and next to another gear, without touching too much', () => {
  const [sun, planet, ring] = [12, 18, 48];
  const inRing = { kind: 'ring', outline: ringOutline(ring, 1), d: 66, from: 0, length: 1 };
  for (const way of [0, 37, 120, 251]) {
    const far = gearDistance(sun, planet, 1);
    const centre = [far * Math.cos((way * Math.PI) / 180), far * Math.sin((way * Math.PI) / 180)];
    const turn = toothTurn({ teethA: ring, turnA: 0, teethB: planet, way, inside: true });
    for (const more of [0, 1, 2.3, 4]) {
      // The ring turns a bit and takes the planet along: seen from the ring
      const a = (-more * Math.PI) / 180;
      const at = [centre[0] * Math.cos(a) - centre[1] * Math.sin(a), centre[0] * Math.sin(a) + centre[1] * Math.cos(a)];
      const space = closest(gearOutline(planet, 1), turn + (more * ring) / planet - more, at, inRing);
      assert.ok(space > -0.04 && space < 0.1, `in the ring at ${way + more}: ${space}`);
    }
    // A gear next to it that is turned already
    const turnB = toothTurn({ teethA: sun, turnA: 11, teethB: planet, way });
    const back = (-11 * Math.PI) / 180;
    const other = { kind: 'prism', outline: gearOutline(sun, 1), from: 0, length: 1, bore: 0 };
    const seen = [centre[0] * Math.cos(back) - centre[1] * Math.sin(back), centre[0] * Math.sin(back) + centre[1] * Math.cos(back)];
    const space = closest(gearOutline(planet, 1), turnB - 11, seen, other);
    assert.ok(space > -0.04 && space < 0.12, `next to it at ${way}: ${space}`);
  }
  assert.equal(partOf('ring-16x1x5x60'), null, 'too few teeth');
  assert.equal(partOf('ring-60x1x5x62'), null, 'no wall left');
  assert.equal(partOf('ring-60x1x8x78').holes.length, 4);
});

test('teeth: tap a gear, and a new one meshes with it, whatever its size was', () => {
  const free = { point: [0, 0, 0], normal: [0, 0, 1] };
  const place = spun({ ...HERE, at: [10, 5, 20] }, [0, 0, 1], 17, [10, 5, 20]);
  const cases = [['gear-24x1.5x6x5', 'gear'], ['ring-60x1.5x8x110', 'gear'], ['gear-20x1.5x6x5', 'ring'], ['rack-15x1.5x6', 'gear'], ['gear-24x1.5x6x5', 'rack']];
  for (const [there, kind] of cases) {
    for (const way of [10, 100, 215]) {
      const tool = placeTool({ id: kind, free });
      const a = (way * Math.PI) / 180;
      const point = add(place.at, wayOf(place, partOf(there).rack ? [way / 10, 0, 0] : [16 * Math.cos(a), 16 * Math.sin(a), 0]));
      assert.ok(tool.useSpot({ hit: { point, normal: [0, 0, 1] }, face: null, picture: { real: there, place, faces: [] }, part: 1, eye: [0, 0, 99] }, 1));
      const { real, place: made } = tool.step();
      const [card, other] = [partOf(real), partOf(there)];
      const what = `${real} on ${there} at ${way}`;
      const pair = [other, card].sort((x, y) => Number(Boolean(y.gear)) - Number(Boolean(x.gear)));
      const at = new Map([[other, place], [card, made]]);
      const solid = pair[1].solid[0];
      const space = Math.min(...pair[0].solid[0].outline.map(([x, y]) => { const p = spotIn(at.get(pair[1]), spotOf(at.get(pair[0]), [x, y, 3])); return distanceTo(solid, p); }));
      assert.ok(space > -0.05 && space < 0.2, `${what}: ${space}`);
    }
  }
});

test('a nut goes on its rod with a tap, and takes over its thread', () => {
  const place = { ...HERE, at: [30, 0, 5] };
  const tool = placeTool({ id: 'leadnut', free: { point: [0, 0, 0], normal: [0, 0, 1] } });
  const face = { kind: 'round', hole: false, base: [30, 0, 5], axis: [0, 0, 1], diameter: 10, height: 100 };
  assert.ok(tool.useSpot({ hit: { point: [35, 0, 65], normal: [1, 0, 0] }, face, picture: { real: 'leadscrew-10x2x100', place, faces: [face] }, part: 1, eye: [99, 0, 50] }, 1));
  const step = tool.step();
  assert.equal(step.real, 'leadnut-10x2');
  assert.deepEqual(step.place.at.map((v) => Math.round(v * 1e6) / 1e6), [30, 0, 65]);
  assert.equal(step.place.z[2], 1);
});

test('planets: one turn of the carrier takes 1 + ring / sun turns of the motor', () => {
  const g = planetary();
  const sim = make(g.b);
  assert.deepEqual(sim.built.notes, []);
  assert.equal(sim.built.couplings.length, 6, 'three planets, each on two sides');
  const [motor] = sim.drives;
  motor.command = 2 * Math.PI;
  sim.advance(1.5);
  const { qpos } = sim.data;
  const carrier = jointOf(sim, g.bearing);
  const ratio = 1 + g.teeth.ring / g.teeth.sun;
  near(qpos[motor.at] / Math.abs(qpos[carrier.at]), ratio, 0.002, 'ratio');
  const ways = [motor, carrier].map((j) => Math.sign(qpos[j.at] * j.axis[2]));
  assert.equal(ways[0], ways[1], 'both turn the same way round');
  assert.deepEqual(sim.bumps(), [], 'nothing pushes against each other');
  sim.delete();
});

test('planets: the load is shared by three, on both sides of each', () => {
  const g = planetary();
  const sim = make(g.b, { stand: 'table' });
  const forces = new Forces(sim);
  const strength = new Strength(sim, forces);
  const [motor] = sim.drives;
  motor.command = 0;
  const carrier = jointOf(sim, g.bearing);
  const torque = 1; // N·m on the shaft that comes out
  sim.advance(0.6, () => { sim.data.qfrc_applied[carrier.dof] = torque * Math.min(1, sim.time / 0.3); });
  forces.read();
  const far = gearDistance(g.teeth.sun, g.teeth.planet, 1);
  const wanted = (torque * 1000) / (2 * 3 * far);
  // Standing still, teeth may rub either way, so the two sides differ by up to a few percent
  for (const t of forces.teeth) near(t.force, wanted, 0.08, `${t.a.name} in ${t.b.name}`);
  near(Math.abs(motor.torque), torque / 5, 0.12, 'what the motor has to hold');
  // The pin of a planet carries twice that, straight around
  const pin = forces.links.find((l) => l.kind === 'joint' && [l.a.part.id, l.b.part.id].includes(g.pins[0]));
  near(Math.hypot(pin.onB[0], pin.onB[1]), 2 * wanted, 0.08, 'on the pin');
  strength.sample(1);
  assert.equal(strength.checks.filter((c) => c.what === 'Its teeth').length, 12);
  sim.delete();
});

test('gears lose a bit, as in the book', () => {
  // 20 and 40 teeth that turn slowly: how much of the work arrives?
  const { b } = gearPair();
  const sim = make(b);
  const [motor] = sim.drives;
  const other = sim.joints.find((j) => !j.motor);
  motor.command = 3;
  let [got, gave] = [0, 0];
  const load = 0.2;
  const way = Math.sign(sim.built.couplings[0].terms[0].times * sim.built.couplings[0].terms[1].times);
  sim.advance(2, (dt) => {
    sim.data.qfrc_applied[other.dof] = way * load * Math.min(1, sim.time / 0.3);
    if (sim.time < 1) return;
    gave += motor.torque * sim.data.qvel[motor.dof] * dt;
    got -= sim.data.qfrc_applied[other.dof] * sim.data.qvel[other.dof] * dt;
  });
  // The motor's own friction isn't lost in the teeth
  gave -= 0.04 * motor.motor.holding * 3 * 1;
  const share = Math.abs(got / gave);
  // Loss = grip × π × (1/z₁ + 1/z₂) × about 0.55, grip 0.15
  near(1 - share, 0.15 * Math.PI * (1 / 20 + 1 / 40) * 0.55, 0.25, 'the lost share');
  sim.delete();
});

test('threads: sizes and formulas', () => {
  near(threadOf({ d: 8, lead: 8 }).starts, 4, 0, 'four threads side by side');
  near(threadOf({ d: 8, lead: 2 }).mean, 7, 0, 'middle of the thread');
  // Tr 8×2, grip 0.15 / cos 15°: from the usual formula, F·d₂/2·tan(φ + ρ)
  const [phi, rho] = [Math.atan(2 / (Math.PI * 7)), Math.atan(0.15 / Math.cos(Math.PI / 12))];
  near(turnFor({ d: 8, lead: 2 }).push, 3.5 * Math.tan(phi + rho), 1e-9, 'pushing');
  near(turnFor({ d: 8, lead: 2 }).back, 3.5 * Math.tan(rho - phi), 1e-9, 'coming back');
  assert.ok(staysPut({ d: 8, lead: 2 }) && !staysPut({ d: 8, lead: 8 }));
  assert.ok(goodOf({ d: 8, lead: 2 }) < 0.4 && goodOf({ d: 8, lead: 8 }) > 0.6);
  assert.equal(partOf('leadscrew-8x8x0.5'), null);
});

test('a lift with a threaded rod: how far, how strong, and what stays up', () => {
  for (const lead of [8, 2]) {
    const g = lift({ lead });
    const sim = make(g.b, { stand: 'table' });
    assert.deepEqual(sim.built.notes, []);
    assert.equal(sim.joints.length, 2, 'the motor and the slide');
    const [motor] = sim.drives;
    const slide = sim.joints.find((j) => j.kind === 'slides');
    const up = Math.sign(slide.axis[2]);
    const body = sim.bodies.get(sim.assembled.pieces.find((p) => p.part.id === g.platform));
    const moving = sim.assembled.pieces.filter((p) => [g.platform, g.nut, ...g.slides].includes(p.part.id));
    const weight = 9.81 * moving.reduce((s, p) => s + sim.built.mass.get(p).mass / 1000, 0);
    const extra = 40;
    const speed = 3; // rad/s
    motor.command = -speed * Math.sign(motor.axis[2]); // turned back, the nut goes up
    let [sum, count] = [0, 0];
    sim.advance(2, () => {
      sim.data.xfrc_applied[6 * body + 2] = -extra * Math.min(1, sim.time / 0.3);
      if (sim.time > 1) { sum += Math.abs(motor.torque); count += 1; }
    });
    const turns = Math.abs(motor.angle) / (2 * Math.PI);
    near(up * sim.data.qpos[slide.at] * 1000, turns * lead, 0.01, `height after ${turns} turns`);
    const rubs = 0.04 * motor.motor.holding; // inside the motor
    const guide = 0.05; // N, the slides
    near(sum / count - rubs, ((weight + extra + guide) * turnFor({ d: 8, lead }).push) / 1000, 0.04, `torque to lift, lead ${lead}`);
    const forces = new Forces(sim);
    forces.read();
    near(forces.teeth[0].force, weight + extra, 0.03, 'what the nut carries');
    // Let go of the motor: a steep thread comes down, a flat one stays
    motor.on = false;
    const from = sim.data.qpos[slide.at];
    sim.data.xfrc_applied[6 * body + 2] = -100;
    sim.advance(1);
    const sunk = up * (from - sim.data.qpos[slide.at]) * 1000;
    if (lead === 8) assert.ok(sunk > 5, `sinks ${sunk} mm`); else assert.ok(Math.abs(sunk) < 0.05, `stays, but moved ${sunk} mm`);
    sim.delete();
  }
});

test('a nut without a guide only turns along with its rod; a rod without a motor holds it', () => {
  const g = lift({ guides: [] });
  const sim = make(g.b, { stand: 'table' });
  const nut = sim.assembled.joints.find((j) => j.thread);
  assert.ok(nut, 'the thread is its only joint');
  assert.ok(sim.assembled.pieces.length > 5);
  sim.drives[0].command = 6;
  sim.advance(1);
  assert.ok(!sim.lost);
  sim.delete();
});
