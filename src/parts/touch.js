// touch.js — what happens where two materials touch: how well they grip, and how much they bounce.
// No graphics, no MuJoCo.
//
// Grip: a real number exists only for each PAIR, and there are far too many pairs for a table. So each material
// has its grip against itself, and two different ones get the middle (the geometric one). Teflon on rubber
// then is slippery and rubber on wood is not, as it should be. It is an estimate, and standing still and
// sliding count as the same.
//
// Bounce: the softer one is squeezed and dented more, so it takes nearly all of the energy and decides how much
// comes back. A steel ball on rubber bounces like rubber, and lead on wood like lead. How soft it is here: its
// stiffness times what it can take. An estimate, and left out: a harder knock bounces less.

import { cardOf } from './materials.js';

const MOST_GRIP = 1.5;
const SLOWEST = 60; // rad/s

export const gripOf = (a, b) => Math.min(MOST_GRIP, Math.sqrt(a.grip * b.grip));

export function bounceOf(a, b) {
  const [firmA, firmB] = [a, b].map((m) => m.stiffness * m.limit);
  return Math.sqrt((a.bounce ** 2 * firmB + b.bounce ** 2 * firmA) / (firmA + firmB));
}

/** How much of its speed something keeps that lands on a spring with a damper (1: it just doesn't swing). It only ever pushes. */
const kept = (damped) => {
  const w = Math.sqrt(1 - damped * damped);
  return Math.exp((-damped / w) * (Math.PI - Math.atan2(2 * damped * w, 1 - 2 * damped * damped)));
};

/** The other way round: the damping that gives this bounce. Below 0.14 it stays at 1: that is 2% of the height. */
export function dampingFor(bounce) {
  let [low, high] = [0.001, 0.999];
  if (bounce <= kept(high)) return 1;
  for (let i = 0; i < 40; i++) { const middle = (low + high) / 2; if (kept(middle) > bounce) low = middle; else high = middle; }
  return low;
}

/** How fast a contact swings, in rad/s: soft things give way for longer. kilos presses on it, size in m. */
export const swingOf = (a, b, { kilos, size, fastest }) => Math.min(fastest, Math.max(SLOWEST, Math.sqrt((Math.min(a.stiffness, b.stiffness) * size) / kilos)));

/** What the floor can be. The first one is what it always was: a wooden table. */
export const FLOORS = {
  wood: { name: 'Wood', like: 'beech', grip: 0.4 }, concrete: { name: 'Concrete', like: 'concrete' }, steel: { name: 'Steel', like: 'steel' },
  glass: { name: 'Glass', like: 'glass' }, rubber: { name: 'Rubber', like: 'epdm' }, carpet: { name: 'Carpet', like: 'felt', grip: 0.9 }, ice: { name: 'Ice', like: 'ice' },
};

/** The floor as something to touch. */
export function floorOf(name) {
  const { like, name: called, ...more } = FLOORS[name] ?? FLOORS.wood;
  return { ...cardOf(like), name: called, ...more };
}

/** A part from the library: its card says how it grips on a wooden table. It doesn't bounce: gears and screws inside swallow that. */
export const realStuff = (grip) => ({ grip: grip ** 2 / FLOORS.wood.grip, bounce: 0, ...(grip > 0.6 ? { stiffness: 6e6, limit: 15e6 } : { stiffness: 2.6e9, limit: 35e6 }) });
