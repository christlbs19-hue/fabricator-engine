// touch.js — which pieces touch each other, and where.
//
// WHY by trying points: the pieces can have any shape, and there is no exact answer for "touch"
// anyway: a servo sits in its hole with a bit of space around it. So we lay points on the
// surface of one piece and measure how far the other one is.

import { add, cross, dot, length, sub, unit } from '../model/vec.js';
import { spotIn, spotOf } from '../library/place.js';
import { distanceTo } from '../library/solids.js';
import { holesOf, pinsOf } from './pieces.js';

export const NEAR = 0.25;   // mm: closer than this counts as touching. "Make room" leaves 0.2 mm
const DEEP = 0.4;           // mm: further inside each other than this is a mistake in the model
const MOST_POINTS = 400;    // kept per contact; more adds nothing

const boxesNear = (a, b, by) => [0, 1, 2].every((i) => a.min[i] - by <= b.max[i] && b.min[i] - by <= a.max[i]);
const inside = (box, p, by) => p.every((v, i) => v >= box.min[i] - by && v <= box.max[i] + by);

/** Points on a triangle, each with the area it stands for. */
function onTriangle(corners, apart, use) {
  // Lay rows along the longest side
  const sides = corners.map((c, i) => length(sub(corners[(i + 1) % 3], c)));
  const first = sides.indexOf(Math.max(...sides));
  const [a, b, c] = [0, 1, 2].map((i) => corners[(first + i) % 3]);
  const along = sub(b, a);
  const area = length(cross(along, sub(c, a))) / 2;
  if (area < 1e-6) return;
  const rows = Math.ceil((2 * area) / sides[first] / apart);
  for (let r = 0; r < rows; r++) {
    const f = (r + 0.5) / rows;
    const count = Math.ceil((sides[first] * (1 - f)) / apart);
    const share = (area * 2 * (1 - f)) / rows / count;
    const start = add(a, sub(c, a), f);
    for (let k = 0; k < count; k++) use(add(start, along, ((1 - f) * (k + 0.5)) / count), share);
  }
}

const cornersOf = ({ vertices: v, triangles }, t) => [0, 1, 2].map((k) => [0, 1, 2].map((i) => v[3 * triangles[t + k] + i]));

