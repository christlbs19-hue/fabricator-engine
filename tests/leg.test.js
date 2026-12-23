// Runs the REAL physics without graphics. Start with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEG_ROBOT } from '../src/parts/parts.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { LegSim } from '../src/physics/legSim.js';

const mujoco = await loadMujoco();

function makeSim({ torque = 3, mass = 1, friction = 0.8 }) {
  const sim = new LegSim(mujoco, LEG_ROBOT);
  sim.setTorqueLimit(torque);
  sim.setBodyMass(mass);
  sim.setFootFriction(friction);
  return sim;
}

test('1. strong motors + light body: stands and holds its pose', () => {
  const sim = makeSim({ torque: 3, mass: 0.2 });
  sim.advance(2);
  const early = sim.readState();
  sim.advance(3);
  const late = sim.readState();
  for (const joint of ['hip', 'knee']) {
    const error = Math.abs(late[joint].actualDeg - late[joint].targetDeg);
    assert.ok(error < 2, `${joint} is ${error.toFixed(2)}° from its target`);
    assert.ok(!late[joint].atLimit, `${joint} motor should have torque to spare`);
  }
  assert.ok(late.foot.touching);
  assert.ok(late.bodyDrop < 0.005, `body dropped ${late.bodyDrop} m`);
  assert.ok(Math.abs(late.bodyDrop - early.bodyDrop) < 0.001, 'body should not creep down');
});

test('2. weak motors + heavy body: collapses with motors at their limit', () => {
  const sim = makeSim({ torque: 0.1, mass: 3 });
  sim.advance(2);
  const s = sim.readState();
  assert.ok(s.bodyDrop > 0.05, `body only dropped ${s.bodyDrop} m`);
  assert.ok(s.knee.atLimit, 'knee motor should be at its limit');
  assert.ok(Math.abs(s.knee.torque) <= 0.1 + 1e-9, 'torque must never exceed the limit');
});

test('3. Push step: a slippery foot slides more than a grippy one', () => {
  const push = (friction) => {
    const sim = makeSim({ friction });
    sim.advance(0.5);
    const startX = sim.readState().bodyX;
    sim.startPushStep();
    sim.advance(1.5);
    const s = sim.readState();
    return { slip: s.slipDistance, moved: s.bodyX - startX };
  };
  const ice = push(0.05);
  const rubber = push(1.5);
  assert.ok(ice.slip > 3 * rubber.slip, `ice ${ice.slip} m, rubber ${rubber.slip} m`);
  assert.ok(rubber.moved > ice.moved, 'grip should move the body further');
});

test('extra: a collapsed leg stands up again when given enough torque', () => {
  const sim = makeSim({ torque: 0.1, mass: 1 });
  sim.advance(2);
  assert.ok(sim.readState().bodyDrop > 0.05, 'should collapse first');
  sim.setTorqueLimit(3);
  sim.stand();
  sim.advance(2);
  assert.ok(sim.readState().bodyDrop < 0.02, `still ${sim.readState().bodyDrop} m down`);
});

// Regression test: numerical foot vibration once made a "still" leg travel by itself.
test('extra: a leg holding still does not creep along the floor', () => {
  for (const mass of [0.2, 1, 3]) for (const friction of [0.05, 0.2, 0.8, 1.5]) {
    const sim = makeSim({ torque: 0.1, mass, friction });
    sim.advance(1); // sag or collapse first: this shakes the leg up
    sim.setTorqueLimit(3);
    sim.stand();
    sim.advance(8); // long enough to land and glide to a stop, even in Moon gravity
    const before = sim.readState().bodyX;
    sim.advance(3);
    const crept = Math.abs(sim.readState().bodyX - before);
    assert.ok(crept < 0.001, `crept ${(crept * 1000).toFixed(1)} mm at mass ${mass}, friction ${friction}`);
  }
});

test('extra: every corner of the slider ranges stays stable', () => {
  for (const torque of [0.1, 3]) for (const mass of [0.2, 3]) for (const friction of [0.05, 1.5]) {
    const sim = makeSim({ torque, mass, friction });
    let elapsed = 0;
    for (const [hip, knee] of [[90, 0], [-60, 150], [90, 150], [-60, 0]]) {
      sim.setTargets(hip, knee);
      sim.advance(1);
      elapsed += 1;
      const s = sim.readState();
      const where = `torque ${torque}, mass ${mass}, friction ${friction}, hip ${hip}, knee ${knee}`;
      assert.ok(Number.isFinite(s.bodyX) && Math.abs(s.bodyDrop) < 1, `blew up at ${where}`);
      // MuJoCo resets itself (time back to 0) if the numbers explode.
      assert.ok(Math.abs(s.time - elapsed) < 0.01, `MuJoCo auto-reset at ${where}`);
    }
  }
});
