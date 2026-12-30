// multigrid.js — finds how all blocks move, for tens of thousands of blocks.
//
// Improving a guess corner by corner fixes small wrinkles fast, but a long bend very slowly:
// news travels only one block per round. So we also solve a copy with blocks twice as big,
// and that one asks a copy with even bigger blocks, and so on ("multigrid"). The smallest
// copy is solved exactly. All together that is one round of "conjugate gradients", and
// about 10 rounds are enough instead of a thousand.

import { CORNERS } from './cubes.js';
import { prepare } from './solver.js';

const SMALL_ENOUGH = 250;  // blocks: solve these directly
const PRECISE = 3e-4;      // how small the mistake must be, compared with the start
const MOST_ROUNDS = 400;   // a thin sheet needs 100, a normal part 10
const MIDDLE = 13;         // a corner has 27 neighbours in rows of 3 × 3 × 3, and is number 13 itself

/** One grid: numbered corners, and for each block its 8 corners. */
export function layOut({ size, cells }) {
  const row = size[0] + 1;
  const sheet = row * (size[1] + 1);
  const number = new Int32Array(sheet * (size[2] + 1)).fill(-1);
  const corners = new Int32Array(8 * cells.length);
  const placeOf = (n, k) => {
    const [x, y, z] = [n % size[0], Math.floor(n / size[0]) % size[1], Math.floor(n / (size[0] * size[1]))];
    const [a, b, c] = CORNERS[k];
    return x + a + (y + b) * row + (z + c) * sheet;
  };
  // Numbers go row by row: then neighbours before and after a corner are easy to tell apart
  for (const n of cells) for (let k = 0; k < 8; k++) number[placeOf(n, k)] = 0;
  let count = 0;
  for (let at = 0; at < number.length; at++) if (number[at] === 0) number[at] = count++;
  cells.forEach((n, e) => { for (let k = 0; k < 8; k++) corners[8 * e + k] = number[placeOf(n, k)]; });
  return { number, corners, count, row, sheet };
}

/**
 * grid: from fillWithCubes. K: the stiffness (24 × 24 numbers) of full blocks, one after the
 * other for each kind of block; kind: which kind each block is. fixed: 1 for held corners.
 * Returns solve(force) → movement, with 3 numbers for each corner.
 */
export async function buildSolver(grid, layout, { K, kind }, fixed, pause) {
  const levels = [];
  const free = new Uint8Array(3 * layout.count);
  for (let n = 0; n < layout.count; n++) free.fill(fixed[n] ? 0 : 1, 3 * n, 3 * n + 3);
  let level = { ...grid, ...layout, free, matrix: null, K, kind };
  for (;;) {
    addRows(level);
    levels.push(level);
    if (await pause()) return null;
    if (level.cells.length <= SMALL_ENOUGH || Math.max(...level.size) <= 2) break;
    level = coarser(level);
  }
  const last = levels.at(-1);
  const bricks = Array.from(last.cells, (_, e) => Array.from(last.corners.subarray(8 * e, 8 * e + 8)));
  const held = [];
  for (let n = 0; n < last.count; n++) if (!last.free[3 * n]) held.push(n);
  last.direct = await prepare(last.count, bricks, (e) => firm(blockMatrix(last, e)), held, async () => false);
  return (force) => solve(levels, force, pause);
}

function blockMatrix({ matrix, K, kind, fill }, e) {
  return matrix ? matrix.subarray(576 * e, 576 * e + 576) : K.slice(576 * kind[e], 576 * kind[e] + 576).map((v) => v * fill[e]);
}

/**
 * In a copy with very big blocks, thin walls can leave corners that just follow others.
 * A tiny bit of extra stiffness keeps that solvable. It only affects the guess, not the answer.
 */
function firm(block) {
  let most = 0;
  for (let k = 0; k < 576; k += 25) most = Math.max(most, block[k]);
  return block.map((v, k) => (k % 25 ? v : v + 1e-6 * most));
}

/**
 * For every corner: which neighbours pull on it, and how (3 × 3 numbers each). Most corners in a part
 * have the same blocks around them, so they share one table.
 */
