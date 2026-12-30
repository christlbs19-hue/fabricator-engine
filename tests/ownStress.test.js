// Is the live stress in own parts of a machine the one from the textbook?
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Forces } from '../src/machine/forces.js';
import { MachineSim } from '../src/machine/machineSim.js';
import { OwnStress } from '../src/machine/ownStress.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { LoadedPart } from '../src/stress/loadedPart.js';
import { loadsWork } from '../src/stress/loadsWork.js';
import { Builder, servoArm } from './machineHelp.js';

const mujoco = await loadMujoco();
const near = (value, wanted, share, what) => assert.ok(Math.abs(value - wanted) <= share * Math.abs(wanted), `${what}: ${value} instead of ${wanted}`);

/** The vertex closest to a point. */
function vertexAt({ vertices }, p) {
  let [best, far] = [0, Infinity];
  for (let n = 0; n < vertices.length / 3; n++) { const d = Math.hypot(...p.map((v, i) => vertices[3 * n + i] - v)); if (d < far) [best, far] = [n, d]; }
  return { n: best, at: [0, 1, 2].map((i) => vertices[3 * best + i]) };
}

test('a bar that floats, pushed at both ends: bending and twisting like the formulas', async () => {
  const b = new Builder();
  b.plate(80, 12, 4);
  const [part] = b.record().parts;
  const loaded = new LoadedPart(part, 4000);
  await loaded.prepare();
  const patch = (from, to, z) => {
    const points = [];
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) points.push([from + ((to - from) * (i + 0.5)) / 8, -6 + (12 * (j + 0.5)) / 8, z]);
    return { at: [(from + to) / 2, 0, z], points, areas: points.map(() => ((to - from) * 12) / 64) };
  };
  const left = await loaded.loads(patch(-40, -30, 0));
  const right = await loaded.loads(patch(30, 40, 4));
  // 1 N down on the right end, and on the left what a hand would do that holds it: 1 N up, and turning
  const bend = (x) => { const { n, at } = vertexAt(loaded.surface, [x, 0, 4]); return { is: left[2][6 * n] - 70 * left[4][6 * n] - right[2][6 * n], should: (35 - at[0]) / ((12 * 4 ** 2) / 6) }; };
  for (const x of [-20, 0, 20]) { const { is, should } = bend(x); near(is, should, 0.04, `bending at ${x}`); }
  // Pulling along the bar, at both end faces
  const face = (x) => {
    const points = [];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) points.push([x, -5 + 2 * i, 0.5 + j]);
    return { at: [x, 0, 2], points, areas: points.map(() => 2) };
  };
  const [pull] = await loaded.loads(face(40));
  const [back] = await loaded.loads(face(-40));
  const { n } = vertexAt(loaded.surface, [0, 0, 4]);
  near(pull[6 * n] - back[6 * n], 1 / 48, 0.02, 'pulling');
  // Turning around its length: highest in the middle of the wide side, T / (0.267 · 12 · 4²)
  const twist = right[3][6 * n + 3] - left[3][6 * n + 3];
  near(Math.abs(twist), 1 / (0.267 * 12 * 16), 0.08, 'twisting');
  assert.ok(loaded.fixed.every((v) => !v), 'nothing is held');
});

test('the arm of a servo: your finger presses, the stress is that of the beam formula', async () => {
  const { b, arm } = servoArm({ long: 100 });
  const sim = new MachineSim(mujoco, b.record(), {});
  const forces = new Forces(sim);
  let own = null;
  const work = loadsWork((m) => own.take(m));
  own = new OwnStress(work);
  own.show(sim, forces);
  const settled = async () => { while (own.progress.done < own.progress.all) await new Promise((r) => setTimeout(r, 10)); };
  await settled();
  assert.equal(own.parts.length, 4);

  const mine = own.parts.find((p) => p.part.id === arm);
  const body = sim.bodies.get(mine.piece);
  const { centre } = sim.built.mass.get(mine.piece);
  const end = [100, 0, 54.4];
  sim.grab(body, end.map((v, i) => (v - centre[i]) / 1000));
  sim.moveFinger([0.1, 0, 0.0444 + sim.built.lift / 1000 - 0.02]);
  const run = (seconds) => { let n = 0; sim.advance(seconds, (dt) => { if (++n % 4) return; forces.read(); own.sample(4 * dt); }); };
  run(0.5);
  await settled(); // the finger is a new place
  run(0.5);
  const [spot] = forces.spots.get(mine.piece);
  assert.ok(-spot.f[2] > 0.3, `the finger presses with ${-spot.f[2]} N`);

  // Halfway along the arm, on top: finger, and the weight of the rest of the arm
  let values = null;
  for (const _ of own.parts) { const p = own.picture(); if (p.piece === mine.piece) values = p.values; }
  const { n, at } = vertexAt(mine.known.surface, [50, 0, 54.4]);
  const right = 110.1 - at[0];
  const weight = ((sim.built.mass.get(mine.piece).mass / 1000) * 9.81 * right) / 110;
  const bend = -spot.f[2] * (spot.at[0] - at[0]) + (weight * right) / 2;
  near(values[n] * mine.limit, bend / ((12 * 4 ** 2) / 6), 0.06, 'stress in the arm');
  assert.ok(mine.now > 0.9 * Math.max(...values), 'the watched points find the highest stress');

  // Built again with the same parts: nothing has to be worked out twice
  const asked = own.progress.all;
  own.show(sim, new Forces(sim));
  assert.equal(own.progress.done, own.progress.all);
  assert.ok(own.progress.all <= asked);
});
