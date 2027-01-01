// touch.js — which pieces touch each other, and where.
//
// WHY by trying points: the pieces can have any shape, and there is no exact answer for "touch"
// anyway: a servo sits in its hole with a bit of space around it. So we lay points on the
// surface of one piece and measure how far the other one is.

import { add, cross, dot, length, sub, unit } from '../model/vec.js';
import { spotIn, spotOf } from '../library/place.js';
import { distanceTo, limitsOf } from '../library/solids.js';
import { holesOf, pinsOf } from './pieces.js';

export const NEAR = 0.25;   // mm: closer than this counts as touching. "Make room" leaves 0.2 mm
const DEEP = 0.4;           // mm: further inside each other than this is a mistake in the model
const MOST_POINTS = 400;    // kept per contact; more adds nothing

const boxesNear = (a, b, by) => [0, 1, 2].every((i) => a.min[i] - by <= b.max[i] && b.min[i] - by <= a.max[i]);
const inside = ({ min, max }, p, by) => p[0] >= min[0] - by && p[0] <= max[0] + by && p[1] >= min[1] - by && p[1] <= max[1] + by && p[2] >= min[2] - by && p[2] <= max[2] + by;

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
  if (solid.hole) { // its walls, outside and in the hole, and both ends
    for (const loop of [outline, solid.hole]) loop.forEach((p, i) => {
      const q = loop[(i + 1) % loop.length];
      const far = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (far > 1e-9) patch([p[0], p[1], solid.from], [(q[0] - p[0]) / far, (q[1] - p[1]) / far, 0], [0, 0, 1], far, high);
    });
    const { min, max } = limitsOf(solid);
    const [nx, ny] = [0, 1].map((i) => Math.ceil((max[i] - min[i]) / Math.min(apart, 0.5 * (max[0] - Math.max(...solid.hole.map((p) => p[0]))))));
    const [dx, dy] = [(max[0] - min[0]) / nx, (max[1] - min[1]) / ny];
    for (let i = 0; i < nx; i++) for (let k = 0; k < ny; k++) for (const z of [solid.from, solid.from + high]) {
      const p = [min[0] + (i + 0.5) * dx, min[1] + (k + 0.5) * dy, z];
      if (near(p) && distanceTo(solid, p) < 1e-9) wanted(p, dx * dy);
    }
    return;
  }
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const far = Math.hypot(dx, dy);
    if (far > 1e-9) patch([p[0], p[1], solid.from], [dx / far, dy / far, 0], [0, 0, 1], far, high);
    for (const z of [solid.from, solid.from + high]) onTriangle([[0, 0, z], [p[0], p[1], z], [q[0], q[1], z]], apart, (s, area) => { if (Math.hypot(s[0], s[1]) > solid.bore / 2) use(s, area); });
  });
}

/**
 * For a mesh: a quick way to ask how far its surface is from a point. Further away than "reach" it
 * only says: Infinity. Plain numbers instead of vectors here: this runs a million times for a gearbox.
 */
function surfaceOf({ vertices, triangles }, box, reach) {
  const size = Math.max(1, Math.hypot(...box.max.map((v, i) => v - box.min[i])) / 40);
  const [least, most] = [box.min.map((v) => Math.floor((v - reach) / size)), box.max.map((v) => Math.floor((v + reach) / size))];
  const [nx, ny] = [0, 1].map((i) => most[i] - least[i] + 1);
  const cells = new Map();
  const mesh = { vertices, triangles };
  for (let t = 0; t < triangles.length; t += 3) {
    const corners = cornersOf(mesh, t);
    const [from, to] = [Math.min, Math.max].map((pick, m) => [0, 1, 2].map((i) => {
      const cell = Math.floor((pick(corners[0][i], corners[1][i], corners[2][i]) + (m ? reach : -reach)) / size);
      return (m ? Math.min(cell, most[i]) : Math.max(cell, least[i])) - least[i];
    }));
    if (from.some((v, i) => v > to[i])) continue;
    const triangle = flatten(corners);
    for (let z = from[2]; z <= to[2]; z++) for (let y = from[1]; y <= to[1]; y++) for (let x = from[0]; x <= to[0]; x++) {
      const k = (z * ny + y) * nx + x;
      const list = cells.get(k);
      if (list) list.push(triangle); else cells.set(k, [triangle]);
    }
  }
  return ([px, py, pz]) => {
    const [x, y, z] = [Math.floor(px / size) - least[0], Math.floor(py / size) - least[1], Math.floor(pz / size) - least[2]];
    if (x < 0 || y < 0 || x >= nx || y >= ny) return Infinity;
    let best = reach * reach;
    let near = false;
    for (const triangle of cells.get((z * ny + y) * nx + x) ?? []) {
      const d = toTriangle(triangle, px, py, pz, best);
      if (d < best) { best = d; near = true; }
    }
    return near ? Math.sqrt(best) : Infinity;
  };
}