function addRows(level) {
  const { corners, cells, count, matrix, K, kind, fill } = level;
  const around = new Int32Array(8 * count).fill(-1); // the 8 blocks around a corner
  for (let e = 0; e < cells.length; e++) for (let k = 0; k < 8; k++) around[8 * corners[8 * e + k] + k] = e;
  const start = new Int32Array(count + 1);
  const middle = new Int32Array(count);  // where the corner itself comes in its row
  const table = new Int32Array(count);   // where its numbers start
  const neighbour = new Int32Array(27 * count);
  const [numbers, turned] = [[], []];    // of all tables, and the inverse of each middle block
  const known = new Map();
  const which = new Int32Array(count);
  const sum = new Float64Array(27 * 9);
  let [at, end] = [0, 0];
  for (let n = 0; n < count; n++) {
    const mine = around.subarray(8 * n, 8 * n + 8);
    const key = matrix ? null : mine.reduce((text, e) => `${text},${e < 0 ? '' : `${kind[e]}x${Math.round(fill[e] * 1e6)}`}`, '');
    const row = new Int32Array(27).fill(-1);
    for (let k = 0; k < 8; k++) if (mine[k] >= 0) for (let j = 0; j < 8; j++) row[MIDDLE + STEP[8 * k + j]] = corners[8 * mine[k] + j];
    let found = known.get(key);
    if (!found || matrix) {
      sum.fill(0);
      for (let k = 0; k < 8; k++) {
        const e = mine[k];
        if (e < 0) continue;
        const [from, m, times] = matrix ? [576 * e, matrix, 1] : [576 * kind[e], K, fill[e]];
        for (let j = 0; j < 8; j++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) sum[9 * (MIDDLE + STEP[8 * k + j]) + 3 * r + c] += times * m[from + 24 * (3 * k + r) + 3 * j + c];
      }
      found = { from: end, id: turned.length };
      row.forEach((m, i) => { if (m >= 0) { numbers.push(sum.slice(9 * i, 9 * i + 9)); end += 9; } });
      turned.push(inverse3(sum.subarray(9 * MIDDLE, 9 * MIDDLE + 9)));
      known.set(key, found);
    }
    table[n] = found.from;
    which[n] = found.id;
    row.forEach((m, i) => { if (m >= 0) { if (i === MIDDLE) middle[n] = at; neighbour[at++] = m; } });
    start[n + 1] = at;
  }
  const values = new Float64Array(end);
  numbers.forEach((v, i) => values.set(v, 9 * i));
  const inverse = new Float64Array(9 * turned.length);
  turned.forEach((v, i) => inverse.set(v, 9 * i));
  level.rows = { start, middle, table, neighbour: neighbour.slice(0, at), values, inverse, which };
  level.scratch = [0, 1].map(() => new Float64Array(3 * count));
}

/** From corner k of a block to corner j: how many places further in the row of 27. */
const STEP = Int32Array.from({ length: 64 }, (_, i) => {
  const [k, j] = [CORNERS[i >> 3], CORNERS[i & 7]];
  return j[0] - k[0] + 3 * (j[1] - k[1]) + 9 * (j[2] - k[2]);
});

/** A corner that hardly holds on to anything still gets an answer: a tiny bit of stiffness is added. */
function inverse3([a, b, c, d, e, f, g, h, i]) {
  const bit = 1e-9 * (a + e + i) || 1;
  a += bit; e += bit; i += bit;
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d].map((v) => v / det);
}

