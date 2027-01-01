// magnets.js — coils, magnets and pieces of iron, and what each of them does to every other one.
// SI units. No graphics, no MuJoCo: machineMagnets.js brings the places in and the forces out.
//
// How it is calculated, once for every step of time:
//   1. How strong is the field of each one on the surface of each piece of iron?
//   2. The iron answers: "magnetic charge" gathers on its surface, exactly so that no field is left
//      inside. That makes the iron a magnet itself, and changes the field for the other iron.
//   3. Force: a magnet too behaves as if there were such charge on its two ends. The field of
//      another one pulls at each spot of it. What pulls gets exactly the opposite force.
//   4. Coils: a changing field makes a voltage in them, which works against what changes it.
//
// Left out: the field that iron makes when it is magnetised sideways (it does feel the force of that),
// currents inside the iron and the magnets, and iron that stays a little magnetic.

import { rounded } from '../library/outline.js';
import { addEnd, Loop } from './loopField.js';
import { endField, MU0, ringField, ringPotential } from './magnetField.js';

const FULL = 1.6e6;     // A/m: iron can't be magnetised more than this (2 T, soft iron)
const ROUNDS = 12;     // at most so often do pieces of iron answer each other, per step
const SAME = 1e-8;      // m, and rad: two that moved less than this against each other didn't
const LAYERS = [[0.2113248654, 0.5], [0.7886751346, 0.5]]; // where in the thickness of a winding, and its share
const RINGS = [[0.1127016654, 5 / 18], [0.5, 8 / 18], [0.8872983346, 5 / 18]];

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const SKIN = 5e-5;     // m: coating, varnish and rough surfaces keep even touching parts so far apart
const MARK = 4e-5;     // m: how fine the ruler is for two on one axis
const DEGREES = 360;   // places in one turn
const row0 = (n) => new Array(n).fill(1);
const invert = (m) => {
  const n = m.length;
  const a = m.map((row, i) => [...row, ...row.map((_, j) => Number(i === j))]);
  for (let c = 0; c < n; c++) {
    let best = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[best][c])) best = r;
    [a[c], a[best]] = [a[best], a[c]];
    const p = a[c][c];
    for (let k = 0; k < 2 * n; k++) a[c][k] /= p;
    for (let r = 0; r < n; r++) {
      if (r === c || !a[r][c]) continue;
      const f = a[r][c];
      for (let k = 0; k < 2 * n; k++) a[r][k] -= f * a[c][k];
    }
  }
  return a.map((row) => row.slice(n));
};

/** Wheeler's formula for a coil with several layers, without iron, in H. All in m. */
export function airInductance({ hole, outside, length, turns }) {
  const [mean, thick] = [(hole + outside) / 4, (outside - hole) / 2];
  return (31.5e-6 * turns * turns * mean * mean) / (6 * mean + 9 * length + 10 * thick);
}

/**
 * The same for a coil that isn't round: the flux of its own field through all of its turns, added up. loops and
 * ends: see Magnetic.
 */
export function loopInductance({ loops, ends, length, spec: { turns } }) {
  const DEPTHS = [[0.0694318442, 0.1739274226], [0.3300094782, 0.3260725774], [0.6699905218, 0.3260725774], [0.9305681558, 0.1739274226]];
  const field = [0, 0, 0];
  let flux = 0;
  for (const { loop, share } of loops) for (const [x, y, part] of loop.spots()) for (const [q, s] of DEPTHS) {
    field.fill(0);
    for (const e of ends) addEnd(e.loop, x, y, (q - 0.5) * length - e.z, e.share, field);
    flux += turns * share * loop.area * part * s * field[2];
  }
  return MU0 * flux;
}

/**
 * One thing that is magnetic.
 *   magnet: { kind: 'magnet', d, length, hole, tesla, flip }   coil: { kind: 'coil', ...windingOf() }
 *   iron: { kind: 'iron', d, length, hole }                    all lengths in mm, as on the cards
 * A coil that isn't round has wide, deep and corner of its hole too, and across: where its width goes in the room.
 * at: its middle, axis: where its top looks. speed, turning: of its middle. All of the room, SI.
 * After update(): force (N) and torque (N·m, about its middle).
 */
