// analysePart.js — the whole strength calculation for a part of any shape.
//
// Like for the bracket we calculate with 1 newton, here once for each direction x, y and z.
// Any other force, direction or material is then only adding and multiplying (see
// partResult.js), and that is what makes the map live.
//
// Sizes here are in mm. A stiffness of 1 MPa (= 1 N/mm²) is used, so movements for 1 N come
// out in mm × MPa, and stress in MPa.

import { POISSON } from '../parts/materials.js';
import { makeBrick, materialMatrix } from './brick.js';
import { CORNERS, fillWithCubes, firstAfter, wallThickness } from './cubes.js';
import { buildSolver, layOut } from './multigrid.js';
import { surfaceStress } from './surfaceStress.js';
import { splitLargeTriangles } from './surfaceMesh.js';

export const PART_DETAIL = { rough: 5000, fine: 45000 }; // blocks

export class StrengthError extends Error {}

/**
 * part: { vertices, triangles, volume }. held and pushed: the triangles of the faces
 * that are held, and of those that the force acts on (also 3 vertex numbers each). Returns the surface and what happens to it:
 *   vertices, triangles, near (1 = too close to a held face to trust the stress)
 *   results: for x, y, z: { movement (3 per vertex), stress (6 per vertex) }
 *   thin: share of the part that is only one block thick
 */
export async function analysePart(part, held, pushed, count, pause = async () => false) {
  const grid = fillWithCubes(part, part.volume, count);
  if (!grid.cells.length) throw new StrengthError('This part is too thin to test.');
  const layout = layOut(grid);
  const { bricks, kind } = makeKinds(grid);
  const cell = Math.cbrt(part.volume / count);

  const fixed = new Uint8Array(layout.count);
  const heldPoints = pointsOn(part, held, cell / 2);
  const near = nearestCorner(grid, layout);
  for (const { p } of heldPoints) for (const n of near(p)) fixed[n] = 1;
  dropLoosePieces(grid, layout, fixed);

  const K = new Float64Array(576 * bricks.length);
  bricks.forEach((b, i) => K.set(b.K, 576 * i));
  const solve = await buildSolver(grid, layout, { K, kind }, fixed, pause);
  if (!solve) return null;

  const cornersAt = (p) => around(grid, layout, p) ?? near(p).map((n, _, all) => [n, 1 / all.length]);

  // Spread the force evenly over the pushed faces.
  const share = new Float64Array(layout.count);
  const pushPoints = pointsOn(part, pushed, cell / 2);
  const total = pushPoints.reduce((sum, { area }) => sum + area, 0);
  for (const { p, area } of pushPoints) {
    for (const [n, s] of cornersAt(p)) share[n] += (s * area) / total;
  }

  const surface = splitLargeTriangles(part, 2.5 * cell);
  const movements = [];
  for (let axis = 0; axis < 3; axis++) {
    const force = new Float64Array(3 * layout.count);
    share.forEach((s, n) => { force[3 * n + axis] = s; });
    const u = await solve(force);
    if (!u) return null;
    movements.push(u);
  }
  const results = surfaceStress(grid, layout, { bricks, kind }, movements, surface.vertices, cornersAt);

  // Right at a held edge the stress has no real answer: it only grows with smaller blocks.
  // So we read it a little further away: half a wall thickness, but not much for solid parts.
  const { typical, thin } = wallThickness(grid);
  const across = Math.hypot(...grid.lines.map((l) => l.at(-1) - l[0]));
  const skip = Math.max(1.5 * cell, Math.min(typical / 2, 0.05 * across));
  return { ...surface, near: closeTo(surface.vertices, heldPoints, skip), results, thin, cells: grid.cells.length };
}

/** Blocks of the same size behave the same, so each size is worked out once. */
export function makeKinds({ lines, size, cells }) {
  const D = materialMatrix(POISSON);
  const known = new Map();
  const bricks = [];
  const kind = Int32Array.from(cells, (n) => {
    const place = [n % size[0], Math.floor(n / size[0]) % size[1], Math.floor(n / (size[0] * size[1]))];
    const step = place.map((v, i) => lines[i][v + 1] - lines[i][v]);
    const key = step.map((s) => s.toFixed(5)).join();
    if (!known.has(key)) {
      known.set(key, bricks.length);
      bricks.push(makeBrick(CORNERS.map((c) => c.map((v, i) => v * step[i])), D));
    }
    return known.get(key);
  });
  return { bricks, kind };
}

