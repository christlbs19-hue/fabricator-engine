// ownMagnet.js — a shape of your own as a magnet or a piece of iron.
//
// The part has magnet: { kind: 'magnet' or 'iron', grade: as in GRADES, way: where its north side looks }.
//
// The physics (machine/magnets.js) knows round rods only. So a shape becomes rods side by side, each with
// as much material as the shape has there. A round part is exactly one rod. For other shapes that is an
// estimate: right from some distance, less so right at a corner. Iron is always one rod along the way that
// is roundest seen from its end, because pieces of iron that touch would need a much finer calculation.
// Lengths in mm.

import { add, cross, dot, sub, unit } from '../model/vec.js';
import { GRADES, NORTH, SOUTH } from './magnetics.js';

const MOST = 9;        // rods in one part: every rod pulls at every other one, so more would be slow
const RAYS = 12;       // so many looks through the part in each direction, for each rod
const SIDE = '#aab1ba';
const straight = (a, b) => Math.abs(dot(a, b)) > 0.9999;

const known = new WeakMap(); // part → what was found out about its shape
const once = (part, name, find) => {
  if (!known.has(part)) known.set(part, {});
  const mine = known.get(part);
  return name in mine ? mine[name] : (mine[name] = find());
};

/** Only what belongs there, or null: it may come from a file of somebody else. */
export function cleanMagnet(m) {
  if (!m || !['magnet', 'iron'].includes(m.kind) || !Array.isArray(m.way) || m.way.length !== 3 || !m.way.every(Number.isFinite) || !(Math.hypot(...m.way) > 1e-6)) return null;
  return { kind: m.kind, grade: GRADES[m.grade] ? Number(m.grade) : 42, way: unit(m.way) };
}

/** Red where north is, blue where south is, like the magnets of the library. A colour for each face. */
export const magnetColors = ({ kind, way }, faces) => faces.map(({ kind: form, normal }) => {
  const up = kind === 'magnet' && form === 'flat' ? dot(normal, way) : 0;
  return up > 0.7 ? NORTH : up < -0.7 ? SOUTH : kind === 'iron' ? '#7d858f' : SIDE;
});

/** From where to where the part goes along a direction. */
export function reach({ vertices: v }, way) {
  let [low, high] = [Infinity, -Infinity];
  for (let i = 0; i < v.length; i += 3) {
    const s = v[i] * way[0] + v[i + 1] * way[1] + v[i + 2] * way[2];
    if (s < low) low = s;
    if (s > high) high = s;
  }
  return [low, high];
}

/** Is it a plain cylinder, or a ring? { d, length, hole, z, at: the middle of its lower end } or null. */
export const roundOf = (part) => once(part, 'round', () => {
  const walls = part.faces.filter((f) => f.kind === 'round');
  const outer = walls.filter((f) => !f.hole).sort((a, b) => b.diameter - a.diameter)[0];
  if (!outer) return null;
  const { axis: z, base, diameter: d } = outer;
  const [low, high] = reach(part, z);
  const at = add(base, z, low - dot(base, z));
  const off = (p) => { const s = sub(p, at); return Math.hypot(...add(s, z, -dot(s, z))); };
  const length = high - low;
  const hole = walls.filter((f) => f.hole && straight(f.axis, z) && off(f.base) < 0.05 && f.height > 0.98 * length).map((f) => f.diameter)[0] ?? 0;
  const full = (Math.PI / 4) * (d * d - hole * hole) * length;
  return Math.abs(part.volume / full - 1) < 0.02 ? { d, length, hole, z, at } : null;
});

/** Directions that its flat sides look at, the largest first, each only once. */
export const sidesOf = (part) => once(part, 'sides', () => {
  const flat = part.faces.filter((f) => f.kind === 'flat').sort((a, b) => b.size[0] * b.size[1] - a.size[0] * a.size[1]);
  return flat.reduce((list, { normal }) => (list.some((n) => straight(n, normal)) ? list : [...list, normal]), []);
});

/** The way through its largest side: how a flat magnet is usually magnetised. */
export const flatWay = (part) => {
  const [way] = sidesOf(part);
  const round = roundOf(part);
  const up = round?.z ?? way ?? [0, 0, 1];
  return up.find((v) => Math.abs(v) > 1e-6) < 0 ? up.map((v) => -v) : up;
};

/** The rods that stand for it: [{ at: the middle, axis, d, length, hole }]. */
export const rodsOf = (part, magnet = part.magnet) => once(part, `rods ${magnet.kind} ${magnet.way}`, () => {
  const { kind, way } = magnet;
  const round = roundOf(part);
  if (round && (kind === 'iron' || straight(round.z, way))) {
    const { d, length, hole, z, at } = round;
    return [{ at: add(at, z, length / 2), axis: kind === 'iron' ? z : way, d, length, hole }];
  }
  return kind === 'iron' ? [ironRod(part)] : cutUp(part, way);
});

