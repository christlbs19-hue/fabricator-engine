// wrench.js — sums with forces that also turn.
//
// A wrench is [Fx, Fy, Fz, Mx, My, Mz]: a force and how it turns around the zero point of the room.
// WHY always around the same point: then wrenches can simply be added up. N, N·mm and mm.

import { cross } from './vec.js';

export const zero = () => new Float64Array(6);
export const addTo = (sum, w, times = 1) => { for (let i = 0; i < 6; i++) sum[i] += times * w[i]; };

/** A force at a place, with an extra turning force. */
export const wrenchAt = (at, f, m = [0, 0, 0]) => { const t = cross(at, f); return [f[0], f[1], f[2], t[0] + m[0], t[1] + m[1], t[2] + m[2]]; };
/** The same wrench, but its turning part around another place. */
export const seenFrom = (at, w) => { const t = cross(at, w); return [w[0], w[1], w[2], w[3] - t[0], w[4] - t[1], w[5] - t[2]]; };

/** A 6 × 6 table times a wrench. */
export function multiply(m, w, out = zero()) {
  for (let r = 0; r < 6; r++) { let sum = 0; for (let c = 0; c < 6; c++) sum += m[6 * r + c] * w[c]; out[r] = sum; }
  return out;
}

/** The inverse of a 3 × 3 table, given and returned as 9 numbers. */
export function inverse3([a, b, c, d, e, f, g, h, i]) {
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d].map((v) => v / det);
}

/** The inverse of an n × n table (Gauss, always with the biggest number first), or null. */
export function inverse(a, n) {
  const m = Float64Array.from(a);
  const out = new Float64Array(n * n);
  for (let i = 0; i < n; i++) out[i * n + i] = 1;
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r * n + c]) > Math.abs(m[best * n + c])) best = r;
    if (best !== c) for (const t of [m, out]) for (let k = 0; k < n; k++) [t[c * n + k], t[best * n + k]] = [t[best * n + k], t[c * n + k]];
    const d = m[c * n + c];
    if (Math.abs(d) < 1e-12) return null;
    for (const t of [m, out]) for (let k = 0; k < n; k++) t[c * n + k] /= d;
    for (let r = 0; r < n; r++) {
      const f = m[r * n + c];
      if (r === c || !f) continue;
      for (const t of [m, out]) for (let k = 0; k < n; k++) t[r * n + k] -= f * t[c * n + k];
    }
  }
  return out;
}

/**
 * How a layer pushes on each of its points, if it has to pass on a force (f) and a turning force
 * (m, around its middle "at"): like a thin layer of rubber, harder where it is pressed deeper.
 * layer: { points, areas, at, area, spread }. use(point, push, twist) is called for each: twist is
 * the little that a point itself passes on by turning, because it isn't really a point.
 */
export const THIN = 0.5; // mm: no contact is thinner than this, or it couldn't hold any turning
export function spreadOut(layer, inverseOfSpread, f, m, use) {
  const s = inverseOfSpread;
  const turn = [0, 3, 6].map((i) => s[i] * m[0] + s[i + 1] * m[1] + s[i + 2] * m[2]);
  layer.points.forEach((p, k) => {
    const r = [p[0] - layer.at[0], p[1] - layer.at[1], p[2] - layer.at[2]];
    use(p, cross(turn, r).map((v, i) => layer.areas[k] * (f[i] / layer.area + v)), turn.map((v) => layer.areas[k] * THIN ** 2 * v));
  });
}
