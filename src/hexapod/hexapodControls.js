// hexapodControls.js — hold-to-walk buttons and sliders. They only call methods on the sim.

import { setupSlider } from '../ui/slider.js';
import { setupHoldButtons } from '../ui/holdButtons.js';
import { LEG_SERVOS, legServo } from '../physics/hexapodServos.js';
import { GAIT, HEXAPOD_RANGES } from '../parts/hexapod.js';

const el = (id) => document.getElementById(id);

export function setupControls(sim, app) {
  const { robot } = sim;

  const setPaused = (paused) => {
    app.paused = paused;
    el('pause').querySelector('span').textContent = paused ? 'Resume' : 'Pause';
  };

  // Hold a button to walk; hold two to walk and turn at the same time.
  const directions = { forward: [1, 0], back: [-1, 0], left: [0, 1], right: [0, -1] };
  setupHoldButtons(Object.keys(directions), (held) => {
    let forward = 0;
    let turn = 0;
    for (const name of held) {
      forward += directions[name][0];
      turn += directions[name][1];
    }
    if (held.size) setPaused(false);
    sim.walk(forward, turn);
  });

  el('pause').addEventListener('click', () => setPaused(!app.paused));
  el('reset').addEventListener('click', () => { sim.reset(); app.onReset(); setPaused(false); });

  const R = HEXAPOD_RANGES;
  setupSlider('speed', R.speed, { unit: 'm/s', digits: 2 }, GAIT.speed, (v) => sim.setSpeed(v));
  setupSlider('stepHeight', R.stepHeight, { unit: 'mm', scale: 1000 }, GAIT.stepHeight, (v) => sim.setStepHeight(v));
  let byHand = robot.motor.maxTorque;
  setupSlider('torque', R.torque, { unit: 'N·m', digits: 2 }, byHand, (v) => { byHand = v; sim.setTorqueLimit(v); });
  setupServo(sim, () => sim.setTorqueLimit(byHand), app);
  setupSlider('mass', R.mass, { unit: 'kg', digits: 2 }, robot.body.mass, (v) => sim.setBodyMass(v));
  setupSlider('friction', R.friction, { unit: '', digits: 2 }, robot.foot.friction, (v) => sim.setFootFriction(v));
}

/** Which motors are in the legs: real servos with their datasheet numbers, or one you set yourself. */
function setupServo(sim, backToHand, app) {
  const servos = new Map(LEG_SERVOS.map((id) => [id, legServo(id)]));
  el('servo').replaceChildren(new Option('Strength set by hand', ''), ...[...servos].map(([id, { name }]) => new Option(name, id)));
  const show = () => {
    const servo = servos.get(el('servo').value) ?? null;
    sim.setServo(servo);
    if (!servo) backToHand();
    app.onReset(); // the worst so far was with other motors
    el('torque-box').hidden = Boolean(servo);
    el('servo-info').textContent = servo
      ? `${servo.stall.toFixed(2)} N·m, ${Math.round((servo.free * 60) / (2 * Math.PI))} turns per minute and ${servo.mass * 1000} g each: ${Math.round(18 * servo.mass * 1000)} g for all 18. The faster it turns, the less it can push. ${servo.unsure}`
      : 'An imaginary motor of 60 g, just as strong at any speed. Choose a real one to see what the robot can really do.';
  };
  el('servo').addEventListener('change', show);
  show();
}
