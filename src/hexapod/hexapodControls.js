// hexapodControls.js — hold-to-walk buttons and sliders. They only call methods on the sim.

import { setupSlider } from '../ui/slider.js';
import { setupHoldButtons } from '../ui/holdButtons.js';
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
  setupSlider('torque', R.torque, { unit: 'N·m', digits: 2 }, robot.motor.maxTorque, (v) => sim.setTorqueLimit(v));
  setupSlider('mass', R.mass, { unit: 'kg', digits: 2 }, robot.body.mass, (v) => sim.setBodyMass(v));
  setupSlider('friction', R.friction, { unit: '', digits: 2 }, robot.foot.friction, (v) => sim.setFootFriction(v));
}
