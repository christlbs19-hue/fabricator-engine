// rays.js — looks along a straight line and says what is there first. The eyes of the sensors.
//
// WHY not with MuJoCo: there an own part has a smooth cover or some boxes (see collide.js). A
// sensor behind a window in your part would see the cover. Here we look at the real shapes.
//
// Inside, everything is in mm at the place where the machine was built, like in the record.

import { spotIn, wayIn, wayOf } from '../library/place.js';
import { distanceTo, limitsOf } from '../library/solids.js';
import { add, dot, sub, unit } from '../model/vec.js';

const EDGE = 1e-6;

/** Where a line enters a box: the distance, or Infinity. */
function boxAhead(min, max, from, way) {
  let [near, far] = [-Infinity, Infinity];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(way[i]) < 1e-12) { if (from[i] < min[i] || from[i] > max[i]) return Infinity; continue; }
    const [a, b] = [(min[i] - from[i]) / way[i], (max[i] - from[i]) / way[i]];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far && far > 0 ? Math.max(0, near) : Infinity;
}

/** Each returns { far, normal } or null. */
const HIT = {
  box({ min, max }, from, way) {
    let [near, side] = [0, null];
    let far = Infinity;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(way[i]) < 1e-12) { if (from[i] < min[i] || from[i] > max[i]) return null; continue; }
      const [a, b] = [(min[i] - from[i]) / way[i], (max[i] - from[i]) / way[i]];
      if (Math.min(a, b) > near) { near = Math.min(a, b); side = i; }
      far = Math.min(far, Math.max(a, b));
    }
    if (side === null || near > far) return null;
    return { far: near, normal: [0, 1, 2].map((i) => (i === side ? -Math.sign(way[i]) : 0)) };
  },
  ball({ at, d }, from, way) {
    const out = sub(from, at);
    const b = dot(out, way);
    const root = b * b - dot(out, out) + (d * d) / 4;
    const far = -b - Math.sqrt(root);
    return root >= 0 && far > EDGE ? { far, normal: unit(add(out, way, far)) } : null;
  },
  rod({ from: base, axis, d, length }, from, way) {
    const z = unit(axis);
    const out = sub(from, base);
    const [oz, wz] = [dot(out, z), dot(way, z)];
    let best = null;
    const [o, w] = [add(out, z, -oz), add(way, z, -wz)];
    const [a, b, c] = [dot(w, w), dot(o, w), dot(o, o) - (d * d) / 4];
    if (a > 1e-12) {
      const root = b * b - a * c;
      const far = (-b - Math.sqrt(root)) / a;
      const up = oz + wz * far;
      if (root >= 0 && far > EDGE && up > 0 && up < length) best = { far, normal: unit(add(o, w, far)) };
    }
    if (Math.abs(wz) > 1e-12) for (const [end, sign] of [[0, -1], [length, 1]]) {
      const far = (end - oz) / wz;
      const p = add(o, w, far);
      if (far > EDGE && dot(p, p) < (d * d) / 4 && (!best || far < best.far)) best = { far, normal: z.map((v) => v * sign) };
    }
    return best;
  },
  prism({ outline, from: low, length }, from, way) {
    let best = null;
    const inside = (x, y) => outline.reduce((is, [ax, ay], i) => { const [bx, by] = outline[(i + 1) % outline.length]; return (ay > y) !== (by > y) && x < ax + ((y - ay) * (bx - ax)) / (by - ay) ? !is : is; }, false);
    if (Math.abs(way[2]) > 1e-12) for (const [z, sign] of [[low, -1], [low + length, 1]]) {
      const far = (z - from[2]) / way[2];
      if (far > EDGE && (!best || far < best.far) && inside(from[0] + way[0] * far, from[1] + way[1] * far)) best = { far, normal: [0, 0, sign] };
    }
    outline.forEach(([ax, ay], i) => {
      const [bx, by] = outline[(i + 1) % outline.length];
      const [nx, ny] = [by - ay, ax - bx];
      const across = way[0] * nx + way[1] * ny;
      if (Math.abs(across) < 1e-12) return;
      const far = ((ax - from[0]) * nx + (ay - from[1]) * ny) / across;
      if (far <= EDGE || (best && far >= best.far)) return;
      const [x, y, z] = add(from, way, far);
      const t = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2);
      if (t >= 0 && t <= 1 && z >= low && z <= low + length) best = { far, normal: unit([nx, ny, 0]).map((v) => -Math.sign(across) * v) };
    });
    return best;
  },
};

/** A ring gear: its outside, the teeth inside, and the flat ends between them. */
HIT.ring = ({ outline, d, from: low, length }, from, way) => {
  const tall = { from: low, length };
  const outside = HIT.rod({ ...tall, from: [0, 0, low], axis: [0, 0, 1], d }, from, way);
  const hole = HIT.prism({ ...tall, outline }, from, way);
  const flat = (hit) => hit && Math.abs(hit.normal[2]) > 0.5;
  const free = (hit) => { // a flat end that isn't there, because it lies over the hole
    const [x, y] = add(from, way, hit.far);
    return distanceTo({ kind: 'prism', outline, from: low, length }, [x, y, low + length / 2]) < 0;
  };
  if (outside && !(flat(outside) && free(outside))) return outside;
  if (!outside && !hole) return null;
  // In through the hole: the teeth, seen from inside
  const start = outside ? add(from, way, outside.far + 1e-4) : from;
  const inner = HIT.prism({ ...tall, outline }, start, way);
  return inner && !flat(inner) ? { far: inner.far + (outside ? outside.far + 1e-4 : 0), normal: inner.normal } : null;
};

// ---- Own parts: triangles, sorted into boxes so that most are never looked at ----------------