export class Magnetic {
  constructor(spec) {
    const { kind, length, hole } = spec;
    Object.assign(this, { spec, kind, length: length / 1000, inner: hole / 2000, at: [0, 0, 0], axis: [0, 0, 1], speed: [0, 0, 0], turning: [0, 0, 0], force: [0, 0, 0], torque: [0, 0, 0] });
    this.radius = (spec.d ?? spec.outside) / 2000;
    const half = this.length / 2;
    this.ends = []; // { a, z, column, share }: see endField()
    const tube = (a, low, high, column, share) => this.ends.push({ a, z: low, column, share }, { a, z: high, column, share: -share });
    if (kind === 'coil' && spec.wide) {
      const thick = (spec.outside - spec.wide) / 2;
      this.long = [1, 0, 0];
      [this.radius, this.inner] = [Math.max(spec.outside, spec.deep + 2 * thick) / 2000, Math.min(spec.wide, spec.deep) / 2000];
      this.loops = LAYERS.map(([where, share]) => ({ share, loop: new Loop(rounded(...[spec.wide, spec.deep].map((v) => (v + 2 * where * thick) / 1000), (spec.corner + where * thick) / 1000)) }));
      for (const { share, loop } of this.loops) for (const way of [1, -1]) this.ends.push({ loop, z: -way * half, column: 0, share: (way * share * spec.turns) / this.length });
      this.spots = this.loops.flatMap(({ loop, share }) => loop.spots().map(([x, y, part]) => [x, y, part * share * loop.area]));
      this.strength = [0]; // A
      this.faces = [-half, half];
    } else if (kind === 'coil') {
      for (const [where, share] of LAYERS) tube(this.inner + where * (this.radius - this.inner), -half, half, 0, (share * spec.turns) / this.length);
      this.strength = [0]; // A
      this.faces = [-half, half];
    } else if (kind === 'magnet') {
      const m = ((spec.flip ? -1 : 1) * spec.tesla) / MU0;
      tube(this.radius, -half, half, 0, 1);
      if (this.inner) tube(this.inner, -half, half, 0, -1);
      this.strength = [m]; // A/m
      this.faces = [-half, half];
    } else this.makeIron();
    this.columns = this.strength.length;
  }

  /**
   * Iron is cut into rings: on its bottom, up its side, on its top, and down its hole. Each carries some
   * charge (this.strength, in A·m), and together none. answers: which charges a field on the surface calls up.
   */
  makeIron() {
    const { radius, inner, length } = this;
    const half = length / 2;
    const both = (n) => Array.from({ length: n + 1 }, (_, i) => (1 - Math.cos((Math.PI * i) / n)) / 2); // finer at the edges
    const flat = (inner ? both(6) : Array.from({ length: 8 }, (_, i) => Math.sin((Math.PI * i) / 14))).map((x) => inner + x * (radius - inner));
    const up = both(Math.max(4, Math.min(9, 2 + Math.round((1.5 * length) / radius)))).map((x) => -half + x * length);
    const rings = []; // in one line around the cross-section
    const cap = (list, z, way) => list.slice(1).forEach((r, i) => rings.push({ cap: true, r1: Math.min(r, list[i]), r2: Math.max(r, list[i]), r: (r + list[i]) / 2, z, wide: Math.abs(r - list[i]), way: [way, 0] }));
    const wall = (list, r, way) => list.slice(1).forEach((z, i) => rings.push({ r, z: (z + list[i]) / 2, wide: Math.abs(z - list[i]), way: [0, way] }));
    cap(flat, -half, 1);
    wall(up, radius, 1);
    cap([...flat].reverse(), half, -1);
    if (inner) wall([...up].reverse(), inner, -1);
    const n = rings.length;
    this.rings = rings;
    // How much each ring's charge lifts the potential on every other one: both cut finer for that
    const fine = rings.map(({ cap: lies, r, z, wide }) => [-0.375, -0.125, 0.125, 0.375].map((q) => ({ r: lies ? r + q * wide : r, z: lies ? z : z + q * wide, share: lies ? (r + q * wide) / (4 * r) : 0.25, wide: wide / 4 })));
    const rows = fine.map((a) => fine.map((b) => a.reduce((sum, p) => sum + p.share * b.reduce((s, q) => s + q.share * ringPotential(q.r, p.r, p === q ? 0 : p.z - q.z, q.wide), 0), 0)));
    // One more unknown, the potential of the iron itself, and one more rule: all charges together are 0
    const all = invert([...rows.map((row) => [...row, -1]), [...row0(n), 0]]);
    this.answers = all.slice(0, n).map((row) => row.slice(0, n).map((v) => -v));
    this.strength = new Array(n).fill(0);
    this.around = new Array(n).fill(0); // the potential of the others there, in A
    // Where iron can get full: between two rings of its wall. above: which rings lie beyond
    this.waists = up.slice(1, -1).map((z) => rings.map((e) => Number(e.z > z)));
    this.stiff = this.waists.map((a) => this.waists.map((b) => a.reduce((s, v, i) => s + (v ? this.answers[i].reduce((t, w, j) => t + w * b[j], 0) : 0), 0)));
    this.full = this.spec.full ? this.spec.full / MU0 : FULL;
    this.most = this.full * Math.PI * (radius ** 2 - inner ** 2);
    // Sideways it is simpler: magnetised evenly, and weakened by its own shape (M. Sato and Y. Ishii, 1989, for a rod)
    const slim = length / (2 * radius);
    this.sideways = 1 / ((1 - 1 / (1 + (4 * slim) / Math.sqrt(Math.PI))) / 2);
    this.side = [0, 0]; // A/m, along e1 and e2
    this.faces = [];
  }