/** Its three corners, then its direction (length 1, or 0 if it is only a line) and how far along that it lies. */
function flatten([a, b, c]) {
  const n = cross(sub(b, a), sub(c, a));
  const long = length(n);
  const out = long > 1e-12 ? n.map((v) => v / long) : [0, 0, 0];
  return Float64Array.of(...a, ...b, ...c, ...out, dot(a, out));
}

/** How far, squared; or anything larger than "best" if it is further than that. */
function toTriangle(t, x, y, z, best) {
  const [nx, ny, nz] = [t[9], t[10], t[11]];
  const flat = nx !== 0 || ny !== 0 || nz !== 0;
  const high = x * nx + y * ny + z * nz - t[12];
  if (flat && high * high >= best) return Infinity;
  let inside = flat;
  let least = Infinity;
  for (let i = 0; i < 9; i += 3) {
    const j = i === 6 ? 0 : i + 3;
    const [dx, dy, dz] = [t[j] - t[i], t[j + 1] - t[i + 1], t[j + 2] - t[i + 2]];
    const [qx, qy, qz] = [x - t[i], y - t[i + 1], z - t[i + 2]];
    if (inside && (dy * qz - dz * qy) * nx + (dz * qx - dx * qz) * ny + (dx * qy - dy * qx) * nz < 0) inside = false;
    const f = Math.min(1, Math.max(0, (qx * dx + qy * dy + qz * dz) / (dx * dx + dy * dy + dz * dz || 1)));
    const [ex, ey, ez] = [qx - f * dx, qy - f * dy, qz - f * dz];
    least = Math.min(least, ex * ex + ey * ey + ez * ez);
  }
  return inside ? high * high : least;
}

/** For any point of the room: how far it is from this piece (less than 0: inside; Infinity: further than reach). */
const farFrom = (other, box, reach = NEAR) => (other.mesh
  ? surfaceOf(other.mesh, box, reach)
  : (p) => { const q = spotIn(other.place, p); return Math.min(...other.solids.map((s) => distanceTo(s, q))); });

/** Points of the surface of one piece that lie close to the other: { p, area, d }. */
function closePoints(piece, other, apart) {
  const found = [];
  const far = farFrom(other, piece.box);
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

const AT_END = 0.15; // mm: closer to its last turn than this, a spring is held by it
/** Half a spring and something else: only what lies against its end counts, not the tube around it. Like touching(). */
export function atSpringEnd(half, other) {
  if (!boxesNear(half.box, other.box, AT_END)) return null;
  const { d, wire, length: long } = half.card.spring;
  const far = farFrom(other, half.box, AT_END);
  const points = Array.from({ length: 16 }, (_, k) => {
    const a = (Math.PI * k) / 8;
    return spotOf(half.place, [((d - wire) / 2) * Math.cos(a), ((d - wire) / 2) * Math.sin(a), half.half === 'still' ? 0 : long]);
  }).filter((p) => Math.abs(far(p)) < AT_END);
  if (points.length < 8) return null;
  const each = (Math.PI * (d - wire) * wire) / 16;
  return { area: each * points.length, points, areas: points.map(() => each), deep: 0 };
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
      // A gear hangs on any axle through it, also a much thinner one. It wobbles then, but it doesn't fall
      const wide = b.card?.gear ? Math.max(1.2, 0.7 * hole.d) : 1.2;
      if (space < -0.6 || space > wide || out > Math.max(0.15, space / 2 + 0.05)) continue;
      const ends = [hole.from, hole.to].map((t) => dot(between, pin.axis) + t * along);
      const [from, to] = [Math.max(pin.from, Math.min(...ends)), Math.min(pin.to, Math.max(...ends))];
      if (to - from < Math.min(0.5, 0.3 * (pin.to - pin.from))) continue; // tiny things hold on to less
      if (!best || to - from > best.length) best = { axis: pin.axis, at: space > 1.2 ? add(hole.at, pin.axis, (from + to) / 2 - dot(between, pin.axis)) : add(pin.at, pin.axis, (from + to) / 2), space, d: pin.d, length: to - from };
    }
  }
  return best;
}
