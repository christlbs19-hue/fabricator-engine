// Checks the stress in the walking robot's legs. Start with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { HEXAPOD } from '../src/parts/hexapod.js';
import { MATERIALS } from '../src/parts/materials.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { HexapodSim } from '../src/physics/hexapodSim.js';
import { LegStress } from '../src/stress/legStress.js';

const mujoco = await loadMujoco();
const near = (a, b, part, what) => assert.ok(Math.abs(a / b - 1) < part, `${what}: ${a} instead of ${b}`);

function make({ outer = 0.006, wall = 0.002, density = 1240 } = {}) {
  const sim = new HexapodSim(mujoco, HEXAPOD);
  const stress = new LegStress(sim);
  sim.setLegTubes({ radius: outer, massPerMetre: stress.setTube({ outer, wall, density }) });
  sim.advance(1.5);
  stress.forgetWorst();
  return { sim, stress };
}

test('standing: the moment in each joint is what its motor holds', () => {
  const { sim, stress } = make();
  stress.readLoads();
  stress.links.forEach(({ load, name }, i) => {
    const leg = i % 6;
    const isShin = i >= 6;
    // lift turns around -y and knee around +y; see hexapodModel.js
    const torque = sim.data.actuator_force[3 * leg + (isShin ? 2 : 1)] * (isShin ? 1 : -1);
    near(load[4], torque, 0.01, name);
  });
});

test('standing: the force left at the end of each shin is what the foot sensor feels', () => {
  const { sim, stress } = make();
  stress.readLoads();
  stress.links.slice(6).forEach((shin, leg) => {
    const [fx, fy, fz, mx, my] = stress.loadAt(shin, shin.length);
    const b = 9 * shin.body;
    const up = sim.data.xmat[b + 6] * fx + sim.data.xmat[b + 7] * fy + sim.data.xmat[b + 8] * fz;
    const push = sim.data.sensordata[7 * leg];
    near(-up, push - HEXAPOD.foot.mass * 9.81, 0.02, shin.name);
    // Only the foot's friction, one foot radius lower, can still turn it here.
    assert.ok(Math.hypot(mx, my) < 0.8 * push * HEXAPOD.foot.radius, `moment ${mx}, ${my}`);
  });
});

test('a plain push on a tube gives the textbook bending, pulling and twisting stress', () => {
  const { stress } = make();
  const [outer, inner] = [0.006, 0.004];
  const area = Math.PI * (outer ** 2 - inner ** 2);
  const I = (Math.PI / 4) * (outer ** 4 - inner ** 4);
  const peak = (load, at = 0) => stress.sectionPeak({ load }, at);
  near(peak([0, 0, 100, 0, 0, 0, 0, 0, 0]), 100 / area, 1e-9, 'pull');
  near(peak([0, 0, 0, 0, 2, 0, 0, 0, 0]), (2 * outer) / I, 1e-9, 'bend');
  near(peak([0, 0, 0, 0, 0, 2, 0, 0, 0]), (Math.sqrt(3) * 2 * outer) / (2 * I), 1e-9, 'twist');
  // A force across the end of a 0.1 m tube is balanced at the joint: no moment left at the end.
  assert.ok(peak([10, 0, 0, 0, -1, 0, 0, 0, 0], 0.1) < 0.4 * peak([10, 0, 0, 0, -1, 0, 0, 0, 0], 0));
});

test('walking loads the legs more than standing, and a heavier robot more again', () => {
  const run = (mass, walk) => {
    const { sim, stress } = make();
    sim.setBodyMass(mass);
    sim.advance(0.5);
    stress.forgetWorst();
    sim.walk(walk, 0);
    sim.advance(3);
    return stress.worst.stress;
  };
  const standing = run(1, 0);
  const walking = run(1, 1);
  const heavy = run(3, 1);
  assert.ok(walking > 1.3 * standing, `${walking} against ${standing}`);
  assert.ok(heavy > 1.3 * walking, `${heavy} against ${walking}`);
});

test('thin tubes are overloaded, thick ones are not', () => {
  const worst = (outer, wall) => {
    const { sim, stress } = make({ outer, wall });
    sim.setBodyMass(3);
    sim.walk(1, 0);
    sim.advance(3);
    return stress.worst.stress;
  };
  assert.ok(worst(0.003, 0.0005) > MATERIALS.pla.limit);
  assert.ok(worst(0.010, 0.002) < MATERIALS.pla.limit / 2);
});

test('changing tubes during a walk gives the same robot as building it that way', () => {
  const tube = { radius: 0.004, massPerMetre: 0.3 };
  const changed = new HexapodSim(mujoco, HEXAPOD);
  changed.setLegTubes(tube);
  changed.reset();
  const other = (part) => ({ ...part, radius: tube.radius, mass: tube.massPerMetre * part.length });
  const built = new HexapodSim(mujoco, { ...HEXAPOD, thigh: other(HEXAPOD.thigh), shin: other(HEXAPOD.shin) });
  for (const sim of [changed, built]) { sim.walk(1, 0.5); sim.advance(2); }
  const [a, b] = [changed.readState(), built.readState()];
  for (const k of ['x', 'y', 'z']) assert.ok(Math.abs(a[k] - b[k]) < 1e-6, `${k}: ${a[k]} against ${b[k]}`);

  const walking = new HexapodSim(mujoco, HEXAPOD);
  walking.walk(1, 0);
  walking.advance(1);
  const before = walking.readState();
  walking.setLegTubes(tube);
  assert.equal(walking.readState().x, before.x, 'the robot must not jump');
  walking.advance(1);
  assert.ok(walking.readState().tiltDeg < 5);
});