  /** Two directions across its axis. */
  across() {
    const { axis, long } = this;
    const seed = Math.abs(axis[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0];
    const e1 = long ? cross(cross(axis, long), axis) : cross(axis, seed);
    const size = Math.hypot(...e1);
    for (let i = 0; i < 3; i++) e1[i] /= size;
    return [e1, cross(axis, e1)];
  }
}

export class Magnets {
  /** list: of Magnetic. together(a, b): do these two never move against each other? cores: [coil, iron] pairs in one part. */
  constructor(list, { together = () => false, cores = [] } = {}) {
    this.list = list;
    this.coils = list.filter((m) => m.kind === 'coil');
    this.iron = list.filter((m) => m.kind === 'iron');
    this.coils.forEach((c) => {
      const { spec } = c;
      Object.assign(c, { ohms: spec.ohms, air: c.loops ? loopInductance(c) : airInductance({ hole: spec.hole / 1000, outside: spec.outside / 1000, length: spec.length / 1000, turns: spec.turns }), amps: 0, volts: 0, flux: 0, linked: 0, added: 0, back: 0, driven: null, warms: null, heat: 0 });
    });
    const isCore = (a, b) => cores.some(([c, i]) => (c === a && i === b) || (c === b && i === a));
    this.pairs = [];
    const rank = { coil: 0, magnet: 1, iron: 2 };
    list.forEach((a, i) => list.slice(i + 1).forEach((b) => {
      let [source, target] = rank[a.kind] <= rank[b.kind] ? [a, b] : [b, a];
      if (source.kind === target.kind && target.radius > source.radius) [source, target] = [target, source];
      const still = together(a, b) || isCore(a, b);
      this.pairs.push({ source, target, still, force: [0, 0, 0], torque: [0, 0, 0], near: [], push: null, pose: null });
    }));
    this.point = new Float64Array(3 * Math.max(1, ...list.map((m) => m.columns)));
    this.two = [0, 0];
    this.three = [0, 0, 0];
  }

  /** Field at (x, y, z) of each column of a source with strength 1, in A/m. Into this.point. */
  fieldOf({ ends, rings, loops, e, columns, at, axis }, x, y, z) {
    const { point, two } = this;
    point.fill(0, 0, 3 * columns);
    const [dx, dy, dz] = [x - at[0], y - at[1], z - at[2]];
    const along = dx * axis[0] + dy * axis[1] + dz * axis[2];
    if (loops) {
      const [e1, e2] = e;
      const to = this.three.fill(0);
      const [u, v] = [dx * e1[0] + dy * e1[1] + dz * e1[2], dx * e2[0] + dy * e2[1] + dz * e2[2]];
      for (const end of ends) addEnd(end.loop, u, v, along - end.z, end.share, to);
      for (let i = 0; i < 3; i++) point[i] = to[0] * e1[i] + to[1] * e2[i] + to[2] * axis[i];
      return point;
    }
    const [rx, ry, rz] = [dx - along * axis[0], dy - along * axis[1], dz - along * axis[2]];
    const out = Math.sqrt(rx * rx + ry * ry + rz * rz);
    const one = out > 1e-12 ? 1 / out : 0;
    let [before, a, r, l] = [NaN, NaN, 0, 0];
    if (rings) {
      for (let k = 0; k < rings.length; k++) {
        const e = rings[k];
        if (e.cap) { // a flat ring, evenly charged: a disc minus a smaller one
          const up = along - e.z;
          const density = 1 / (Math.PI * (e.r2 * e.r2 - e.r1 * e.r1));
          endField(e.r2, out, up, two);
          [r, l] = [-two[0], (out < e.r2 ? Math.sign(up) / 2 : 0) - two[1]];
          if (e.r1 > 0) {
            endField(e.r1, out, up, two);
            r += two[0];
            l += two[1] - (out < e.r1 ? Math.sign(up) / 2 : 0);
          }
          r *= density; l *= density;
        } else { ringField(e.r, out, along - e.z, two); [r, l] = two; }
        point[3 * k] = r * one * rx + l * axis[0];
        point[3 * k + 1] = r * one * ry + l * axis[1];
        point[3 * k + 2] = r * one * rz + l * axis[2];
      }
      return point;
    }
    for (const end of ends) {
      if (end.z !== before || end.a !== a) { // two slices of iron share the face between them
        endField(end.a, out, along - end.z, two);
        [before, a, r, l] = [end.z, end.a, two[0] * one, two[1]];
      }
      const k = 3 * end.column;
      point[k] += end.share * (r * rx + l * axis[0]);
      point[k + 1] += end.share * (r * ry + l * axis[1]);
      point[k + 2] += end.share * (r * rz + l * axis[2]);
    }
    return point;
  }