/** The same part with blocks twice as big. Its stiffness follows exactly from the small ones. */
function coarser(fine) {
  const size = fine.size.map((n) => Math.ceil(n / 2));
  const lines = fine.lines.map((l, i) => Float64Array.from({ length: size[i] + 1 }, (_, n) => l[Math.min(2 * n, l.length - 1)]));
  const found = new Map();
  const parent = new Int32Array(fine.cells.length);
  const childOf = new Int32Array(fine.cells.length); // where it sits inside the big block, see follow
  const cells = [];
  // How much a corner of the small block follows each corner of the big one. That depends on
  // where the cuts are, but many blocks are alike.
  const follow = [];
  const known = new Map();
  const placeOf = (p) => {
    const ends = p.map((v, i) => {
      const [from, to] = [lines[i][v >> 1], lines[i][(v >> 1) + 1]];
      return [v, v + 1].map((n) => (fine.lines[i][n] - from) / (to - from));
    });
    const key = ends.flat().map((v) => v.toFixed(4)).join();
    if (!known.has(key)) {
      known.set(key, follow.length);
      follow.push(CORNERS.map(([a, b, c]) => {
        const at = [ends[0][a], ends[1][b], ends[2][c]];
        return CORNERS.map(([x, y, z]) => (x ? at[0] : 1 - at[0]) * (y ? at[1] : 1 - at[1]) * (z ? at[2] : 1 - at[2]));
      }));
    }
    return known.get(key);
  };
  fine.cells.forEach((n, e) => {
    const p = [n % fine.size[0], Math.floor(n / fine.size[0]) % fine.size[1], Math.floor(n / (fine.size[0] * fine.size[1]))];
    const big = (p[0] >> 1) + size[0] * ((p[1] >> 1) + size[1] * (p[2] >> 1));
    if (!found.has(big)) { found.set(big, cells.length); cells.push(big); }
    parent[e] = found.get(big);
    childOf[e] = placeOf(p);
  });
  const layout = layOut({ size, cells });
  const matrix = new Float64Array(576 * cells.length);
  const half = new Float64Array(576);
  for (let e = 0; e < fine.cells.length; e++) {
    const P = follow[childOf[e]];
    const from = 576 * (fine.matrix ? e : fine.kind[e]);
    const source = fine.matrix ?? fine.K;
    const times = fine.matrix ? 1 : fine.fill[e];
    const isFree = (k) => fine.free[3 * fine.corners[8 * e + k]];
    half.fill(0); // K × P
    for (let j = 0; j < 8; j++) {
      if (!isFree(j)) continue;
      for (let J = 0; J < 8; J++) {
        const p = P[j][J] * times;
        if (p) for (let r = 0; r < 24; r++) for (let d = 0; d < 3; d++) half[24 * r + 3 * J + d] += source[from + 24 * r + 3 * j + d] * p;
      }
    }
    const to = 576 * parent[e]; // Pᵀ × that
    for (let i = 0; i < 8; i++) {
      if (!isFree(i)) continue;
      for (let I = 0; I < 8; I++) {
        const p = P[i][I];
        if (p) for (let d = 0; d < 3; d++) for (let c = 0; c < 24; c++) matrix[to + 24 * (3 * I + d) + c] += p * half[24 * (3 * i + d) + c];
      }
    }
  }
  // For moving results between the copies: each small corner once, with its big ones.
  const links = { corner: new Int32Array(8 * fine.count), share: new Float64Array(8 * fine.count) };
  const done = new Uint8Array(fine.count);
  for (let e = 0; e < fine.cells.length; e++) {
    for (let k = 0; k < 8; k++) {
      const n = fine.corners[8 * e + k];
      if (done[n]) continue;
      done[n] = 1;
      for (let J = 0; J < 8; J++) {
        links.corner[8 * n + J] = layout.corners[8 * parent[e] + J];
        links.share[8 * n + J] = follow[childOf[e]][k][J];
      }
    }
  }
  fine.links = links;
  // A big corner that only held small corners listen to has no stiffness: hold it as well.
  const stiff = new Float64Array(layout.count);
  for (let e = 0; e < cells.length; e++) for (let k = 0; k < 8; k++) stiff[layout.corners[8 * e + k]] += matrix[576 * e + 75 * k];
  const most = stiff.reduce((a, b) => Math.max(a, b), 0);
  const free = new Uint8Array(3 * layout.count);
  stiff.forEach((s, n) => free.fill(s > 1e-9 * most ? 1 : 0, 3 * n, 3 * n + 3));
  return { size, lines, cells, ...layout, free, matrix, fill: null, K: null };
}

// The four functions below are the busiest in the program. That is why they repeat themselves and
// read numbers one by one: it is three times as fast.

/** result = stiffness × x: the force that belongs to a movement. */
function forceOf({ rows: { start, table, neighbour, values }, free, count }, x, result) {
  for (let n = 0; n < count; n++) {
    let a = 0, b = 0, c = 0;
    if (free[3 * n]) {
      const end = start[n + 1];
      for (let i = start[n], v = table[n]; i < end; i++, v += 9) {
        const m = 3 * neighbour[i];
        const p = x[m], q = x[m + 1], r = x[m + 2];
        a += values[v] * p + values[v + 1] * q + values[v + 2] * r;
        b += values[v + 3] * p + values[v + 4] * q + values[v + 5] * r;
        c += values[v + 6] * p + values[v + 7] * q + values[v + 8] * r;
      }
    }
    result[3 * n] = a; result[3 * n + 1] = b; result[3 * n + 2] = c;
  }
}

/**
 * Smoothing: corner after corner goes where the forces on it are zero (Gauss-Seidel). This one
 * starts from nothing, so only the corners before it count.
 */
function smoothForwards({ rows: { start, middle, table, neighbour, values, inverse, which }, free, count }, force, x) {
  for (let n = 0; n < count; n++) {
    const at = 3 * n;
    if (!free[at]) { x[at] = 0; x[at + 1] = 0; x[at + 2] = 0; continue; }
    let a = force[at], b = force[at + 1], c = force[at + 2];
    const end = middle[n];
    for (let i = start[n], v = table[n]; i < end; i++, v += 9) {
      const m = 3 * neighbour[i];
      const p = x[m], q = x[m + 1], r = x[m + 2];
      a -= values[v] * p + values[v + 1] * q + values[v + 2] * r;
      b -= values[v + 3] * p + values[v + 4] * q + values[v + 5] * r;
      c -= values[v + 6] * p + values[v + 7] * q + values[v + 8] * r;
    }
    const w = 9 * which[n];
    x[at] = inverse[w] * a + inverse[w + 1] * b + inverse[w + 2] * c;
    x[at + 1] = inverse[w + 3] * a + inverse[w + 4] * b + inverse[w + 5] * c;
    x[at + 2] = inverse[w + 6] * a + inverse[w + 7] * b + inverse[w + 8] * c;
  }
}

