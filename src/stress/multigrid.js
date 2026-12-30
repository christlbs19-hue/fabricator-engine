// multigrid.js — finds how all blocks move, for tens of thousands of blocks.
//
// Improving a guess corner by corner fixes small wrinkles fast, but a long bend very slowly:
// news travels only one block per round. So we also solve a copy with blocks twice as big,
// and that one asks a copy with even bigger blocks, and so on ("multigrid"). The smallest
// copy is solved exactly. All together that is one round of "conjugate gradients", and
// about 20 rounds are enough instead of a thousand.

import { CORNERS } from './cubes.js';
import { prepare } from './solver.js';

const SMALL_ENOUGH = 250;  // blocks: solve these directly
const PRECISE = 1e-5;
const MOST_ROUNDS = 300;
const SOFTEN = 0.55;       // full steps would overshoot
const POLISH = 2;          // rounds of smoothing before and after

/** One grid: numbered corners, and for each block its 8 corners. */
export function layOut({ size, cells }) {
  const row = size[0] + 1;
  const sheet = row * (size[1] + 1);
  const number = new Int32Array(sheet * (size[2] + 1)).fill(-1);
  const corners = new Int32Array(8 * cells.length);
  let count = 0;
  cells.forEach((n, e) => {
    const [x, y, z] = [n % size[0], Math.floor(n / size[0]) % size[1], Math.floor(n / (size[0] * size[1]))];
    CORNERS.forEach(([a, b, c], k) => {
      const at = x + a + (y + b) * row + (z + c) * sheet;
      if (number[at] < 0) number[at] = count++;
      corners[8 * e + k] = number[at];
    });
  });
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
    addDiagonal(level);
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

function addDiagonal(level) {
  const { corners, cells, free } = level;
  const diagonal = new Float64Array(3 * level.count);
  for (let e = 0; e < cells.length; e++) {
    for (let k = 0; k < 24; k++) {
      const value = level.matrix ? level.matrix[576 * e + 25 * k] : level.K[576 * level.kind[e] + 25 * k] * level.fill[e];
      diagonal[3 * corners[8 * e + (k / 3 | 0)] + k % 3] += value;
    }
  }
  // Corners that can't move at all in this copy are taken out.
  level.weight = diagonal.map((v, i) => (free[i] && v > 0 ? SOFTEN / v : 0));
  level.scratch = [0, 1, 2].map(() => new Float64Array(diagonal.length));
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

/** result = stiffness × x: the force that belongs to a movement. */
function forceOf(level, x, result) {
  const { corners, matrix, K, kind, fill, free } = level;
  result.fill(0);
  const m = matrix ?? K;
  const local = new Float64Array(24);
  for (let e = 0, at = 0; e < corners.length / 8; e++) {
    for (let k = 0; k < 8; k++) {
      const n = 3 * corners[8 * e + k];
      local[3 * k] = x[n]; local[3 * k + 1] = x[n + 1]; local[3 * k + 2] = x[n + 2];
    }
    if (!matrix) at = 576 * kind[e];
    const times = matrix ? 1 : fill[e];
    for (let k = 0; k < 8; k++) {
      const n = 3 * corners[8 * e + k];
      for (let d = 0; d < 3; d++) {
        let sum = 0;
        for (let j = 0; j < 24; j += 4, at += 4) {
          sum += m[at] * local[j] + m[at + 1] * local[j + 1] + m[at + 2] * local[j + 2] + m[at + 3] * local[j + 3];
        }
        result[n + d] += sum * times;
      }
    }
  }
  for (let i = 0; i < result.length; i++) if (!free[i]) result[i] = 0;
}

/** One trip down to the biggest blocks and back. b: force that is left, returns a movement. */
function trip(levels, i, b) {
  const level = levels[i];
  if (level.direct) return level.direct(b);
  const { weight, links, free } = level;
  const [x, left] = level.scratch;
  for (let k = 0; k < x.length; k++) x[k] = weight[k] * b[k];
  const polish = () => {
    forceOf(level, x, left);
    for (let k = 0; k < x.length; k++) x[k] += weight[k] * (b[k] - left[k]);
  };
  for (let n = 1; n < POLISH; n++) polish();
  forceOf(level, x, left);
  const next = levels[i + 1];
  const down = new Float64Array(3 * next.count);
  for (let n = 0; n < level.count; n++) {
    if (!free[3 * n]) continue;
    for (let J = 8 * n; J < 8 * n + 8; J++) {
      const s = links.share[J];
      const c = 3 * links.corner[J];
      for (let d = 0; d < 3; d++) down[c + d] += s * (b[3 * n + d] - left[3 * n + d]);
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
  for (let n = 0; n < POLISH; n++) polish();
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
  return Object.assign(x, { rounds });
}