  /**
   * Go once around the surface of a piece of iron, in the field of a source of strength 1.
   * lift: [column][ring], the potential there. wide: [column] = the mean field across, along e1 and e2.
   * push: as in pushOn(), its "faces" are the rings, then its side magnetised along e1 and along e2.
   */
  around(source, iron, straight) {
    if (straight) return this.aroundStraight(source, iron);
    const { at, axis, rings, radius } = iron;
    const [e1, e2] = iron.e;
    const turns = beside(source, iron) || source.loops ? 14 : 6;
    const columns = Array.from({ length: source.columns }, (_, k) => k);
    const lift = columns.map(() => new Float64Array(rings.length));
    const wide = columns.map(() => [0, 0]);
    const push = columns.map(() => Array.from({ length: rings.length + 2 }, () => new Float64Array(6)));
    const last = columns.map(() => 0); // half of the way across the ring before, times the field along it
    const now = columns.map(() => 0);
    rings.forEach((e, n) => {
      now.fill(0);
      for (let t = 0; t < turns; t++) {
        const angle = (2 * Math.PI * (t + (n % 3) / 3)) / turns;
        const [c, d] = [Math.cos(angle), Math.sin(angle)];
        const [ox, oy, oz] = [0, 1, 2].map((i) => c * e1[i] + d * e2[i]); // outwards
        const [x, y, z] = [e.r * ox + e.z * axis[0], e.r * oy + e.z * axis[1], e.r * oz + e.z * axis[2]];
        const p = this.fieldOf(source, at[0] + x, at[1] + y, at[2] + z);
        const outer = !e.cap && e.r === radius;
        const area = outer ? (2 * Math.PI * radius * e.wide) / turns : 0;
        for (const k of columns) {
          const [hx, hy, hz] = [p[3 * k], p[3 * k + 1], p[3 * k + 2]];
          const up = hx * axis[0] + hy * axis[1] + hz * axis[2];
          now[k] += (e.way[0] * (hx * ox + hy * oy + hz * oz) + e.way[1] * up) / turns;
          const force = [hx, hy, hz, y * hz - z * hy, z * hx - x * hz, x * hy - y * hx];
          const put = (to, share) => { for (let i = 0; i < 6; i++) to[i] += share * force[i]; };
          put(push[k][n], 1 / turns);
          if (!outer) continue;
          put(push[k][rings.length], area * c);
          put(push[k][rings.length + 1], area * d);
          const share = e.wide / iron.length / turns;
          wide[k][0] += share * (hx * e1[0] + hy * e1[1] + hz * e1[2]);
          wide[k][1] += share * (hx * e2[0] + hy * e2[1] + hz * e2[2]);
        }
      }
      for (const k of columns) {
        const half = (now[k] * e.wide) / 2;
        lift[k][n] = n ? lift[k][n - 1] - last[k] - half : 0;
        last[k] = half;
      }
    });
    return { lift, wide, push };
  }

  /** The same if both lie on one axis: then once around is enough, and nothing pushes sideways. */
  aroundStraight(source, iron) {
    const { at, axis, rings } = iron;
    if (source.loops) { // it isn't the same all around, but what it does sideways still cancels out
      const { lift, push } = this.around(source, iron, false);
      return { lift, along: push.map((list) => Float64Array.from(rings, (_, n) => dot(list[n], axis))) };
    }
    const [e1] = iron.e;
    const { columns } = source;
    const lift = Array.from({ length: columns }, () => new Float64Array(rings.length));
    const along = Array.from({ length: columns }, () => new Float64Array(rings.length)); // the field along the axis
    const last = new Float64Array(columns);
    for (let n = 0; n < rings.length; n++) {
      const { r, z, way, wide } = rings[n];
      const p = this.fieldOf(source, at[0] + r * e1[0] + z * axis[0], at[1] + r * e1[1] + z * axis[1], at[2] + r * e1[2] + z * axis[2]);
      for (let k = 0; k < columns; k++) {
        const [x, y, h] = [p[3 * k], p[3 * k + 1], p[3 * k + 2]];
        const up = x * axis[0] + y * axis[1] + h * axis[2];
        along[k][n] = up;
        const half = (wide / 2) * (way[0] ? way[0] * (x * e1[0] + y * e1[1] + h * e1[2]) : way[1] * up);
        lift[k][n] = n ? lift[k][n - 1] - last[k] - half : 0;
        last[k] = half;
      }
    }
    return { lift, along };
  }

  /**
   * Two pieces of iron on one axis: what a lifts in b is what b lifts in a, so once is enough. For that the
   * potential must count from far away, not from the first ring: known at the ring that is farthest from the source.
   */
  bothWays(source, target) {
    const there = this.aroundStraight(source, target);
    const d = [0, 1, 2].map((i) => target.at[i] - source.at[i]);
    const [far, same] = [dot(d, source.axis), Math.sign(dot(source.axis, target.axis))];
    const place = (e) => far + same * e.z;
    const n = target.rings.reduce((best, e, i) => (Math.abs(place(e)) > Math.abs(place(target.rings[best])) ? i : best), 0);
    const { r } = target.rings[n];
    source.rings.forEach((e, k) => {
      const shift = ringPotential(e.r, r + 1e-9, place(target.rings[n]) - e.z, e.wide) - there.lift[k][n];
      for (let i = 0; i < there.lift[k].length; i++) there.lift[k][i] += shift;
    });
    return [there, { lift: target.rings.map((_, j) => Float64Array.from(there.lift, (column) => column[j])) }];
  }

