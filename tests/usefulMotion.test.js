// From shaking to useful motion: springs, one-way bearings, ratchets, and a crank.
import assert from 'node:assert/strict';
import test from 'node:test';
import { MachineSim } from '../src/machine/machineSim.js';
import { partOf } from '../src/library/catalogue.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { Builder } from './machineHelp.js';

const mj = await loadMujoco();
const up = (z, x = 0) => ({ at: [x, 0, z], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] });
const down = (z, x = 0) => ({ at: [x, 0, z], x: [1, 0, 0], y: [0, -1, 0], z: [0, 0, -1] });
const make = (b, settings = {}) => new MachineSim(mj, b.record(), { stand: 'table', ...settings });
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by * Math.abs(b), `${what}: ${a}, expected ${b}`);

/** A magnet between two springs in a tube, without coils. */
function bouncer({ strength = 0.03, pressed = 0 } = {}) {
  const b = new Builder();
  b.plate(20, 20, 3);
  b.round(8, 12, [0, 0, 3], undefined, [[0, 0, 4.4]]);
  b.real(`spring-3.8x4x${strength}${pressed ? `x${pressed}` : ''}`, up(3));
  b.real('magnet-4x4x0x42x0', up(7));
  b.real(`spring-3.8x4x${strength}${pressed ? `x${pressed}` : ''}`, up(11));
  b.plate(10, 10, 2, { at: [0, 0, 15] });
  return b;
}

test('springs: the piece between them slides, and swings as fast as the formula says', () => {
  for (const pressed of [0, 1]) {
    const sim = make(bouncer({ pressed }));
    assert.equal(sim.springs.length, 2);
    assert.equal(sim.joints.length, 1);
    const [slider] = sim.magnets.sliders;
    const mass = sim.model.body_mass.reduce((m, _, i) => m, 0) || [...sim.bodies].filter(([p]) => p.half === 'moves' || p.card?.magnet).reduce((m, [, body]) => m + sim.model.body_mass[body], 0);
    sim.data.qpos[slider.at] = 0.001;
    sim.data.qvel[slider.dof] = 0;
    const [passed, places] = [[], []];
    let last = null;
    const rest = -(mass * 9.81) / 60 * Math.sign(slider.axis[2]);
    sim.advance(0.25, () => {
      const x = sim.data.qpos[slider.at] - rest;
      if (last !== null && last < 0 && x >= 0) passed.push(sim.time);
      places.push(x); last = x;
    });
    near((passed.length - 1) / (passed.at(-1) - passed[0]), Math.sqrt(60 / mass) / 2 / Math.PI, 0.03, 'times per second');
    assert.ok(Math.max(...places.slice(-200)) < Math.max(...places.slice(0, 200)), 'it slowly loses its swing');
    sim.delete();
  }
});

test('springs: longer or shorter does not matter for one that is held by nothing, and wire is honest', () => {
  assert.match(partOf('spring-4x2x0.02').about, /wire of 0.15 mm/);
  assert.match(partOf('spring-4x2x20').about, /Hard to make/);
  assert.equal(partOf('spring-10x25x1').mass > 0, true);
});

/** A one-way part in a block, with a shaft that carries a disc. */
function turner(id) {
  const card = partOf(id);
  const { d, length: wide } = card.bores[0];
  const outside = card.solid[0].d;
  const b = new Builder();
  b.plate(40, 40, wide, { holes: [[0, 0, outside]] });
  b.real(id, up(0));
  b.real(`shaft-${d}x${wide + 12}`, up(0));
  b.round(20, 3, [0, 0, wide + 4], undefined, [[0, 0, d]]);
  return b;
}

for (const [id, step] of [['oneway-3', 0], ['ratchet-12x2x24x3', 15]]) test(`${id}: turns one way, holds the other way`, () => {
  const sim = make(turner(id));
  assert.equal(sim.oneways.length, 1);
  const [j] = sim.joints;
  const push = (torque, seconds) => { const start = sim.time; while (sim.time < start + seconds) { sim.data.qfrc_applied[j.dof] = torque; sim.advance(0.001); } sim.data.qfrc_applied[j.dof] = 0; return (sim.data.qpos[j.at] * 180) / Math.PI * Math.sign(j.axis[2]); };
  const drag = partOf(id).moves.drag;
  assert.ok(Math.abs(push(-0.02, 0.3)) < 1, 'to the right: it holds');
  const there = push(2 * drag + 2e-5, 0.12);
  assert.ok(there > 20, `to the left: it turns, ${there}`);
  push(0, 0.5);
  const free = push(0, 0.2);
  const highest = (sim.oneways[0].far * 180) / Math.PI;
  const back = push(-0.02, 0.5);
  if (!step) assert.ok(free - back < 1, `falls back ${free - back}°`);
  assert.ok(back > highest - 1, `the last tooth it passed holds it: ${back}, ${highest}`);
  sim.delete();
});

test('a lever that swings turns a shaft step by step: one bearing drives, one holds', () => {
  const b = new Builder();
  const block = b.plate(40, 40, 12, { holes: [[0, 0, 8]] }); // the frame, with its bearings
  b.drill(block, [[0, 0, 13]], { origin: [0, 0, 12], x: [1, 0, 0], y: [0, 1, 0], normal: [0, 0, 1] }, 5);
  b.real('bearing-624', up(7));
  b.real('oneway-4', up(0.5));
  b.real('shaft-4x26', up(0.5));
  b.plate(40, 14, 6, { at: [0, 0, 14], holes: [[0, 0, 8]] }); // the lever
  b.real('oneway-4', up(14));
  const sim = make(b);
  assert.equal(sim.oneways.length, 2);
  const lever = sim.joints.find((j) => j.joint.oneway && [j.joint.a, j.joint.b].some((p) => p.card && p.place.at[2] > 13));
  const frame = sim.joints.find((j) => j !== lever);
  assert.ok(frame.joint.oneway, 'the ball bearing next to it takes nothing away from it');
  const shaft = () => sim.data.qpos[frame.at] * (180 / Math.PI) * Math.sign(frame.axis[2]) * (frame.piece === frame.joint.b || !frame.joint.back ? 1 : -1);
  const turned = [];
  for (let k = 0; k < 8; k++) {
    const until = sim.time + 0.1;
    while (sim.time < until) { sim.data.qfrc_applied[lever.dof] = (k % 2 ? -1 : 1) * 0.004; sim.advance(0.001); }
    turned.push(shaft());
  }
  assert.ok(Math.abs(turned.at(-1)) > 30, `the shaft goes on: ${turned.map((v) => v.toFixed(0))}`);
  const steps = turned.slice(1).map((v, i) => v - turned[i]);
  assert.ok(steps.every((s) => s * Math.sign(turned.at(-1)) > -2), `and never back: ${steps.map((v) => v.toFixed(1))}`);
  sim.delete();
});