/** Corners around a point, with how much each one counts. Null outside the part's blocks. */
export function around({ lines, size }, { number, row, sheet }, p) {
  const place = p.map((v, i) => Math.min(size[i] - 1, Math.max(0, firstAfter(lines[i], v) - 1)));
  const at = p.map((v, i) => Math.min(1, Math.max(0, (v - lines[i][place[i]]) / (lines[i][place[i] + 1] - lines[i][place[i]]))));
  const found = [];
  let sum = 0;
  for (const c of CORNERS) {
    const n = number[place[0] + c[0] + (place[1] + c[1]) * row + (place[2] + c[2]) * sheet];
    const s = c.reduce((w, v, i) => w * (v ? at[i] : 1 - at[i]), 1);
    if (n >= 0 && s > 0) { found.push([n, s]); sum += s; }
  }
  return sum > 0.3 ? found.map(([n, s]) => [n, s / sum]) : null;
}

/** Finds the used corner that is closest to a point (several, if they are equally close). */
export function nearestCorner({ lines, size }, { number, row, sheet }) {
  return (p) => {
    const place = p.map((v, i) => Math.min(size[i] - 1, Math.max(0, firstAfter(lines[i], v) - 1)));
    for (const reach of [0, 1, 2]) {
      let [best, found] = [Infinity, []];
      for (let z = place[2] - reach; z <= place[2] + 1 + reach; z++) {
        for (let y = place[1] - reach; y <= place[1] + 1 + reach; y++) {
          for (let x = place[0] - reach; x <= place[0] + 1 + reach; x++) {
            if (x < 0 || y < 0 || z < 0 || x > size[0] || y > size[1] || z > size[2]) continue;
            const n = number[x + y * row + z * sheet];
            if (n < 0) continue;
            const far = Math.hypot(lines[0][x] - p[0], lines[1][y] - p[1], lines[2][z] - p[2]);
            if (far < best - 1e-6) [best, found] = [far, [n]];
            else if (far < best + 1e-6) found.push(n);
          }
        }
      }
      if (found.length) return found;
    }
    return [];
  };
}

/** Points spread over some triangles, each with the area it stands for. */
function pointsOn({ vertices }, triangles, apart) {
  const points = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => Array.from(vertices.subarray(3 * triangles[t + k], 3 * triangles[t + k] + 3)));
    const area = triangleArea(a, b, c);
    if (area < 1e-9) continue;
    const longest = Math.max(distance(a, b), distance(b, c), distance(c, a));
    const n = Math.max(1, Math.ceil(longest / apart)); // n² equal little triangles
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 2 * (n - i) - 1; j++) {
        const odd = j % 2;
        const [u, v] = [(i + (odd ? 2 : 1) / 3) / n, ((j - odd) / 2 + (odd ? 2 : 1) / 3) / n];
        points.push({ p: a.map((x, k) => x + u * (b[k] - x) + v * (c[k] - x)), area: area / (n * n) });
      }
    }
  }
  return points;
}
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
function triangleArea(a, b, c) {
  const [p, q] = [b.map((v, i) => v - a[i]), c.map((v, i) => v - a[i])];
  return Math.hypot(p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]) / 2;
}
/** Everything must hang together with what is held, or it would simply fly away. */
function dropLoosePieces(grid, { corners, count }, fixed) {
  const group = Int32Array.from({ length: count }, (_, n) => n);
  const root = (n) => { while (group[n] !== n) n = group[n] = group[group[n]]; return n; };
  for (let e = 0; e < corners.length; e += 8) for (let k = 1; k < 8; k++) group[root(corners[e + k])] = root(corners[e]);
  const held = new Set();
  fixed.forEach((f, n) => { if (f) held.add(root(n)); });
  let loose = 0;
  let all = 0;
  grid.fill.forEach((f, e) => {
    all += f;
    if (!held.has(root(corners[8 * e]))) loose += f;
  });
  if (loose > 0.001 * all) throw new StrengthError('A piece of this part isn’t connected to what holds it.');
  // Crumbs at the edge: hold them, they don't matter.
  if (loose) for (let n = 0; n < count; n++) if (!held.has(root(n))) fixed[n] = 1;
}

/** For each vertex: is it closer than reach to one of these points? Uses boxes to be quick. */
export function closeTo(vertices, points, reach) {
  const boxes = new Map();
  const box = (p) => p.map((v) => Math.floor(v / reach));
  for (const { p } of points) {
    const key = box(p).join();
    if (!boxes.has(key)) boxes.set(key, []);
    boxes.get(key).push(p);
  }
  return Uint8Array.from({ length: vertices.length / 3 }, (_, n) => {
    const v = Array.from(vertices.subarray(3 * n, 3 * n + 3));
    const [x, y, z] = box(v);
    for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) for (let k = z - 1; k <= z + 1; k++) {
      if (boxes.get(`${i},${j},${k}`)?.some((p) => distance(p, v) < reach)) return 1;
    }
    return 0;
  });
}