/** Two directions across a way, along its own sides if it has any. */
function across(part, way) {
  const seed = sidesOf(part).find((n) => Math.abs(dot(n, way)) < 1e-3) ?? (Math.abs(way[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]);
  const u = unit(cross(cross(way, seed), way));
  return [u, cross(way, u)];
}

function ironRod(part) {
  const ways = [...sidesOf(part), ...part.faces.filter((f) => f.kind === 'round').map((f) => f.axis), [1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const looks = ways.map((axis) => {
    const [wide, high] = across(part, axis).map((v) => { const [a, b] = reach(part, v); return b - a; });
    return { axis, off: Math.abs(wide - high) / Math.max(wide, high) };
  });
  const { axis } = looks.sort((a, b) => a.off - b.off)[0];
  const [low, high] = reach(part, axis);
  const middle = across(part, axis).reduce((p, v) => { const [a, b] = reach(part, v); return add(p, v, (a + b) / 2); }, axis.map((v) => (v * (low + high)) / 2));
  return { at: middle, axis, d: Math.sqrt((4 * part.volume) / Math.PI / (high - low)), length: high - low, hole: 0 };
}

function cutUp(part, way) {
  const [u, v] = across(part, way);
  const [[u0, u1], [v0, v1]] = [u, v].map((w) => reach(part, w));
  const [wide, high] = [u1 - u0, v1 - v0];
  const shown = flatten(part, u, v, way);
  // Each about as wide as high: compared with exact blocks that is within 8%, but rods that stand closer
  // than they are thick pull a third too much. Shapes with corners cut out need more of them.
  const [w0, w1] = reach(part, way);
  const area = part.volume / (w1 - w0);
  const long = Math.max(wide, high) / Math.min(wide, high);
  const rows = area > 0.85 * wide * high ? 1 : long < 1.5 ? 3 : long < 2.5 ? 2 : 1;
  const count = Math.min(rows > 1 ? Math.round(MOST / rows) : MOST, Math.max(1, Math.round(rows * long - 0.25)));
  const [nu, nv] = wide > high ? [count, rows] : [rows, count];
  const cell = (wide * high) / nu / nv;
  const rods = [];
  for (let i = 0; i < nu; i++) for (let k = 0; k < nv; k++) {
    let [hits, long, su, sv, sw] = [0, 0, 0, 0, 0];
    for (let a = 0; a < RAYS; a++) for (let b = 0; b < RAYS; b++) {
      const [x, y] = [u0 + ((i + (a + 0.503) / RAYS) * wide) / nu, v0 + ((k + (b + 0.497) / RAYS) * high) / nv];
      const { inside, middle } = through(shown, x, y);
      if (!inside) continue;
      hits++;
      long += inside; su += x * inside; sv += y * inside; sw += middle;
    }
    if (hits) rods.push({ at: add(add(u.map((n) => (n * su) / long), v, sv / long), way, sw / long), axis: way, d: Math.sqrt((4 / Math.PI) * cell * (hits / RAYS ** 2)), length: long / hits, hole: 0 });
  }
  const volume = rods.reduce((sum, r) => sum + (Math.PI / 4) * r.d ** 2 * r.length, 0);
  const more = Math.sqrt(part.volume / volume); // looks through a slanted wall miss a bit
  return rods.filter((r) => (Math.PI / 4) * r.d ** 2 * r.length > 0.02 * volume).map((r) => ({ ...r, d: r.d * more }));
}

/** Its triangles as seen along a way: [x, y, depth] of the three corners. */
function flatten({ vertices: p, triangles: t }, u, v, w) {
  const seen = new Float64Array(3 * t.length);
  t.forEach((n, i) => [u, v, w].forEach((d, k) => { seen[3 * i + k] = p[3 * n] * d[0] + p[3 * n + 1] * d[1] + p[3 * n + 2] * d[2]; }));
  return seen;
}

/** How much material a look through it meets, and the sum of (length × depth) of that. */
function through(c, x, y) {
  const at = [];
  for (let i = 0; i < c.length; i += 9) {
    const [ax, ay, bx, by] = [c[i + 3] - c[i], c[i + 4] - c[i + 1], c[i + 6] - c[i], c[i + 7] - c[i + 1]];
    const size = ax * by - ay * bx;
    if (Math.abs(size) < 1e-12) continue;
    const [px, py] = [x - c[i], y - c[i + 1]];
    const s = (px * by - py * bx) / size;
    const r = (ax * py - ay * px) / size;
    if (s < 0 || r < 0 || s + r > 1) continue;
    at.push(c[i + 2] + s * (c[i + 5] - c[i + 2]) + r * (c[i + 8] - c[i + 2]));
  }
  at.sort((a, b) => a - b);
  let [inside, middle] = [0, 0];
  for (let i = 0; i + 1 < at.length; i += 2) { const long = at[i + 1] - at[i]; inside += long; middle += (long * (at[i] + at[i + 1])) / 2; }
  return { inside, middle };
}

/** What the physics needs of a part of your own: [{ spec: for Magnetic, at, axis }]. full: the field in T at which its iron is full. */
export const ownMagnetics = (part, full) => rodsOf(part).map(({ at, axis, d, length, hole }) => ({
  at, axis, spec: part.magnet.kind === 'iron' ? { kind: 'iron', d, length, hole, full } : { kind: 'magnet', d, length, hole, tesla: GRADES[part.magnet.grade], flip: false },
}));

/** A part of steel: iron too, but nobody made it a magnetic part. So it doesn't slide or turn by other rules. */
export const steelMagnetics = (part, full) => rodsOf(part, { kind: 'iron', way: [0, 0, 1] }).map(({ at, axis, d, length, hole }) => ({ at, axis, spec: { kind: 'iron', d, length, hole, full } }));
