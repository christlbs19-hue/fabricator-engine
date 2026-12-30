// controls.js — sliders and buttons. They only call methods on the simulation.

import { SLIDER_RANGES } from '../parts/parts.js';
import { setupSlider } from './slider.js';

const el = (id) => document.getElementById(id);

export function setupControls(sim, app) {
  const { robot } = sim;
  const start = sim.getTargets();

  const moveJoints = () => {
    sim.cancelPush(); // your finger wins over the automatic motion
    sim.setTargets(hip.value, knee.value);
  };
  const hip = setupSlider('hip', SLIDER_RANGES.hipDeg, { unit: '°', digits: 0 }, start.hipDeg, moveJoints);
  const knee = setupSlider('knee', SLIDER_RANGES.kneeDeg, { unit: '°', digits: 0 }, start.kneeDeg, moveJoints);
  setupSlider('torque', SLIDER_RANGES.torque, { unit: 'N·m', digits: 2 }, robot.hipMotor.maxTorque, (v) => sim.setTorqueLimit(v));
  setupSlider('mass', SLIDER_RANGES.mass, { unit: 'kg', digits: 2 }, robot.body.mass, (v) => sim.setBodyMass(v));
  setupSlider('friction', SLIDER_RANGES.friction, { unit: '', digits: 2 }, robot.foot.friction, (v) => sim.setFootFriction(v));

  const setPaused = (paused) => {
    app.paused = paused;
    el('pause').querySelector('span').textContent = paused ? 'Resume' : 'Pause';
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