/** Points on the surface of simple solids, in the part's own directions. near(p): is this one worth a closer look? */
function onSolid(solid, apart, near, wanted) {
  const use = (p, area) => { if (near(p)) wanted(p, area); };
  const patch = (o, u, v, lu, lv) => {
    const [nu, nv] = [Math.max(1, Math.ceil(lu / apart)), Math.max(1, Math.ceil(lv / apart))];
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) use(add(add(o, u, (lu * (i + 0.5)) / nu), v, (lv * (j + 0.5)) / nv), (lu * lv) / nu / nv);
  };
  const X = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  if (solid.kind === 'box') {
    const size = sub(solid.max, solid.min);
    for (let i = 0; i < 3; i++) {
      const [j, k] = [(i + 1) % 3, (i + 2) % 3];
      for (const side of [solid.min[i], solid.max[i]]) patch(solid.min.map((v, n) => (n === i ? side : v)), X[j], X[k], size[j], size[k]);
    }
    return;
  }
  if (solid.kind === 'ball') {
    const count = Math.ceil((Math.PI * solid.d ** 2) / apart ** 2);
    for (let n = 0; n < count; n++) { // evenly, along a spiral
      const z = 1 - (2 * n + 1) / count;
      const [r, a] = [Math.sqrt(1 - z * z), n * 2.399963];
      use(add(solid.at, [r * Math.cos(a), r * Math.sin(a), z], solid.d / 2), (Math.PI * solid.d ** 2) / count);
    }
    return;
  }
  const axis = solid.kind === 'rod' ? unit(solid.axis) : [0, 0, 1];
  const from = solid.kind === 'rod' ? solid.from : [0, 0, solid.from];
  const u = unit(cross(axis, Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const v = cross(axis, u);
  const wall = (d) => {
    const [turns, rows] = [Math.max(8, Math.ceil((Math.PI * d) / apart)), Math.max(1, Math.ceil(solid.length / apart))];
    for (let i = 0; i < turns; i++) for (let j = 0; j < rows; j++) {
      const a = (2 * Math.PI * (i + 0.5)) / turns;
      use(add(add(add(from, u, (d / 2) * Math.cos(a)), v, (d / 2) * Math.sin(a)), axis, (solid.length * (j + 0.5)) / rows), (Math.PI * d * solid.length) / turns / rows);
    }
  };
  if (solid.kind === 'ring') {
    wall(solid.d);
    solid.outline.forEach((p, i) => {
      const q = solid.outline[(i + 1) % solid.outline.length];
      const far = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (far > 1e-9) patch([p[0], p[1], solid.from], [(q[0] - p[0]) / far, (q[1] - p[1]) / far, 0], [0, 0, 1], far, solid.length);
    });
    const least = Math.min(...solid.outline.map(([x, y]) => Math.hypot(x, y)));
    const step = Math.min(apart, 1);
    for (let r = least + step / 2; r < solid.d / 2; r += step) {
      const turns = Math.ceil((2 * Math.PI * r) / apart);
      for (let i = 0; i < turns; i++) for (const z of [solid.from, solid.from + solid.length]) {
        const p = [r * Math.cos((2 * Math.PI * i) / turns), r * Math.sin((2 * Math.PI * i) / turns), z];
        if (near(p) && distanceTo(solid, p) < 1e-9) wanted(p, (2 * Math.PI * r * step) / turns);
      }
    }
    return;
  }
  if (solid.bore) wall(solid.bore);
  if (solid.kind === 'rod') {
    wall(solid.d);
    const rings = Math.max(1, Math.ceil((solid.d - solid.bore) / 2 / apart));
    for (let k = 0; k < rings; k++) {
      const [inner, outer] = [k, k + 1].map((n) => solid.bore / 2 + ((solid.d - solid.bore) / 2) * (n / rings));
      const r = (inner + outer) / 2;
      const turns = Math.max(6, Math.ceil((2 * Math.PI * r) / apart));
      for (let i = 0; i < turns; i++) for (const end of [0, solid.length]) {
        const a = (2 * Math.PI * (i + 0.5)) / turns;
        use(add(add(add(from, u, r * Math.cos(a)), v, r * Math.sin(a)), axis, end), (Math.PI * (outer ** 2 - inner ** 2)) / turns);
      }
    }
    return;
  }
  // An outline: its walls, and a fan from the middle for top and bottom
  const { outline, length: high } = solid;
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const far = Math.hypot(dx, dy);
    if (far > 1e-9) patch([p[0], p[1], solid.from], [dx / far, dy / far, 0], [0, 0, 1], far, high);
    for (const z of [solid.from, solid.from + high]) onTriangle([[0, 0, z], [p[0], p[1], z], [q[0], q[1], z]], apart, (s, area) => { if (Math.hypot(s[0], s[1]) > solid.bore / 2) use(s, area); });
  });
}

/** For a mesh: a quick way to ask how far its surface is from a point, up to about "reach". */
function surfaceOf({ vertices, triangles }, box, reach) {
  const size = Math.max(1, Math.hypot(...box.max.map((v, i) => v - box.min[i])) / 40);
  const cells = new Map();
  const key = (x, y, z) => `${x},${y},${z}`;
  const mesh = { vertices, triangles };
  for (let t = 0; t < triangles.length; t += 3) {
    const corners = cornersOf(mesh, t);
    const [low, high] = [Math.min, Math.max].map((pick, m) => [0, 1, 2].map((i) => Math.floor((pick(...corners.map((c) => c[i])) + (m ? reach : -reach)) / size)));
    const from = low.map((v, i) => Math.max(v, Math.floor((box.min[i] - reach) / size)));
    const to = high.map((v, i) => Math.min(v, Math.floor((box.max[i] + reach) / size)));
    for (let x = from[0]; x <= to[0]; x++) for (let y = from[1]; y <= to[1]; y++) for (let z = from[2]; z <= to[2]; z++) {
      const k = key(x, y, z);
      if (cells.has(k)) cells.get(k).push(corners); else cells.set(k, [corners]);
    }
  }
  return (p) => {
    let best = Infinity;
    for (const corners of cells.get(key(...p.map((v) => Math.floor(v / size)))) ?? []) best = Math.min(best, toTriangle(corners, p));
    return best;
  };
}

