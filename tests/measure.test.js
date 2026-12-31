// Trying a magnet drive out on the side: the numbers of the table, and the search for the best rhythm.
import assert from 'node:assert/strict';
import test from 'node:test';
import { MachineSim } from '../src/machine/machineSim.js';
import { GOALS, measuring, searching, swapped } from '../src/machine/measure.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { abc } from './machineHelp.js';

const mj = await loadMujoco();
const all = (job) => { let step = job.next(); while (!step.done) { assert.ok(step.value >= 0 && step.value <= 1, `${step.value}`); step = job.next(); } return step.value; };
const drive = (options, rhythm = {}) => {
  const sim = new MachineSim(mj, abc(options).b.record(), { stand: 'table' });
  Object.assign(sim.settings.rhythm, rhythm);
  return sim;
};
const measure = (sim, rhythm = sim.settings.rhythm) => all(measuring(mj, sim.record, sim.settings, rhythm));

test('the numbers are those of the machine you see', () => {
  const sim = drive({}, { volts: 1, speed: 25 });
  const { result } = measure(sim);
  assert.equal(sim.time, 0, 'your own machine stood still meanwhile');
  sim.advance(0.6);
  let [low, high, fast, heat] = [Infinity, -Infinity, 0, 0];
  const [s] = sim.magnets.sliders;
  sim.advance(0.12, (dt) => {
    low = Math.min(low, sim.data.qpos[s.at]); high = Math.max(high, sim.data.qpos[s.at]);
    fast = Math.max(fast, Math.abs(sim.data.qvel[s.dof]));
    heat += sim.magnets.coils.reduce((sum, c) => sum + c.coil.heat, 0) * dt;
  });
  assert.ok(Math.abs(result.far - (high - low)) < 5e-5, `${result.far} ${high - low}`);
  assert.ok(Math.abs(result.fast / fast - 1) < 0.05);
  assert.ok(Math.abs(result.watts / (heat / 0.12) - 1) < 0.02, `${result.watts} ${heat / 0.12}`);
  assert.ok(Math.max(...result.curve) - Math.min(...result.curve) > 0.95 * result.far);
});

test('iron and magnet can be swapped, and each gets the rhythm that suits it', () => {
  const sim = drive();
  const twin = swapped(sim);
  const { kind, rhythm } = all(measuring(mj, twin, sim.settings, sim.settings.rhythm, true));
  assert.deepEqual([kind, rhythm.how], ['iron', 'turns']);
  assert.equal(sim.settings.rhythm.how, 'both');
  assert.deepEqual(twin.parts.map((p) => p.id), sim.record.parts.map((p) => p.id));
});

test('best rhythm: nothing else that was tried is better, and yours is not changed', () => {
  const sim = drive({}, { volts: 0.8, speed: 200 });
  const before = JSON.stringify(sim.settings);
  const best = all(searching(mj, sim.record, sim.settings, 'far'));
  assert.equal(JSON.stringify(sim.settings), before);
  const cool = best.tried.filter((t) => t.result.hot <= 1.02);
  const most = Math.max(...(cool.length ? cool : best.tried).map((t) => GOALS.far.score(t.result)));
  assert.ok(best.result.far >= 0.96 * most);
  assert.ok(best.result.far > 1.5 * measure(sim).result.far);
  const again = measure(sim, best.rhythm).result; // the same when it is measured alone
  assert.ok(Math.abs(again.far / best.result.far - 1) < 0.1, `${again.far} ${best.result.far}`);
});
