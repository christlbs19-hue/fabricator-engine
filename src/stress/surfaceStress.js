// surfaceStress.js — reads movement and stress on the real surface of the part.
//
// The blocks make a staircase, and the stress at a step's corner is wrong. Inside the part it
// is good. So for each point of the surface we take the blocks around it, lay the best
// fitting slope through their stress, and follow that slope to the surface.

import { firstAfter } from './cubes.js';

const FULL = 0.5; // emptier blocks are too much disturbed to listen to
const D = 1 / Math.sqrt(3);
const INNER = [[-D, -D, -D], [D, -D, -D], [D, D, -D], [-D, D, -D], [-D, -D, D], [D, -D, D], [D, D, D], [-D, D, D]];

/**
 * movements: one list per direction of force. around(p): the grid corners near a point with
 * their share. Returns, for each direction, { movement, stress } on the surface points.
 */
export function surfaceStress(grid, layout, { bricks, kind }, movements, vertices, around) {
  const { lines, size, cells, fill } = grid;
  const spot = new Map(); // grid place → block
  cells.forEach((n, e) => spot.set(n, e));
  const inner = innerMatrices(bricks);
  const known = new Map(); // block → stress at its 8 inner points, for all directions
  const local = new Float64Array(24);
  const stressIn = (e) => {
    if (known.has(e)) return known.get(e);
    const out = new Float64Array(8 * 6 * movements.length);
    movements.forEach((u, m) => {
      for (let k = 0; k < 8; k++) for (let d = 0; d < 3; d++) local[3 * k + d] = u[3 * layout.corners[8 * e + k] + d];
      const matrix = inner[kind[e]];
      for (let q = 0, at = 0; q < 48; q++) {
        let sum = 0;
        for (let j = 0; j < 24; j++) sum += matrix[at++] * local[j];
        out[48 * m + q] = sum;
      }
    });
    known.set(e, out);
    return out;
  };

  const count = vertices.length / 3;
  const results = movements.map(() => ({ movement: new Float32Array(3 * count), stress: new Float32Array(6 * count) }));
  const normal = new Float64Array(16);
  const right = new Float64Array(4 * 6 * movements.length);
  for (let v = 0; v < count; v++) {
    const p = Array.from(vertices.subarray(3 * v, 3 * v + 3));
    for (const [n, s] of around(p)) {
      movements.forEach((u, m) => { for (let d = 0; d < 3; d++) results[m].movement[3 * v + d] += s * u[3 * n + d]; });
    }
    const place = p.map((x, i) => Math.min(size[i] - 1, Math.max(0, firstAfter(lines[i], x) - 1)));
    const step = place.map((n, i) => lines[i][n + 1] - lines[i][n]);
    normal.fill(0);
    right.fill(0);
    let weight = 0;
    for (const reach of [1, 2, 3]) {
      if (weight) break; // only look further if nothing was near
      eachBlock(place, reach, size, (x, y, z) => {
        const e = spot.get(x + size[0] * (y + size[1] * z));
        if (e === undefined || fill[e] < FULL) return;
        const stress = stressIn(e);
        const middle = [x, y, z].map((n, i) => (lines[i][n] + lines[i][n + 1]) / 2);
        const half = [x, y, z].map((n, i) => (lines[i][n + 1] - lines[i][n]) / 2);
        for (let k = 0; k < 8; k++) {
          const away = [0, 1, 2].map((i) => (middle[i] + INNER[k][i] * half[i] - p[i]) / step[i]);
          const w = fill[e] * Math.exp(-(away[0] ** 2 + away[1] ** 2 + away[2] ** 2));
          const row = [1, ...away];
          weight += w;
          for (let i = 0; i < 4; i++) {
            for (let j = 0; j < 4; j++) normal[4 * i + j] += w * row[i] * row[j];
            for (let m = 0; m < movements.length; m++) {
              for (let q = 0; q < 6; q++) right[24 * m + 4 * q + i] += w * row[i] * stress[48 * m + 6 * k + q];
            }
          }
        }
      });
    }
    if (!weight) continue;
    const first = firstRowOfInverse(normal, weight);
    for (let m = 0; m < movements.length; m++) {
      for (let q = 0; q < 6; q++) {
        let value = 0;
        for (let i = 0; i < 4; i++) value += first[i] * right[24 * m + 4 * q + i];
        results[m].stress[6 * v + q] = value;
      }
    }
  }
  return results;
}

function eachBlock([x, y, z], reach, size, visit) {
  for (let k = Math.max(0, z - reach); k <= Math.min(size[2] - 1, z + reach); k++) {
    for (let j = Math.max(0, y - reach); j <= Math.min(size[1] - 1, y + reach); j++) {
      for (let i = Math.max(0, x - reach); i <= Math.min(size[0] - 1, x + reach); i++) visit(i, j, k);
    }
  }
}

/** brick.js gives the stress at the corners. Between them it runs straight, so go back inside. */
function innerMatrices(bricks) {
  const share = INNER.map((p) => INNER.map((c) => c.reduce((w, v, i) => (w * (1 + (Math.sign(v) * p[i]))) / 2, 1)));
  return bricks.map(({ stressAt }) => {
    const out = new Float64Array(8 * 6 * 24);
    share.forEach((row, k) => row.forEach((s, c) => stressAt[c].forEach((values, q) => {
      for (let j = 0; j < 24; j++) out[24 * (6 * k + q) + j] += s * values[j];
    })));
    return out;
  });
}

/** Solves the small 4 × 4 set of the slope. We only need the value at the point itself. */
function firstRowOfInverse(normal, weight) {
  const a = Array.from({ length: 4 }, (_, i) => [...normal.subarray(4 * i, 4 * i + 4), i === 0 ? 1 : 0]);
  for (let i = 1; i < 4; i++) a[i][i] += 1e-3 * weight; // in a single row of blocks a slope is unknown
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      if (i === j) continue;
      const f = a[j][i] / a[i][i];
      for (let k = i; k < 5; k++) a[j][k] -= f * a[i][k];
    }
  }
  return a.map((row, i) => row[4] / row[i]);
}
