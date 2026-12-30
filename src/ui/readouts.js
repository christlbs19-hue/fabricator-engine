// readouts.js — shows the live numbers. It only reads the state.

import { writeSteady } from './steady.js';

const el = (id) => document.getElementById(id);

function showJoint(name, joint, limit) {
  el(`${name}-target`).textContent = `${joint.targetDeg.toFixed(0)}°`;
  writeSteady(`${name}-actual`, joint.actualDeg, 1, '°');
  const used = Math.abs(joint.torque);
  writeSteady(`${name}-torque`, used, 2, ` / ${limit.toFixed(2)} N·m${joint.atLimit ? ' LIMIT' : ''}`);
  el(`${name}-bar`).style.transform = `scaleX(${Math.min(used / limit, 1)})`;
  el(`${name}-readout`).classList.toggle('at-limit', joint.atLimit);
}

export function showReadouts(state) {
  showJoint('hip', state.hip, state.torqueLimit);
  showJoint('knee', state.knee, state.torqueLimit);

  const { touching, slipping } = state.foot;
  el('foot-state').textContent = !touching ? 'In the air' : slipping ? 'Slipping' : 'Gripping';
  el('foot-state').dataset.state = !touching ? 'air' : slipping ? 'slip' : 'grip';
  el('slip').textContent = `${(state.slipDistance * 1000).toFixed(0)} mm`;
}