  /**
   * How a source of strength 1 pulls at each end face of a target with charge 1 A/m: rows
   * [column][face] = Float64Array(6), force and torque about the target's middle, without μ0.
   */
  pushOn(source, target, straight) {
    const { at, axis, faces, radius, kind } = target;
    const inner = kind === 'coil' ? 0 : target.inner;
    const [e1, e2] = target.e;
    const rows = Array.from({ length: source.columns }, () => Array.from({ length: faces.length }, () => new Float64Array(6)));
    const turns = source.loops || (!straight && beside(source, target)) ? 14 : straight ? 1 : 6;
    // The end of a coil is charged most in its hole: every turn runs around that
    const rings = kind === 'coil' ? LAYERS.flatMap(([w, share]) => { const a = target.inner + w * (radius - target.inner); return RINGS.map(([q, s]) => [a * Math.sqrt(q), s * share * Math.PI * a * a]); })
      : RINGS.map(([q, s]) => [Math.sqrt(inner * inner + q * (radius * radius - inner * inner)), s * Math.PI * (radius * radius - inner * inner)]);
    const add = (h, c, d, area, face) => {
      const [x, y, z] = [h * axis[0] + c * e1[0] + d * e2[0], h * axis[1] + c * e1[1] + d * e2[1], h * axis[2] + c * e1[2] + d * e2[2]];
      const p = this.fieldOf(source, at[0] + x, at[1] + y, at[2] + z);
      for (let k = 0; k < source.columns; k++) {
        const [fx, fy, fz] = [area * p[3 * k], area * p[3 * k + 1], area * p[3 * k + 2]];
        const to = rows[k][face];
        to[0] += fx; to[1] += fy; to[2] += fz;
        to[3] += y * fz - z * fy; to[4] += z * fx - x * fz; to[5] += x * fy - y * fx;
      }
    };
    if (target.loops) faces.forEach((h, face) => target.spots.forEach(([c, d, area]) => add(h, c, d, area, face)));
    else faces.forEach((h, face) => rings.forEach(([r, area], n) => {
      for (let t = 0; t < turns; t++) {
        const angle = (2 * Math.PI * (t + n / 3)) / turns;
        add(h, r * Math.cos(angle), r * Math.sin(angle), area / turns, face);
      }
    }));
    // Only along the axis: the rest cancels out
    if (straight) return { along: rows.map((row) => Float64Array.from(row, (f) => dot(f, axis))) };
    return rows;
  }

  /** Step 1: what each pair has to know about how it lies. Only if it moved. */
  look() {
    for (const m of this.list) m.e = m.across();
    for (const pair of this.pairs) {
      const { source, target, pose, still } = pair;
      if (pose && still) continue;
      if (this.round && pair.wheel) { this.fromRound(pair); continue; }
      const d = still ? [0, 1, 2].map((i) => target.at[i] - source.at[i]) : apart(source, target);
      const now = [...d, ...source.axis, ...target.axis, ...(source.loops ? source.e[0] : []), ...(target.loops ? target.e[0] : [])];
      if (pose && now.every((v, i) => Math.abs(v - pose[i]) < SAME)) continue;
      pair.pose = now;
      const along = dot(d, source.axis);
      const out = Math.hypot(d[0] - along * source.axis[0], d[1] - along * source.axis[1], d[2] - along * source.axis[2]);
      const lean = Math.hypot(...cross(source.axis, target.axis));
      const straight = out < 1e-6 && lean < 1e-6 && !(source.loops && target.loops);
      if (straight && !still) { this.fromTable(pair, along, Math.sign(dot(source.axis, target.axis))); continue; }
      const { at } = target;
      target.at = source.at.map((v, i) => v + d[i]);
      this.meet(pair, straight);
      target.at = at;
    }
    // How much more flux each coil gets for each A, because of iron near it
    for (const coil of this.coils) coil.added = 0;
    for (const { near } of this.pairs) for (const { iron, by, lift } of near) {
      if (by.kind !== 'coil') continue;
      iron.answers.forEach((row, i) => { for (let j = 0; j < row.length; j++) by.added -= MU0 * lift[0][i] * row[j] * lift[0][j]; });
    }
  }

  /** What the two make of each other, worked out for the place where they are now. */
  meet(pair, straight) {
    const { source, target, still } = pair;
    pair.near = [];
    if (target.kind !== 'iron') { pair.push = still ? null : this.pushOn(source, target, straight); return; }
    if (straight && source.kind === 'iron') {
      const [there, back] = this.bothWays(source, target);
      pair.near.push({ iron: target, by: source, ...there }, { iron: source, by: target, ...back });
      pair.push = still ? null : there;
      return;
    }
    const { push, ...near } = this.around(source, target, straight);
    pair.near.push({ iron: target, by: source, ...near });
    pair.push = still ? null : push ?? near;
    if (source.kind === 'iron') pair.near.push({ iron: source, by: target, ...this.around(target, source, straight) });
  }

