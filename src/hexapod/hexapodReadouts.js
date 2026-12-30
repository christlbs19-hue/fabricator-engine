// hexapodReadouts.js — shows the live numbers. It only reads the state.

import { Recent, writeSteady } from '../ui/steady.js';

const el = (id) => document.getElementById(id);
const speeds = new Recent();
const tilts = new Recent();
const limits = new Recent();
const torques = new Recent(); // 10 readouts = 1 s = one full walking cycle
const FOOT_WORDS = { grip: 'Grip', slip: 'Slip', air: 'Air' };

/** [colour of the dot, text] */
function describe({ tiltDeg, z }, warning, tired) {
  if (tiltDeg > 60) return ['bad', 'Fallen over: press Reset'];
  if (z < 0.08) return ['bad', 'Collapsed: the motors are too weak'];
  if (warning) return ['bad', warning];
  if (tired > 3) return ['careful', 'Hardly strong enough: many motors at their limit'];
  return ['good', 'On its feet'];
}

/** warning: an overloaded leg, or null */
export function showReadouts(state, warning) {
  const limited = state.motorsAtLimit.filter(Boolean).length;
  const [color, text] = describe(state, warning, limits.add(limited).average());
  if (el('state').textContent !== text) el('state').textContent = text;
  el('state').dataset.state = color;
  writeSteady('real-speed', speeds.add(state.speed).average(), 2, ' m/s');
  writeSteady('tilt', tilts.add(state.tiltDeg).average(), 1, '°');

  const { torqueLimit } = state;
  const busiest = torques.add(state.busiest.torque, state.busiest.name).highest();
  el('busiest-name').textContent = busiest.name;
  writeSteady('busiest-torque', busiest.value, 2, ` of ${torqueLimit.toFixed(2)} N·m`);
  el('busiest-bar').style.transform = `scaleX(${Math.min(busiest.value / torqueLimit, 1)})`;
  el('busiest').classList.toggle('at-limit', limited > 0);
  el('limited').textContent = `${limited} of 18 motors at their limit`;

  state.feet.forEach((foot, i) => {
    el(`foot-${i}`).textContent = FOOT_WORDS[foot];
    el(`foot-${i}`).dataset.state = foot;
  });
}
