// hexapodControls.js — hold-to-walk buttons and sliders. They only call methods on the sim.

import { GAIT, HEXAPOD_RANGES } from '../parts/hexapod.js';

const el = (id) => document.getElementById(id);

/** scale: what to multiply the real value by for the screen (metres → mm is 1000). */
function setupSlider(id, range, { unit, digits = 0, scale = 1 }, startValue, onChange) {
  const input = el(id);
  const toScreen = (v) => Number((v * scale).toFixed(3));
  const show = () => (el(`${id}-value`).textContent = `${Number(input.value).toFixed(digits)} ${unit}`);
  Object.assign(input, { min: toScreen(range.min), max: toScreen(range.max), step: toScreen(range.step) });
  input.value = toScreen(startValue);
  show();
  input.addEventListener('input', () => {
    show();
    onChange(Number(input.value) / scale);
  });
}

export function setupControls(sim, app) {
  const { robot } = sim;

  const setPaused = (paused) => {
    app.paused = paused;
    el('pause').textContent = paused ? 'Resume' : 'Pause';
  };

  // Hold a button to walk; hold two to walk and turn at the same time.
  const directions = { forward: [1, 0], back: [-1, 0], left: [0, 1], right: [0, -1] };
  const held = new Set();
  const sendCommand = () => {
    let forward = 0;
    let turn = 0;
    for (const name of held) {
      forward += directions[name][0];
      turn += directions[name][1];
    }
    sim.walk(forward, turn);
  };
  for (const name of Object.keys(directions)) {
    const button = el(name);
    const press = () => {
      held.add(name);
      button.classList.add('held');
      setPaused(false);
      sendCommand();
    };
    const release = () => {
      if (!held.delete(name)) return;
      button.classList.remove('held');
      sendCommand();
    };
    button.addEventListener('pointerdown', (e) => {
      button.setPointerCapture(e.pointerId); // keep walking if the finger drifts off the button
      press();
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
      button.addEventListener(event, release);
    }
    // Keyboard: hold Enter or Space on the button.
    button.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') press(); });
    button.addEventListener('keyup', release);
    button.addEventListener('contextmenu', (e) => e.preventDefault()); // long press opens a menu on Android
    // Leaving the page must not leave the robot walking.
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', release);
  }

  el('pause').addEventListener('click', () => setPaused(!app.paused));
  el('reset').addEventListener('click', () => { sim.reset(); setPaused(false); });

  const R = HEXAPOD_RANGES;
  setupSlider('speed', R.speed, { unit: 'm/s', digits: 2 }, GAIT.speed, (v) => sim.setSpeed(v));
  setupSlider('stepHeight', R.stepHeight, { unit: 'mm', scale: 1000 }, GAIT.stepHeight, (v) => sim.setStepHeight(v));
  setupSlider('torque', R.torque, { unit: 'N·m', digits: 2 }, robot.motor.maxTorque, (v) => sim.setTorqueLimit(v));
  setupSlider('mass', R.mass, { unit: 'kg', digits: 2 }, robot.body.mass, (v) => sim.setBodyMass(v));
  setupSlider('friction', R.friction, { unit: '', digits: 2 }, robot.foot.friction, (v) => sim.setFootFriction(v));
}
