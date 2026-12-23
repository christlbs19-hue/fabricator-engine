// controls.js — sliders and buttons. They only call methods on the simulation.

import { SLIDER_RANGES } from '../parts/parts.js';

const el = (id) => document.getElementById(id);

/** Connect one slider: set its range, show its value, report changes. */
function setupSlider(id, range, unit, digits, startValue, onChange) {
  const input = el(id);
  const label = el(`${id}-value`);
  const show = () => (label.textContent = `${Number(input.value).toFixed(digits)} ${unit}`);
  Object.assign(input, { min: range.min, max: range.max, step: range.step });
  input.value = startValue;
  show();
  input.addEventListener('input', () => {
    show();
    onChange(Number(input.value));
  });
  return {
    get value() { return Number(input.value); },
    // Setting .value from code does not fire "input", so this can't loop back.
    set(value) { input.value = value; show(); },
  };
}

export function setupControls(sim, app) {
  const { robot } = sim;
  const start = sim.getTargets();

  const moveJoints = () => {
    sim.cancelPush(); // your finger wins over the automatic motion
    sim.setTargets(hip.value, knee.value);
  };
  const hip = setupSlider('hip', SLIDER_RANGES.hipDeg, '°', 0, start.hipDeg, moveJoints);
  const knee = setupSlider('knee', SLIDER_RANGES.kneeDeg, '°', 0, start.kneeDeg, moveJoints);
  setupSlider('torque', SLIDER_RANGES.torque, 'N·m', 2, robot.hipMotor.maxTorque, (v) => sim.setTorqueLimit(v));
  setupSlider('mass', SLIDER_RANGES.mass, 'kg', 2, robot.body.mass, (v) => sim.setBodyMass(v));
  setupSlider('friction', SLIDER_RANGES.friction, '', 2, robot.foot.friction, (v) => sim.setFootFriction(v));

  const setPaused = (paused) => {
    app.paused = paused;
    el('pause').textContent = paused ? 'Resume' : 'Pause';
  };
  el('stand').addEventListener('click', () => { sim.stand(); setPaused(false); });
  el('push').addEventListener('click', () => { sim.startPushStep(); setPaused(false); });
  el('pause').addEventListener('click', () => setPaused(!app.paused));
  el('reset').addEventListener('click', () => sim.reset()); // sliders for torque etc. stay put

  return {
    /** Keep the angle sliders honest when Stand, Push step or Reset moves the targets. */
    showTargets({ hip: h, knee: k }) {
      if (Math.abs(hip.value - h.targetDeg) > 0.6) hip.set(h.targetDeg);
      if (Math.abs(knee.value - k.targetDeg) > 0.6) knee.set(k.targetDeg);
    },
  };
}