  /**
   * Two on one axis: then only the distance counts, and a piece that goes to and fro passes the same
   * places again and again. So each place on a fine ruler is worked out once, and between four marks a
   * smooth curve is laid. That makes it several times faster.
   */
  fromTable(pair, along, same) {
    const { source, target } = pair;
    pair.tables ??= new Map();
    if (!pair.tables.has(same)) pair.tables.set(same, new Map());
    const table = pair.tables.get(same);
    if (table.size > 4000) table.clear();
    const x = along / MARK;
    const first = Math.floor(x) - 1;
    const t = x - first - 1;
    const marks = [0, 1, 2, 3].map((k) => {
      const n = first + k;
      if (!table.has(n)) {
        const [at, axis, e] = [target.at, target.axis, target.e];
        target.at = source.at.map((v, i) => v + n * MARK * source.axis[i]);
        target.axis = source.axis.map((v) => v * same);
        target.e = target.across();
        this.meet(pair, true);
        table.set(n, flat(pair));
        Object.assign(target, { at, axis, e });
      }
      return table.get(n);
    });
    // Lagrange: the one curve of third degree through four marks
    const w = [(-t * (t - 1) * (t - 2)) / 6, ((t + 1) * (t - 1) * (t - 2)) / 2, (-(t + 1) * t * (t - 2)) / 2, ((t + 1) * t * (t - 1)) / 6];
    // All numbers of a place lie in one long row, or adding them up would take longer than working them out
    if (!pair.views?.has(same)) (pair.views ??= new Map()).set(same, viewOf(pair));
    const { row, near, push } = pair.views.get(same);
    const [a, b, c, d] = marks;
    for (let i = 0; i < row.length; i++) row[i] = w[0] * a[i] + w[1] * b[i] + w[2] * c[i] + w[3] * d[i];
    Object.assign(pair, { near, push });
  }

  /**
   * The same for something that turns on a fixed axis: there only the angle counts. All it needs is worked
   * out once for every degree of one turn. round: { angle: rad }, or null while the coils themselves move.
   */
  fromRound(pair) {
    const { source, target } = pair;
    const x = (this.round.angle / 2 / Math.PI) * DEGREES;
    if (pair.round === this.round && pair.degree === x) return;
    if (pair.round !== this.round) Object.assign(pair, { round: this.round, places: new Array(DEGREES), near: [], rows: null, pose: null });
    pair.degree = x;
    const { places } = pair;
    const first = Math.floor(x) - 1;
    const t = x - first - 1;
    const marks = [0, 1, 2, 3].map((k) => {
      const n = (((first + k) % DEGREES) + DEGREES) % DEGREES;
      if (!places[n]) {
        const undo = this.round.turn((2 * Math.PI * (first + k - x)) / DEGREES, [source, target]);
        const rows = this.pushOn(source, target, false);
        undo();
        places[n] = Float64Array.from(rows.flat().flatMap((r) => [...r]));
      }
      return places[n];
    });
    const w = [(-t * (t - 1) * (t - 2)) / 6, ((t + 1) * (t - 1) * (t - 2)) / 2, (-(t + 1) * t * (t - 2)) / 2, ((t + 1) * t * (t - 1)) / 6];
    const [a, b, c, d] = marks;
    if (!pair.rows) {
      pair.rows = new Float64Array(a.length);
      pair.push = Array.from({ length: source.columns }, (_, k) => target.faces.map((__, f) => pair.rows.subarray(6 * (k * target.faces.length + f), 6 * (k * target.faces.length + f + 1))));
    }
    const { rows } = pair;
    for (let i = 0; i < rows.length; i++) rows[i] = w[0] * a[i] + w[1] * b[i] + w[2] * c[i] + w[3] * d[i];
  }

  charge(iron) {
    const { around, side } = iron;
    around.fill(0);
    side.fill(0);
    for (const pair of this.pairs) for (const { iron: mine, by, lift, wide } of pair.near) {
      if (mine !== iron) continue;
      for (let k = 0; k < by.columns; k++) {
        const m = by.strength[k];
        if (!m) continue;
        const column = lift[k];
        for (let i = 0; i < around.length; i++) around[i] += column[i] * m;
        if (!wide) continue;
        side[0] += wide[k][0] * m;
        side[1] += wide[k][1] * m;
      }
    }
    answer(iron);
    for (let i = 0; i < 2; i++) side[i] = Math.max(-iron.full, Math.min(iron.full, side[i] * iron.sideways));
  }

