// loadedPart.js — the stress in a part of a machine, for every way its neighbours can push on it.
//
// WHY not hold it somewhere, like in the strength test: inside a machine nothing is held. Every
// neighbour pushes, and what is left over makes the part speed up (its weight counts as well). So
// each load gets its answer together with the inertia of the whole part, which balances it
// exactly. Added up with the forces of this moment, that gives the true stress, also in motion.
//
// Once for 1 N (and 1 N·mm) in each direction for each neighbour; after that it is only adding up.
// Sizes in mm, stress in MPa.

import { around, closeTo, makeKinds, nearestCorner } from './analysePart.js';
import { fillWithCubes, wallThickness } from './cubes.js';
import { buildSolver, layOut } from './multigrid.js';
import { surfaceReader } from './surfaceStress.js';
import { splitLargeTriangles } from './surfaceMesh.js';

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export class LoadedPart {
  /** part: { vertices, triangles, volume }. count: about how many blocks. */
  constructor(part, count) {
    this.part = part;
    this.grid = fillWithCubes(part, part.volume, count);
    this.layout = layOut(this.grid);
    this.kinds = makeKinds(this.grid);
    this.cell = Math.cbrt(part.volume / count);
    this.nearest = nearestCorner(this.grid, this.layout);
    this.surface = splitLargeTriangles(part, 2.5 * this.cell);
    const { typical } = wallThickness(this.grid);
    const across = Math.hypot(...this.grid.lines.map((l) => l.at(-1) - l[0]));
    this.skip = Math.max(1.5 * this.cell, Math.min(typical / 2, 0.05 * across)); // like in analysePart.js
    this.weigh();
  }

  cornersAt(p) { return around(this.grid, this.layout, p) ?? this.nearest(p).map((n, _, all) => [n, 1 / all.length]); }

  /** Where every corner is, and how much of the part it stands for. */
  weigh() {
    const { grid, layout } = this;
    const { lines, size, cells, fill } = grid;
    const place = this.place = new Float64Array(3 * layout.count);
    const mass = this.mass = new Float64Array(layout.count);
    cells.forEach((c, e) => {
      const at = [c % size[0], Math.floor(c / size[0]) % size[1], Math.floor(c / (size[0] * size[1]))];
      const share = (at.reduce((v, n, i) => v * (lines[i][n + 1] - lines[i][n]), 1) * fill[e]) / 8;
      for (let k = 0; k < 8; k++) {
        const n = layout.corners[8 * e + k];
        const up = [k % 4 === 1 || k % 4 === 2, k % 4 > 1, k > 3];
        for (let i = 0; i < 3; i++) place[3 * n + i] = lines[i][at[i] + up[i]];
        mass[n] += share;
      }
    });
    this.fixed = crumbs(layout, mass);
    const middle = [0, 0, 0];
    let all = 0;
    mass.forEach((m, n) => { all += m; for (let i = 0; i < 3; i++) middle[i] += m * place[3 * n + i]; });
    this.middle = middle.map((v) => v / all);
    this.all = all;
    const I = Array.from({ length: 3 }, () => [0, 0, 0]);
    mass.forEach((m, n) => {
      const r = [0, 1, 2].map((i) => place[3 * n + i] - this.middle[i]);
      const square = r[0] ** 2 + r[1] ** 2 + r[2] ** 2;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) I[i][j] += m * ((i === j ? square : 0) - r[i] * r[j]);
    });
    this.easy = inverse3(I);
  }

  async prepare(pause = async () => false) {
    const K = new Float64Array(576 * this.kinds.bricks.length);
    this.kinds.bricks.forEach((b, i) => K.set(b.K, 576 * i));
    this.solve = await buildSolver(this.grid, this.layout, { K, kind: this.kinds.kind }, this.fixed, pause);
    this.read = surfaceReader(this.grid, this.layout, this.kinds, this.surface.vertices);
    return Boolean(this.solve);
  }

  /**
   * layer: { at, points, areas }: where a neighbour touches. Returns the stress on the surface (6
   * numbers per vertex) for 1 N along x, y and z, and for 1 N·mm around x, y and z through "at".
   * A single point only gets the three forces.
   */
  async loads({ at, points, areas }, pause = async () => false) {
    const { layout } = this;
    const total = areas.reduce((a, b) => a + b, 0);
    const spots = points.map((p) => this.cornersAt(p));
    const arms = points.map((p) => p.map((v, i) => v - at[i]));
    // Turning: the layer pushes harder the further out, like a spinning disc of rubber
    const J = Array.from({ length: 3 }, () => [0, 0, 0]);
    arms.forEach((r, k) => {
      const square = r[0] ** 2 + r[1] ** 2 + r[2] ** 2;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) J[i][j] += areas[k] * ((i === j ? square + 0.01 : 0) - r[i] * r[j]);
    });
    const easy = inverse3(J);
    const stress = [];
    for (let way = 0; way < (points.length > 2 ? 6 : 3); way++) {
      const force = new Float64Array(3 * layout.count);
      const turn = way > 2 ? easy.map((row) => row[way - 3]) : null;
      points.forEach((_, k) => {
        const f = turn ? cross(turn, arms[k]).map((v) => v * areas[k]) : [0, 1, 2].map((i) => (i === way ? areas[k] / total : 0));
        for (const [n, s] of spots[k]) for (let i = 0; i < 3; i++) force[3 * n + i] += s * f[i];
      });
      this.balance(force);
      const u = await this.solve(force);
      if (!u) return null;
      stress.push(this.read(u));
    }
    return stress;
  }

  /** Adds the inertia of the part, so that nothing is left over. */
  balance(force) {
    const { place, mass, middle, all, easy, fixed } = this;
    const [f, m] = [[0, 0, 0], [0, 0, 0]];
    for (let n = 0; n < mass.length; n++) {
      if (fixed[n]) { force.fill(0, 3 * n, 3 * n + 3); continue; }
      const g = [force[3 * n], force[3 * n + 1], force[3 * n + 2]];
      const t = cross([0, 1, 2].map((i) => place[3 * n + i] - middle[i]), g);
      for (let i = 0; i < 3; i++) { f[i] += g[i]; m[i] += t[i]; }
    }
    const speedUp = f.map((v) => -v / all);
    const spinUp = easy.map((row) => -(row[0] * m[0] + row[1] * m[1] + row[2] * m[2]));
    for (let n = 0; n < mass.length; n++) {
      if (fixed[n]) continue;
      const a = cross(spinUp, [0, 1, 2].map((i) => place[3 * n + i] - middle[i]));
      for (let i = 0; i < 3; i++) force[3 * n + i] += mass[n] * (speedUp[i] + a[i]);
    }
  }

  /** Marks the vertices close to where something pushes. There the stress only grows with smaller blocks. */
  near({ points }) {
    return closeTo(this.surface.vertices, points.map((p) => ({ p })), points.length > 1 ? this.skip : 2 * this.cell);
  }
}

/** Marks crumbs: blocks at the edge that aren't joined to the rest. They get no weight and stay where they are. */
function crumbs({ corners, count }, mass) {
  const group = Int32Array.from({ length: count }, (_, n) => n);
  const root = (n) => { while (group[n] !== n) n = group[n] = group[group[n]]; return n; };
  for (let e = 0; e < corners.length; e += 8) for (let k = 1; k < 8; k++) group[root(corners[e + k])] = root(corners[e]);
  const size = new Map();
  for (let n = 0; n < count; n++) { const r = root(n); size.set(r, (size.get(r) ?? 0) + mass[n]); }
  const main = [...size].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  const fixed = new Uint8Array(count);
  for (let n = 0; n < count; n++) if (root(n) !== main) { fixed[n] = 1; mass[n] = 0; }
  return fixed;
}

function inverse3([[a, b, c], [d, e, f], [g, h, i]]) {
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return [[e * i - f * h, c * h - b * i, b * f - c * e], [f * g - d * i, a * i - c * g, c * d - a * f], [d * h - e * g, b * g - a * h, a * e - b * d]].map((r) => r.map((v) => v / det));
}
