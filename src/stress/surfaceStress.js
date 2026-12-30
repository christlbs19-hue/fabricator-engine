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
  const inside = insideStress(layout, { bricks, kind }, movements);
  const count = vertices.length / 3;
  const results = movements.map(() => ({ movement: new Float32Array(3 * count), stress: new Float32Array(6 * count) }));
  const fit = slopeFit(grid);
  for (let v = 0; v < count; v++) {
    const p = Array.from(vertices.subarray(3 * v, 3 * v + 3));
    for (const [n, s] of around(p)) {
      movements.forEach((u, m) => { for (let d = 0; d < 3; d++) results[m].movement[3 * v + d] += s * u[3 * n + d]; });
    }
    const { blocks, shares } = fit(p);
    blocks.forEach((e, b) => {
      const stress = inside(e);
      for (let m = 0; m < movements.length; m++) {
        for (let k = 0; k < 8; k++) {
          const s = shares[8 * b + k];
          for (let q = 0; q < 6; q++) results[m].stress[6 * v + q] += s * stress[48 * m + 6 * k + q];
        }
      }
    });
  }
  return results;
}

/**
 * The same for many loads, one after the other: which blocks count how much for a point stays
 * the same, so we find that out only once. Returns read(movement) → stress on the points.
 */
export function surfaceReader(grid, layout, kinds, vertices) {
  const count = vertices.length / 3;
  const fit = slopeFit(grid);
  const start = new Int32Array(count + 1);
  const all = [];
  for (let v = 0; v < count; v++) {
    const found = fit(Array.from(vertices.subarray(3 * v, 3 * v + 3)));
    start[v + 1] = start[v] + found.blocks.length;
    all.push(found);
  }
  const blocks = new Int32Array(start[count]);
  const shares = new Float32Array(8 * start[count]);
  all.forEach((f, v) => { blocks.set(f.blocks, start[v]); shares.set(f.shares, 8 * start[v]); });
  all.length = 0;
  return (movement) => {
    const inside = insideStress(layout, kinds, [movement]);
    const stress = new Float32Array(6 * count);
    const sum = new Float64Array(6);
    for (let v = 0; v < count; v++) {
      sum.fill(0);
      for (let b = start[v]; b < start[v + 1]; b++) {
        const from = inside(blocks[b]);
        for (let k = 0, at = 0; k < 8; k++) {
          const s = shares[8 * b + k];
          for (let q = 0; q < 6; q++) sum[q] += s * from[at++];
        }
      }
      stress.set(sum, 6 * v);
    }
    return stress;
  };
}

/** The stress at the 8 inner points of a block, for all movements. Worked out when it is asked for. */
function insideStress(layout, { bricks, kind }, movements) {
  const inner = innerMatrices(bricks);
  const known = [];
  const local = new Float64Array(24);
  return (e) => {
    if (known[e]) return known[e];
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
    known[e] = out;
    return out;
  };
}

/** For a point: the blocks around it, and how much each of their 8 inner points counts for the stress there. */
function slopeFit({ lines, size, cells, fill }) {
  const spot = new Map(); // grid place → block
  cells.forEach((n, e) => spot.set(n, e));
  const normal = new Float64Array(16);
  return (p) => {
    const place = p.map((x, i) => Math.min(size[i] - 1, Math.max(0, firstAfter(lines[i], x) - 1)));
    const step = place.map((n, i) => lines[i][n + 1] - lines[i][n]);
    normal.fill(0);
    const blocks = [];
    const rows = []; // weight and place of each inner point
    let weight = 0;
    for (const reach of [1, 2, 3]) {
      if (weight) break; // only look further if nothing was near
      eachBlock(place, reach, size, (x, y, z) => {
        const e = spot.get(x + size[0] * (y + size[1] * z));
        if (e === undefined || fill[e] < FULL) return;
        blocks.push(e);
        const at = [x, y, z];
        for (let k = 0; k < 8; k++) {
          let far = 0;
          const row = [1, 0, 0, 0];
          for (let i = 0; i < 3; i++) {
            const [from, to] = [lines[i][at[i]], lines[i][at[i] + 1]];
            const away = ((from + to) / 2 + (INNER[k][i] * (to - from)) / 2 - p[i]) / step[i];
            row[i + 1] = away;
            far += away * away;
          }
          const w = fill[e] * Math.exp(-far);
          weight += w;
          for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) normal[4 * i + j] += w * row[i] * row[j];
          rows.push(w, row[1], row[2], row[3]);
        }
      });
    }
    if (!weight) return { blocks: [], shares: [] };
    const first = firstRowOfInverse(normal, weight);
    const shares = new Float64Array(8 * blocks.length);
    for (let k = 0; k < shares.length; k++) shares[k] = rows[4 * k] * (first[0] + first[1] * rows[4 * k + 1] + first[2] * rows[4 * k + 2] + first[3] * rows[4 * k + 3]);
    return { blocks, shares };
  };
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
