// Checks the walking robot without graphics. Start with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { HEXAPOD, HEXAPOD_RANGES, GAIT } from '../src/parts/hexapod.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { HexapodSim } from '../src/physics/hexapodSim.js';
import { TripodGait } from '../src/physics/hexapodGait.js';
import { legServo, LEG_SERVOS, mostAt } from '../src/physics/hexapodServos.js';

const mujoco = await loadMujoco();

/** A robot that has stood still for a second. */
function makeSim({ torque = 3, mass = 1, friction = 0.8, speed = GAIT.speed } = {}) {
  const sim = new HexapodSim(mujoco, HEXAPOD);
  sim.setTorqueLimit(torque);
  sim.setBodyMass(mass);
  sim.setFootFriction(friction);
  sim.setSpeed(speed);
  sim.advance(1);
  return sim;
}

test('hexapod: stands for 5 s without sinking or creeping, even heavy and on ice', () => {
  for (const setup of [{}, { mass: 3, friction: 0.05 }]) {
    const sim = makeSim(setup);
    const before = sim.readState();
    sim.advance(5);
    const after = sim.readState();
    assert.ok(Math.abs(after.z - before.z) < 0.001, 'should not sink');
    assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 0.002, 'should not creep');
    assert.ok(after.tiltDeg < 1);
    assert.ok(after.feet.every((f) => f === 'grip'), `feet: ${after.feet}`);
  }
});

test('hexapod: walks 1 m fairly straight, staying level', () => {
  const sim = makeSim();
  sim.walk(1, 0);
  let worstTilt = 0;
  for (let i = 0; i < 1200; i++) {
    sim.advance(0.01);
    worstTilt = Math.max(worstTilt, sim.readState().tiltDeg);
  }
  const s = sim.readState();
  assert.ok(s.x > 1, `only walked ${s.x.toFixed(2)} m`);
  assert.ok(Math.abs(s.y) < 0.05, `drifted ${s.y.toFixed(3)} m sideways`);
  assert.ok(Math.abs(s.headingDeg) < 5, `turned ${s.headingDeg.toFixed(1)}° by itself`);
  assert.ok(worstTilt < 5, `tilted ${worstTilt.toFixed(1)}°`);
});

test('hexapod: walks backward and turns both ways', () => {
  const run = (forward, turn) => {
    const sim = makeSim();
    sim.walk(forward, turn);
    sim.advance(4);
    return sim.readState();
  };
  assert.ok(run(-1, 0).x < -0.3);
  assert.ok(run(0, 1).headingDeg > 60, 'left is positive');
  assert.ok(run(0, -1).headingDeg < -60, 'right is negative');
});

test('hexapod: stops with all feet down after the button is released', () => {
  for (const seconds of [0.1, 0.8, 1.3, 2.05]) {
    const sim = makeSim();
    sim.walk(1, 0);
    sim.advance(seconds);
    sim.walk(0, 0);
    sim.advance(2);
    const s = sim.readState();
    assert.ok(!sim.gait.walking);
    assert.ok(s.feet.every((f) => f === 'grip'), `feet: ${s.feet}`);
    assert.ok(Math.abs(s.speed) < 0.01);
  }
});

test('hexapod: on ice it starts slower and slides further when stopping', () => {
  // WHY not "walks less far": keeping a steady speed on flat ground takes almost
  // no grip. Friction matters when the speed has to CHANGE.
  const run = (friction) => {
    const sim = makeSim({ friction, speed: 0.15 });
    const start = sim.readState().x;
    sim.walk(1, 0);
    sim.advance(0.5);
    const started = sim.readState().x - start;
    sim.advance(4.5);
    const letGo = sim.readState().x;
    sim.walk(0, 0);
    sim.advance(3);
    return { started, slid: sim.readState().x - letGo };
  };
  const rubber = run(0.8);
  const ice = run(0.05);
  assert.ok(ice.started < 0.7 * rubber.started, `ice ${ice.started}, rubber ${rubber.started}`);
  assert.ok(ice.slid > 1.2 * rubber.slid, `ice ${ice.slid}, rubber ${rubber.slid}`);
});

