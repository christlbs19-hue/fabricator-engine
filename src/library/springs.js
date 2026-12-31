// springs.js — steel springs that are pressed: which wire gives which strength, and how it looks.
//
// Strength = G · wire⁴ / (8 · width³ · turns), the usual formula for a spring wound from round wire.
// All in mm, N.

const STIFF = 79300; // N/mm²: how hard steel wire is to twist (G)
const WIRES = [0.05, 0.08, 0.1, 0.12, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.8, 1, 1.2, 1.5, 2, 2.5, 3, 4, 5]; // sold everywhere

/**
 * The wire and turns for a spring: { wire, turns, solid: its length when all turns touch, sure }.
 * long: its length when nothing presses it. WHY the thickest that fits: it bears the most.
 */
export function windingOf(d, long, strength) {
  let near = null;
  for (const wire of WIRES.toReversed()) {
    const across = d - wire;
    if (wire > d / 4) continue;
    const turns = (STIFF * wire ** 4) / (8 * across ** 3 * strength);
    const [count, solid] = [Math.max(2, turns), (Math.max(2, turns) + 1.5) * wire];
    if (turns >= 2 && solid <= 0.5 * long) return { wire, turns: count, solid, sure: true };
    // Not possible: the one that is the least wrong is only drawn
    const wrong = Math.abs(Math.log(turns / 5)) + Math.max(0, solid / long - 0.5) * 5;
    if (!near || wrong < near.wrong) near = { wrong, wire, turns: Math.min(count, (0.5 * long) / wire), solid: Math.min(solid, 0.5 * long) };
  }
  return { ...near, sure: false };
}

/** Where its wire runs, standing on z = 0 with the length "high": a line of points. */
export function windingLine({ d, wire, turns }, high) {
  const r = (d - wire) / 2;
  const all = turns + 1.5; // the ends lie flat
  const steps = Math.ceil(all * 20);
  const flat = 0.75 * wire;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * all;
    const z = t < 0.75 ? (t / 0.75) * flat : t > all - 0.75 ? high - wire - ((all - t) / 0.75) * flat : flat + ((t - 0.75) / turns) * (high - wire - 2 * flat);
    return [r * Math.cos(2 * Math.PI * t), r * Math.sin(2 * Math.PI * t), wire / 2 + z];
  });
}