  /** Step 2: how much charge each ring of iron has now. */
  magnetise(rounds = ROUNDS) {
    const { iron } = this;
    const old = iron.map((i) => i.strength.slice());
    const last = iron.map((i) => new Float64Array(i.strength.length));
    let stride = 1;
    for (let round = 0; round < rounds; round++) {
      for (const i of iron) this.charge(i);
      if (iron.length < 2) break;
      // Two pieces that almost touch charge each other up, a bit more in every round. How the change itself
      // changes tells how far that will go, so jump there (Aitken's way, for many numbers at once)
      let [size, change, meets, grows] = [0, 0, 0, 0];
      iron.forEach((i, n) => i.strength.forEach((q, k) => {
        const [r, before] = [q - old[n][k], last[n][k]];
        size += q * q;
        change += r * r;
        meets += before * (r - before);
        grows += (r - before) ** 2;
      }));
      if (change < 1e-6 * size) break;
      stride = round && grows > 0 ? Math.max(0.5, Math.min(30, (-stride * meets) / grows)) : 1;
      iron.forEach((i, n) => i.strength.forEach((q, k) => {
        const r = q - old[n][k];
        last[n][k] = r;
        i.strength[k] = old[n][k] += stride * r;
      }));
    }
    for (const coil of this.coils) coil.linked = 0;
    for (const { near } of this.pairs) for (const { iron, by, lift } of near) {
      if (by.kind === 'coil') iron.strength.forEach((q, i) => { by.linked -= MU0 * q * lift[0][i]; });
    }
  }

  /** Begin anew: no current, and the iron already as the magnets make it. */
  reset() {
    for (const m of this.list) { m.force = [0, 0, 0]; m.torque = [0, 0, 0]; }
    for (const c of this.coils) { c.amps = c.back = c.heat = c.volts = 0; c.strength[0] = 0; }
    for (const i of this.iron) i.strength.fill(0);
    this.look();
    this.magnetise(40);
    for (const c of this.coils) c.flux = c.linked;
  }

  /**
   * One step of dt. Before it: at, axis, speed and turning of each one. A coil gets its current from
   * its "volts", or a circuit says it: coil.driven = A.
   */
  update(dt) {
    this.look();
    this.magnetise();
    this.pull();
    // Step 4. The flux of a coil is what counts: it changes only as fast as the voltage lets it
    for (const c of this.coils) {
      const before = c.amps;
      const old = c.flux;
      if (c.driven === null) {
        const now = (old + dt * (c.volts - c.moves) - c.linked + c.added * before) / (c.air + c.added + dt * c.ohms);
        c.flux = old + dt * (c.volts - c.moves - c.ohms * now);
        c.amps = now;
      } else c.amps = c.driven;
      c.strength[0] = c.amps;
      c.before = before;
    }
    this.magnetise();
    for (const c of this.coils) {
      if (c.driven !== null) { // what the circuit must feel, besides a coil that lies still
        const flux = c.air * c.amps + c.linked;
        c.back = c.moves + (flux - c.flux) / dt - ((c.air + c.added) * (c.amps - c.before)) / dt;
        c.flux = flux;
      } else c.back = c.volts - c.ohms * c.amps - ((c.air + c.added) * (c.amps - c.before)) / dt;
      c.heat = c.driven === null || c.warms === null ? c.amps * c.amps * c.ohms : c.warms;
    }
    this.pull();
  }

