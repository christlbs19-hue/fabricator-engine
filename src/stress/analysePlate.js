// analysePlate.js — the whole stress calculation for the bracket.
//
// WHY for a force of 1 newton: twice the force gives exactly twice the stress and twice
// the bending. So one calculation per shape is enough, and after that force and material
// are just multiplications. That is what makes the map live.

import { meshPlate } from './plateMesh.js';
import { makeBrick, materialMatrix } from './brick.js';
import { prepare } from './solver.js';
import { POISSON } from '../parts/materials.js';

export const DIRECTIONS = { down: [0, 0, -1], sideways: [0, 1, 0], pull: [1, 0, 0] };

/**
 * Returns the mesh and, for each direction, per newton:
 *   movement: 3 numbers per node, in metres for a stiffness of 1 Pa (divide by the real one)
 *   stress: one number per node, in Pa (von Mises: all kinds of stress as one number)
 *   peak: the highest stress, not counting the edge of the washer (see plateMesh.js)
 */
export async function analysePlate(size, detail, pause) {
  const mesh = meshPlate(size, detail);
  const { nodes, bricks, fixed, loaded, nearBolt } = mesh;
  const nodeCount = nodes.length / 3;
  const D = materialMatrix(POISSON);
  const layers = detail.layers;
  const made = [];
  // All layers of one tile have the same shape, so they can share one brick.
  const brickOf = (e) => (made[Math.floor(e / layers)] ??=
    makeBrick(bricks[e].map((n) => nodes.subarray(3 * n, 3 * n + 3)), D));
  const solve = await prepare(nodeCount, bricks, (e) => brickOf(e).K, fixed, pause);
  if (!solve) return null;

  // Spread the force evenly over the screw hole: outer layers have half the area.
  const isEdge = (n) => n % (layers + 1) === 0 || n % (layers + 1) === layers;
  const share = loaded.map((n) => (isEdge(n) ? 0.5 : 1));
  const total = share.reduce((a, b) => a + b);

  const results = {};
  for (const [name, direction] of Object.entries(DIRECTIONS)) {
    const force = new Float64Array(3 * nodeCount);
    loaded.forEach((n, i) => direction.forEach((d, axis) => { force[3 * n + axis] = (d * share[i]) / total; }));
    const u = solve(force);
    const stress = nodeStress(nodeCount, bricks, brickOf, u);
    let peak = 0;
    stress.forEach((s, n) => { if (!nearBolt[n] && s > peak) peak = s; });
    results[name] = { movement: Float32Array.from(u), stress, peak };
  }
  return { nodes: Float32Array.from(nodes), triangles: Uint32Array.from(mesh.triangles), nearBolt, results };
}

/** Each corner belongs to several bricks: average what they say. */
function nodeStress(nodeCount, bricks, brickOf, u) {
  const sum = new Float64Array(6 * nodeCount);
  const count = new Uint8Array(nodeCount);
  const moves = new Float64Array(24);
  bricks.forEach((brick, e) => {
    brick.forEach((n, a) => { for (let i = 0; i < 3; i++) moves[3 * a + i] = u[3 * n + i]; });
    brickOf(e).stressAt.forEach((matrix, a) => {
      const n = brick[a];
      count[n]++;
      matrix.forEach((row, q) => {
        let s = 0;
        for (let j = 0; j < 24; j++) s += row[j] * moves[j];
        sum[6 * n + q] += s;
      });
    });
  });
  return Float32Array.from(count, (c, n) => {
    const [xx, yy, zz, xy, yz, zx] = sum.subarray(6 * n, 6 * n + 6);
    return Math.sqrt(
      ((xx - yy) ** 2 + (yy - zz) ** 2 + (zz - xx) ** 2) / 2 + 3 * (xy * xy + yz * yz + zx * zx)) / c;
  });
}
