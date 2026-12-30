// collide.js — simple shapes that an own part bumps into things with.
//
// WHY not its triangles: physics engines can only push against shapes without dents. A plate, a
// block or an arm hardly has any, so its smooth cover does. A wheel becomes a cylinder, so that
// it rolls smoothly. Everything else, like a bracket, is filled with boxes.
//
// All in mm, in the room: { kind: 'cover' } | { kind: 'rod', from, axis, d, length } | { kind: 'box', min, max }

import { fillWithCubes } from '../stress/cubes.js';

const MOST_BOXES = 40;
const MOST_DENTS = 0.88; // of its cover must be filled, or the cover would be a lie

/** cover: mm³ inside the smooth cover (see machineModel.js, which asks the engine for it). */
export function shapesFor(part, cover) {
  const size = part.max.map((v, i) => v - part.min[i]);
  const round = part.faces.filter((f) => f.kind === 'round' && !f.hole)
    .map((f) => ({ f, volume: (Math.PI / 4) * f.diameter ** 2 * f.height })).sort((a, b) => b.volume - a.volume)[0];
  if (round && round.volume > 0.8 * cover && round.f.diameter > 0.9 * [...size].sort((a, b) => a - b)[1]) {
    const { base, axis, diameter, height } = round.f;
    return [{ kind: 'rod', from: base, axis, d: diameter, length: height }];
  }
  if (part.volume > MOST_DENTS * cover) return [{ kind: 'cover' }];
  for (const count of [900, 350, 120]) {
    const boxes = boxesIn(part, count);
    if (boxes.length && (boxes.length <= MOST_BOXES || count === 120)) return boxes;
  }
  return [{ kind: 'cover' }];
}

/** Fill the part with small blocks, then join neighbours into boxes that are as large as possible. */
function boxesIn(part, count) {
  const { lines, size, cells, fill } = fillWithCubes(part, part.volume, count);
  const [nx, ny, nz] = size;
  const at = (x, y, z) => x + nx * (y + ny * z);
  const full = new Uint8Array(nx * ny * nz);
  cells.forEach((n, e) => { if (fill[e] > 0.45) full[n] = 1; });
  const boxes = [];
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    if (!full[at(x, y, z)]) continue;
    const all = (x1, y1, z1) => {
      for (let k = z; k <= z1; k++) for (let j = y; j <= y1; j++) for (let i = x; i <= x1; i++) if (!full[at(i, j, k)]) return false;
      return true;
    };
    let [x1, y1, z1] = [x, y, z];
    while (x1 + 1 < nx && all(x1 + 1, y1, z1)) x1 += 1;
    while (y1 + 1 < ny && all(x1, y1 + 1, z1)) y1 += 1;
    while (z1 + 1 < nz && all(x1, y1, z1 + 1)) z1 += 1;
    for (let k = z; k <= z1; k++) for (let j = y; j <= y1; j++) for (let i = x; i <= x1; i++) full[at(i, j, k)] = 0;
    boxes.push({ kind: 'box', min: [lines[0][x], lines[1][y], lines[2][z]], max: [lines[0][x1 + 1], lines[1][y1 + 1], lines[2][z1 + 1]] });
  }
  return boxes;
}