  /** Step 3: all forces. Also the voltage that moving magnets make in the coils (coil.moves). */
  pull() {
    for (const m of this.list) { m.force.fill(0); m.torque.fill(0); }
    for (const c of this.coils) c.moves = 0;
    for (const pair of this.pairs) {
      const { source, target, push } = pair;
      if (!push) continue;
      const sum = [0, 0, 0, 0, 0, 0];
      const one = [0, 0, 0, 0, 0, 0];
      for (let k = 0; k < source.columns; k++) {
        one.fill(0);
        if (push.along) {
          let along = 0;
          for (let f = 0; f < push.along[k].length; f++) along += chargeOf(target, f) * push.along[k][f];
          for (let i = 0; i < 3; i++) one[i] = MU0 * along * target.axis[i];
        } else for (let f = 0; f < push[k].length; f++) {
          const q = MU0 * chargeOf(target, f);
          for (let i = 0; i < 6; i++) one[i] += q * push[k][f][i];
        }
        for (let i = 0; i < 6; i++) sum[i] += source.strength[k] * one[i];
        // The same numbers say how much voltage the movement makes: what goes in as electricity comes out as work
        if (source.kind === 'coil' && target.kind === 'magnet') source.moves += rate(source, target, one, 1);
      }
      if (target.kind === 'coil') { // a coil in the field of another coil
        for (const c of [source, target]) if (c.strength[0]) c.moves += rate(source, target, sum, 1 / c.strength[0]);
      }
      for (let i = 0; i < 3; i++) { pair.force[i] = sum[i]; pair.torque[i] = sum[i + 3]; }
      const arm = [0, 1, 2].map((i) => target.at[i] - source.at[i]);
      const turn = cross(arm, pair.force);
      for (let i = 0; i < 3; i++) {
        target.force[i] += sum[i];
        target.torque[i] += sum[i + 3];
        source.force[i] -= sum[i];
        source.torque[i] -= sum[i + 3] + turn[i];
      }
    }
    // All of them are round, so nothing can make them spin around their own axis. What is left of that is only
    // the rounding of our sums, and it would drive a false perpetual motion machine.
    for (const { torque, axis, loops } of this.list) {
      if (loops) continue;
      const spin = dot(torque, axis);
      for (let i = 0; i < 3; i++) torque[i] -= spin * axis[i];
    }
  }
}

/** Work per second of a force (f, about the target's middle) on the target, seen from the source. */
function rate(source, target, f, times) {
  let sum = 0;
  const arm = [0, 1, 2].map((i) => target.at[i] - source.at[i]);
  const carried = cross(source.turning, arm);
  for (let i = 0; i < 3; i++) sum += f[i] * (target.speed[i] - source.speed[i] - carried[i]) + f[i + 3] * (target.turning[i] - source.turning[i]);
  return sum * times;
}

/**
 * From one to the other. A knock drives a piece a bit into the other for one or two steps, and the pull would
 * be nonsense there. So if they stand end to end, they never count as nearer than their skin.
 */
function apart(source, target) {
  const d = [0, 1, 2].map((i) => target.at[i] - source.at[i]);
  const touch = (source.length + target.length) / 2;
  const along = dot(d, source.axis);
  if (Math.abs(along) > touch + SKIN || Math.abs(along) < touch - 5e-4 || Math.abs(dot(source.axis, target.axis)) < 0.99) return d;
  const out = Math.hypot(d[0] - along * source.axis[0], d[1] - along * source.axis[1], d[2] - along * source.axis[2]);
  if (out > source.radius + target.radius || out + target.radius <= source.inner || out + source.radius <= target.inner) return d;
  const more = Math.sign(along) * (touch + SKIN) - along;
  return d.map((v, i) => v + more * source.axis[i]);
}

/** Side by side, one almost touches a small spot of the other. That spot needs a closer look. */
function beside(a, b) {
  const d = [0, 1, 2].map((i) => b.at[i] - a.at[i]);
  const along = dot(d, a.axis);
  const out = Math.hypot(d[0] - along * a.axis[0], d[1] - along * a.axis[1], d[2] - along * a.axis[2]);
  return out > 0.7 * (a.radius + b.radius) && out < 1.5 * (a.radius + b.radius) && Math.abs(along) < a.length / 2 + b.length / 2 + b.radius;
}

/** All numbers of a pair on one axis in one long row, and the other way round: the pair, looking at such a row. */
const lists = (pair) => [...pair.near.map((n) => n.lift), pair.push.along];
function flat(pair) {
  const rows = lists(pair).flat();
  const row = new Float64Array(rows.reduce((n, r) => n + r.length, 0));
  rows.reduce((n, r) => { row.set(r, n); return n + r.length; }, 0);
  return row;
}
function viewOf(pair) {
  const row = flat(pair);
  let from = 0;
  const views = lists(pair).map((list) => list.map((r) => row.subarray(from, from += r.length)));
  return { row, near: pair.near.map(({ iron, by }, i) => ({ iron, by, lift: views[i] })), push: { along: views.at(-1) } };
}

/** "Magnetic charge" of a face: in A/m, or for a ring of iron in A·m. */
function chargeOf(target, face) {
  const { strength, kind, side, spec, length } = target;
  if (kind === 'iron') return face < strength.length ? strength[face] : side[face - strength.length];
  return (face ? 1 : -1) * (kind === 'coil' ? (strength[0] * spec.turns) / length : strength[0]);
}

/** Which charge gathers on each ring. Where the iron is full, no more can go through than that. */
function answer({ answers, around, strength, waists, stiff, most }) {
  const n = around.length;
  const charge = (potential) => { for (let i = 0; i < n; i++) { const row = answers[i]; let sum = 0; for (let j = 0; j < n; j++) sum += row[j] * potential[j]; strength[i] = sum; } };
  charge(around);
  const through = () => waists.map((above) => { let sum = 0; for (let i = 0; i < n; i++) if (above[i]) sum += strength[i]; return sum; });
  const first = through();
  let flux = first;
  const full = new Map();
  for (let round = 0; round < waists.length; round++) {
    let more = false;
    flux.forEach((f, w) => { if (!full.has(w) && Math.abs(f) > most * 1.0001) { full.set(w, Math.sign(f) * most); more = true; } });
    if (!more) return;
    // It takes extra effort to get through a full place: just so much that the flux there is "most"
    const list = [...full.keys()];
    const inverse = invert(list.map((a) => list.map((b) => stiff[a][b])));
    const effort = inverse.map((row) => row.reduce((sum, v, i) => sum + v * (full.get(list[i]) - first[list[i]]), 0));
    const potential = Array.from(around);
    list.forEach((w, k) => waists[w].forEach((above, i) => { if (above) potential[i] += effort[k]; }));
    charge(potential);
    flux = through();
  }
}