function toTriangle([a, b, c], p) {
  const n = cross(sub(b, a), sub(c, a));
  const flat = length(n);
  if (flat > 1e-12) {
    const ap = sub(p, a);
    const high = dot(ap, n) / flat;
    if ([[a, b], [b, c], [c, a]].every(([s, e]) => dot(cross(sub(e, s), sub(p, s)), n) >= 0)) return Math.abs(high);
  }
  return Math.min(...[[a, b], [b, c], [c, a]].map(([s, e]) => {
    const d = sub(e, s);
    const t = Math.min(1, Math.max(0, dot(sub(p, s), d) / (dot(d, d) || 1)));
    return length(sub(p, add(s, d, t)));
  }));
}

/** Points of the surface of one piece that lie close to the other: { p, area, d }. */
function closePoints(piece, other, apart) {
  const found = [];
  const far = other.mesh
    ? surfaceOf(other.mesh, piece.box, NEAR)
    : (p) => { const q = spotIn(other.place, p); return Math.min(...other.solids.map((s) => distanceTo(s, q))); };
  const test = (p, area) => {
    if (!inside(other.box, p, NEAR)) return;
    const d = far(p);
    if (d < NEAR) found.push({ p, area, d });
  };
  if (piece.mesh) {
    for (let t = 0; t < piece.mesh.triangles.length; t += 3) {
      const corners = cornersOf(piece.mesh, t);
      const box = { min: [0, 1, 2].map((i) => Math.min(...corners.map((c) => c[i]))), max: [0, 1, 2].map((i) => Math.max(...corners.map((c) => c[i]))) };
      if (boxesNear(box, other.box, NEAR)) onTriangle(corners, apart, test);
    }
  } else {
    for (const solid of piece.solids) {
      onSolid(solid, apart, (q) => inside(other.box, spotOf(piece.place, q), NEAR), (q, area) => {
        // Not where another solid of the same part covers it
        if (piece.solids.some((s) => s !== solid && distanceTo(s, q) < -0.01)) return;
        test(spotOf(piece.place, q), area);
      });
    }
  }
  return found;
}

const smallest = ({ min, max }) => Math.min(...max.map((v, i) => v - min[i]));

/** Do these two touch? Returns null or { area, points, areas, deep }: deep = how far they are in each other. */
export function touching(a, b) {
  if (!boxesNear(a.box, b.box, NEAR)) return null;
  // Points on the piece with the finer shape, against the other one. Own parts can only be asked
  // for their surface, so for them we do both ways.
  const apart = Math.min(2.5, Math.max(0.4, Math.min(smallest(a.box), smallest(b.box)) / 6));
  const ways = [[a, b], [b, a]].map(([x, y]) => closePoints(x, y, apart)).filter((list) => list.length);
  if (!ways.length) return null;
  const sum = (list) => list.filter((s) => s.d > -NEAR).reduce((s, x) => s + x.area, 0);
  const best = ways.sort((x, y) => sum(y) - sum(x))[0];
  const deep = Math.max(0, ...ways.flat().map((s) => -s.d));
  const step = Math.ceil(best.length / MOST_POINTS);
  const kept = best.filter((_, i) => i % step === 0);
  const area = sum(best);
  if (area < 0.2 && deep < DEEP) return null; // only a corner comes near
  return { area, points: kept.map((s) => s.p), areas: kept.map((s) => s.area * step), deep: deep > DEEP ? deep : 0 };
}

/**
 * Something round in a hole: { axis, at, space (hole minus pin, in mm), d, length } or null.
 * a holds the pin.
 */
export function pinInHole(a, b) {
  let best = null;
  for (const pin of pinsOf(a)) {
    for (const hole of holesOf(b)) {
      const along = dot(pin.axis, hole.axis);
      if (Math.abs(along) < 0.9998) continue;
      const between = sub(hole.at, pin.at);
      const out = length(add(between, pin.axis, -dot(between, pin.axis)));
      const space = hole.d - pin.d;
      if (space < -0.6 || space > 1.2 || out > Math.max(0.15, space / 2 + 0.05)) continue;
      const ends = [hole.from, hole.to].map((t) => dot(between, pin.axis) + t * along);
      const [from, to] = [Math.max(pin.from, Math.min(...ends)), Math.min(pin.to, Math.max(...ends))];
      if (to - from < 0.5) continue;
      if (!best || to - from > best.length) best = { axis: pin.axis, at: add(pin.at, pin.axis, (from + to) / 2), space, d: pin.d, length: to - from };
    }
  }
  return best;
}