/** The force that is left after that: what the corners after each one did to it. */
function leftOver({ rows: { start, middle, table, neighbour, values }, free, count }, x, left) {
  for (let n = 0; n < count; n++) {
    let a = 0, b = 0, c = 0;
    if (free[3 * n]) {
      const end = start[n + 1];
      for (let i = middle[n] + 1, v = table[n] + 9 * (i - start[n]); i < end; i++, v += 9) {
        const m = 3 * neighbour[i];
        const p = x[m], q = x[m + 1], r = x[m + 2];
        a -= values[v] * p + values[v + 1] * q + values[v + 2] * r;
        b -= values[v + 3] * p + values[v + 4] * q + values[v + 5] * r;
        c -= values[v + 6] * p + values[v + 7] * q + values[v + 8] * r;
      }
    }
    left[3 * n] = a; left[3 * n + 1] = b; left[3 * n + 2] = c;
  }
}

/** Smoothing from the last corner to the first. A trip has to be the same both ways, or solve() goes astray. */
function smoothBackwards({ rows: { start, middle, table, neighbour, values, inverse, which }, free, count }, force, x) {
  for (let n = count - 1; n >= 0; n--) {
    const at = 3 * n;
    if (!free[at]) continue;
    let a = force[at], b = force[at + 1], c = force[at + 2];
    const end = start[n + 1], own = middle[n];
    for (let i = start[n], v = table[n]; i < end; i++, v += 9) {
      if (i === own) continue;
      const m = 3 * neighbour[i];
      const p = x[m], q = x[m + 1], r = x[m + 2];
      a -= values[v] * p + values[v + 1] * q + values[v + 2] * r;
      b -= values[v + 3] * p + values[v + 4] * q + values[v + 5] * r;
      c -= values[v + 6] * p + values[v + 7] * q + values[v + 8] * r;
    }
    const w = 9 * which[n];
    x[at] = inverse[w] * a + inverse[w + 1] * b + inverse[w + 2] * c;
    x[at + 1] = inverse[w + 3] * a + inverse[w + 4] * b + inverse[w + 5] * c;
    x[at + 2] = inverse[w + 6] * a + inverse[w + 7] * b + inverse[w + 8] * c;
  }
}

/** One trip down to the biggest blocks and back. b: force that is left, returns a movement. */
function trip(levels, i, b) {
  const level = levels[i];
  if (level.direct) return level.direct(b);
  const { links, free } = level;
  const [x, left] = level.scratch;
  smoothForwards(level, b, x);
  leftOver(level, x, left);
  const next = levels[i + 1];
  const down = new Float64Array(3 * next.count);
  for (let n = 0; n < level.count; n++) {
    if (!free[3 * n]) continue;
    for (let J = 8 * n; J < 8 * n + 8; J++) {
      const s = links.share[J];
      const c = 3 * links.corner[J];
      for (let d = 0; d < 3; d++) down[c + d] += s * left[3 * n + d];
    }
  }
  for (let k = 0; k < down.length; k++) if (!next.free[k]) down[k] = 0;
  const up = trip(levels, i + 1, down);
  for (let n = 0; n < level.count; n++) {
    if (!free[3 * n]) continue;
    for (let J = 8 * n; J < 8 * n + 8; J++) {
      const s = links.share[J];
      const c = 3 * links.corner[J];
      for (let d = 0; d < 3; d++) x[3 * n + d] += s * up[c + d];
    }
  }
  smoothBackwards(level, b, x);
  return x;
}

const dot = (a, b) => { let sum = 0; for (let i = 0; i < a.length; i++) sum += a[i] * b[i]; return sum; };

/** Conjugate gradients, with the trip above as a good guess for every next step. */
async function solve(levels, force, pause) {
  const [top] = levels;
  const left = force.map((v, i) => (top.free[i] ? v : 0));
  const x = new Float64Array(left.length);
  const pushed = new Float64Array(left.length);
  let guess = trip(levels, 0, left);
  const way = Float64Array.from(guess);
  let size = dot(left, guess);
  const goal = size * PRECISE ** 2;
  let rounds = 0;
  while (size > goal) {
    if (++rounds > MOST_ROUNDS || !Number.isFinite(size)) throw new Error('no steady answer was found');
    forceOf(top, way, pushed);
    const far = size / dot(way, pushed);
    for (let i = 0; i < x.length; i++) { x[i] += far * way[i]; left[i] -= far * pushed[i]; }
    guess = trip(levels, 0, left);
    const before = size;
    size = dot(left, guess);
    for (let i = 0; i < x.length; i++) way[i] = guess[i] + (size / before) * way[i];
    if (await pause()) return null;
  }
  if (size < 0) throw new Error('the search for an answer went astray');
  return Object.assign(x, { rounds });
}
