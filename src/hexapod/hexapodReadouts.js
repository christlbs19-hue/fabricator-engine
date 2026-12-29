// hexapodReadouts.js — shows the live numbers. It only reads the state.

const el = (id) => document.getElementById(id);
const FOOT_WORDS = { grip: 'Grip', slip: 'Slip', air: 'Air' };

/** [colour of the dot, text] */
function describe({ tiltDeg, z }, warning) {
  if (tiltDeg > 60) return ['bad', 'Fallen over: press Reset'];
  if (z < 0.08) return ['bad', 'Collapsed: the motors are too weak'];
  if (warning) return ['bad', warning];
  return ['good', 'On its feet'];
}

/** warning: an overloaded leg, or null */
export function showReadouts(state, warning) {
  const [color, text] = describe(state, warning);
  if (el('state').textContent !== text) el('state').textContent = text;
  el('state').dataset.state = color;
  // "+ 0" turns a silly "-0.00" into "0.00"
  el('real-speed').textContent = `${(Math.round(state.speed * 100) / 100 + 0).toFixed(2)} m/s`;
  el('tilt').textContent = `${state.tiltDeg.toFixed(1)}°`;

  const { busiest, torqueLimit } = state;
  const limited = state.motorsAtLimit.filter(Boolean).length;
  el('busiest-name').textContent = busiest.name;
  el('busiest-torque').textContent = `${busiest.torque.toFixed(2)} / ${torqueLimit.toFixed(2)} N·m`;
  el('busiest-bar').style.transform = `scaleX(${Math.min(busiest.torque / torqueLimit, 1)})`;
  el('busiest').classList.toggle('at-limit', limited > 0);
  el('limited').textContent = `${limited} of 18 motors at their limit`;

  state.feet.forEach((foot, i) => {
    el(`foot-${i}`).textContent = FOOT_WORDS[foot];
    el(`foot-${i}`).dataset.state = foot;
  });
}