test('hexapod: collapses with weak motors, and stands up again with strong ones', () => {
  const sim = makeSim({ torque: 0.1 });
  sim.advance(2);
  assert.ok(sim.readState().z < 0.05, 'should be lying on its belly');
  assert.ok(Math.max(...sim.data.actuator_force.map(Math.abs)) <= 0.1 + 1e-9, 'limit is never exceeded');
  sim.setTorqueLimit(3);
  sim.advance(2);
  assert.ok(sim.readState().z > 0.12, 'should be standing again');
});

test('hexapod: stays stable at every corner of the slider ranges', () => {
  const { torque, mass, friction, speed, stepHeight } = HEXAPOD_RANGES;
  for (let corner = 0; corner < 32; corner++) {
    const pick = (range, bit) => (corner & (1 << bit) ? range.max : range.min);
    const sim = makeSim({
      torque: pick(torque, 0), mass: pick(mass, 1), friction: pick(friction, 2), speed: pick(speed, 3),
    });
    sim.setStepHeight(pick(stepHeight, 4));
    sim.walk(1, 1);
    sim.advance(1.5);
    const s = sim.readState();
    assert.ok([s.x, s.y, s.z, s.tiltDeg].every(Number.isFinite), `corner ${corner}`);
    assert.ok(s.z > 0 && s.z < 0.2, `corner ${corner}: height ${s.z}`);
    sim.data.delete();
    sim.model.delete();
  }
});

test('hexapod: every foot target is within reach and inside the motor limits', () => {
  for (const [forward, turn] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1]]) {
    const gait = new TripodGait(HEXAPOD, {
      ...GAIT, speed: HEXAPOD_RANGES.speed.max, stepHeight: HEXAPOD_RANGES.stepHeight.max,
    });
    gait.command(forward, turn);
    for (let t = 0; t < 3; t += 0.01) {
      const angles = gait.update(0.01); // throws if a foot can't get there
      for (let i = 0; i < 18; i += 3) {
        assert.ok(Math.abs(angles[i]) < 60 && angles[i + 1] > -30 && angles[i + 1] < 150);
        assert.ok(angles[i + 2] > 0 && angles[i + 2] < 155);
      }
    }
  }
});

test('hexapod: real servos bring their own strength, weight and speed', () => {
  const weigh = (sim) => [...sim.model.body_mass].reduce((a, b) => a + b);
  const sim = makeSim();
  const before = weigh(sim);
  const strong = legServo('servo-strong');
  sim.setServo(strong);
  assert.ok(Math.abs(before - weigh(sim) - 18 * (0.06 - 0.055)) < 1e-9, '18 servos of 55 g instead of 60 g');
  assert.ok(Math.abs(mostAt(strong, 0) - 0.9218) < 1e-3, 'stuck: 9.4 kg·cm');
  assert.ok(Math.abs(mostAt(strong, strong.free / 2) - 0.4609) < 1e-3, 'at half its speed: half of that');
  assert.equal(mostAt(strong, 2 * strong.free), 0);
  assert.equal(mostAt(strong, -3), strong.stall, 'it can brake with all it has');
  // Never more than its curve allows, in any step of a walk
  sim.walk(1, 0.5);
  let over = 0;
  sim.afterStep = () => { for (let a = 0; a < 18; a++) over = Math.max(over, Math.abs(sim.data.actuator_force[a]) - strong.stall); };
  sim.advance(3);
  assert.ok(over < 1e-9);
  sim.setServo(null);
  assert.ok(Math.abs(weigh(sim) - before) < 1e-9, 'and back');
});

test('hexapod: a weak servo holds a light robot, but not a heavy one', () => {
  const walked = (id, mass) => {
    const sim = new HexapodSim(mujoco, HEXAPOD);
    sim.setServo(legServo(id));
    sim.setBodyMass(mass);
    sim.advance(1.5);
    sim.walk(1, 0);
    sim.advance(5);
    return sim.readState().x;
  };
  assert.ok(walked('servo-sg90', 0.3) > 0.35, 'SG90 with a body of 300 g');
  assert.ok(walked('servo-sg90', 1) < 0.1, 'SG90 with a body of 1 kg');
  assert.ok(walked('servo-strong', 1) > 0.45, 'MG996R with a body of 1 kg');
  for (const id of LEG_SERVOS) assert.ok(legServo(id).stall > 0.1 && legServo(id).free > 3, id);
});