const trees = new WeakMap(); // vertices → tree
function treeOf({ vertices, triangles }) {
  const known = trees.get(vertices);
  if (known) return known;
  const corner = (t, k, i) => vertices[3 * triangles[3 * t + k] + i];
  const middle = Array.from({ length: triangles.length / 3 }, (_, t) => [0, 1, 2].map((i) => (corner(t, 0, i) + corner(t, 1, i) + corner(t, 2, i)) / 3));
  const build = (list) => {
    const [min, max] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const t of list) for (let k = 0; k < 3; k++) for (let i = 0; i < 3; i++) { const v = corner(t, k, i); min[i] = Math.min(min[i], v); max[i] = Math.max(max[i], v); }
    if (list.length <= 6) return { min, max, list };
    const i = [0, 1, 2].reduce((a, b) => (max[b] - min[b] > max[a] - min[a] ? b : a));
    list.sort((a, b) => middle[a][i] - middle[b][i]);
    const half = list.length >> 1;
    return { min, max, halves: [build(list.slice(0, half)), build(list.slice(half))] };
  };
  const tree = build(middle.map((_, t) => t));
  trees.set(vertices, tree);
  return tree;
}

function meshAhead(mesh, from, way) {
  const { vertices: v, triangles } = mesh;
  let best = null;
  const visit = (node) => {
    if (boxAhead(node.min, node.max, from, way) >= (best?.far ?? Infinity)) return;
    if (node.halves) { node.halves.forEach(visit); return; }
    for (const t of node.list) {
      const [a, b, c] = [0, 1, 2].map((k) => 3 * triangles[3 * t + k]);
      const [e1, e2] = [[v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]], [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]]];
      const p = [way[1] * e2[2] - way[2] * e2[1], way[2] * e2[0] - way[0] * e2[2], way[0] * e2[1] - way[1] * e2[0]];
      const det = dot(e1, p);
      if (Math.abs(det) < 1e-12) continue;
      const o = [from[0] - v[a], from[1] - v[a + 1], from[2] - v[a + 2]];
      const x = dot(o, p) / det;
      const q = [o[1] * e1[2] - o[2] * e1[1], o[2] * e1[0] - o[0] * e1[2], o[0] * e1[1] - o[1] * e1[0]];
      const y = dot(way, q) / det;
      const far = dot(e2, q) / det;
      if (x < 0 || y < 0 || x + y > 1 || far < EDGE || far >= (best?.far ?? Infinity)) continue;
      const n = unit([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
      best = { far, normal: dot(n, way) > 0 ? n.map((k) => -k) : n };
    }
  };
  visit(treeOf(mesh));
  return best;
}

// ---- The whole scene ---------------------------------------------------------------------------

export class Rays {
  constructor(sim) {
    this.sim = sim;
    this.items = sim.assembled.pieces.map((piece) => {
      const { box: { min, max } } = piece;
      return { what: piece, body: sim.bodies.get(piece), centre: sim.built.mass.get(piece).centre, min, max, look: piece.mesh
        ? (from, way) => meshAhead(piece.mesh, from, way)
        : (from, way) => solidsAhead(piece, from, way) };
    });
    for (const thing of sim.settings.things ?? []) {
      if (!sim.things.has(thing.id)) continue;
      const half = thing.size.map((v) => v / 2);
      const solid = { box: { kind: 'box', min: half.map((v) => -v), max: half }, ball: { kind: 'ball', at: [0, 0, 0], d: thing.size[0] }, rod: { kind: 'rod', from: [0, 0, -half[2]], axis: [0, 0, 1], d: thing.size[0], length: thing.size[2] } }[thing.kind];
      this.items.push({ what: thing, body: sim.things.get(thing.id), centre: [0, 0, 0], ...limitsOf(solid), look: (from, way) => HIT[solid.kind](solid, from, way) });
    }
  }

  /**
   * from: a point in the room, m; way: a direction of length 1. skip: a piece not to look at.
   * Returns { metres, what, normal } of what is there first: a piece, a thing or 'floor'. Or null.
   */
  look(from, way, { most = 10, skip = null } = {}) {
    const { xpos, xmat } = this.sim.data;
    let best = null;
    if (way[2] < -1e-9 && from[2] > 0) best = { metres: -from[2] / way[2], what: 'floor', normal: [0, 0, 1] };
    if (best && best.metres > most) best = null;
    for (const { what, body, centre, min, max, look } of this.items) {
      if (what === skip) continue;
      const m = (i, k) => xmat[9 * body + 3 * i + k];
      const [x, y, z] = [0, 1, 2].map((i) => from[i] - xpos[3 * body + i]);
      const local = [0, 1, 2].map((k) => (m(0, k) * x + m(1, k) * y + m(2, k) * z) * 1000 + centre[k]);
      const turned = [0, 1, 2].map((k) => m(0, k) * way[0] + m(1, k) * way[1] + m(2, k) * way[2]);
      if (boxAhead(min, max, local, turned) > (best?.metres ?? most) * 1000) continue;
      const hit = look(local, turned);
      if (!hit || hit.far / 1000 >= (best?.metres ?? most)) continue;
      best = { metres: hit.far / 1000, what, normal: [0, 1, 2].map((i) => m(i, 0) * hit.normal[0] + m(i, 1) * hit.normal[1] + m(i, 2) * hit.normal[2]) };
    }
    return best;
  }
}

function solidsAhead({ solids, place }, from, way) {
  const [f, w] = [spotIn(place, from), wayIn(place, way)];
  let best = null;
  for (const solid of solids) { const hit = HIT[solid.kind](solid, f, w); if (hit && (!best || hit.far < best.far)) best = hit; }
  return best && { far: best.far, normal: wayOf(place, best.normal) };
}
