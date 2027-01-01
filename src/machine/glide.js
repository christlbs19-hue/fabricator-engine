// glide.js — a magnet or a piece of iron that can slide to and fro in a hole, or on a rod.
//
// Everything else that sits in a slightly wider hole turns in it, like an axle. But a magnet between two
// coils is there to move along. In a pocket that is just as deep as the magnet it is glued.
// A flat magnet can also slide sideways, in a groove that is a bit wider: see groove().
// Lengths in mm.

import { add, cross, dot, sub, unit } from '../model/vec.js';
import { spotOf } from '../library/place.js';
import { roundOf, sidesOf } from '../library/ownMagnet.js';
import { isMagnetic } from './magneticParts.js';
import { holesOf, pinsOf } from './pieces.js';
import { pinInHole } from './touch.js';

const LOOSE = 0.1;   // the hole must be this much wider, or it is pressed in
const POCKET = 0.5;  // a hole that is not longer than this beyond the magnet is a pocket for it
const WIDEST = 1;    // a groove that is wider than this doesn't guide any more
const KEEPS = 1;     // so much of it always stays in the hole: further out it would fall

/**
 * The shape of a magnet or a piece of iron: { round: { d, length } or null, hole, z: its axis, at: the end of
 * that, middle, lies: ways it can lie on a floor, half(way): from its middle to its rim }. A coil is none.
 */
const shapes = new WeakMap();
function shapeOf(piece) {
  if (shapes.has(piece)) return shapes.get(piece);
  let shape = null;
  const { card, mesh, part } = piece;
  if (card?.magnet || card?.iron) {
    const { round, magnet, iron } = card;
    const { z, at } = piece.place;
    shape = { round, hole: (magnet ?? iron).hole, z, at };
  } else if (mesh && isMagnetic(piece)) {
    const own = roundOf(part);
    shape = own ? { round: { d: own.d, length: own.length }, hole: own.hole, z: own.z, at: own.at } : { round: null, middle: piece.box.min.map((v, i) => (v + piece.box.max[i]) / 2), lies: sidesOf(part) };
  }
  if (shape?.round) {
    const { round, z, at } = shape;
    Object.assign(shape, { middle: add(at, z, round.length / 2), lies: [z], half: (way) => (Math.abs(dot(way, z)) > 0.99 ? round.length / 2 : round.d / 2) });
  } else if (shape) shape.half = (way) => hits(mesh, shape.middle, way);
  shapes.set(piece, shape);
  return shape;
}

/** Does a (a magnet or iron) slide along b? The joint, or null: { axis, at, range, glides, why }. */
export function glide(a, b) {
  const shape = shapeOf(a);
  if (!shape) return null;
  const { round } = shape;
  const inside = round && pinInHole(a, b);
  const around = !round || inside ? null : pinInHole(b, a); // a ring on a rod
  const fit = inside ?? around;
  if (!fit) return groove(a, b);
  if (fit.space < Math.min(LOOSE, 0.1 * round.d) - 1e-6) return null; // a tiny one needs less air
  const { axis } = fit;
  const low = dot(sub(shape.at, fit.at), axis);
  const high = low + round.length * dot(shape.z, axis);
  const mine = [Math.min(low, high), Math.max(low, high)]; // where a lies, along the axis
  const line = nearest(inside ? holesOf(b) : pinsOf(b), fit);
  if (!line) return null;
  const blind = [-1, 1].map((way) => wallAt(b, a, axis, way));
  const pocket = Math.min(POCKET, 0.25 * round.length);
  if (inside && line[1] - line[0] < round.length + pocket && (blind.some((d) => d < Infinity) || Math.abs(line[1] - line[0] - round.length) < pocket)) return null;
  const keep = Math.min(KEEPS, round.length / 4, (line[1] - line[0]) / 4);
  const free = [line[0] + keep - mine[1], line[1] - keep - mine[0]]; // as far as it stays in the hole
  return { axis, at: fit.at, range: [Math.max(free[0], -blind[0]), Math.min(free[1], blind[1])], glides: a, why: 'It is a bit smaller than its hole, so it slides.' };
}

/** A flat magnet that lies in a groove: walls on two sides, a floor, and room to go along it. */
function groove(a, b) {
  const { middle, lies, half } = shapeOf(a);
  if (!b.mesh || middle.some((v, i) => v < b.box.min[i] || v > b.box.max[i])) return null;
  let best = null;
  const tried = [];
  for (const z of lies) for (const { kind, normal } of b.faces) {
    if (kind !== 'flat' || Math.abs(dot(normal, z)) > 0.01 || tried.some(([y, n]) => y === z && Math.abs(dot(n, normal)) > 0.999)) continue;
    tried.push([z, normal]);
    const axis = cross(z, normal);
    const [back, front] = [-1, 1].map((way) => hits(b.mesh, middle, normal.map((v) => v * way)));
    const r = half(normal);
    const other = half(normal.map((v) => -v));
    const space = back + front - r - other;
    if (!(space >= LOOSE - 1e-6 && space <= WIDEST) || front < r - 0.01 || back < other - 0.01) continue;
    // As far as both walls go with it, or until it hits the end
    const guided = (x) => [-1, 1].every((way) => hits(b.mesh, add(middle, axis, x), normal.map((v) => v * way)) < r + WIDEST);
    const [low, high] = [-1, 1].map((way) => {
      const wall = sideWall(b, a, axis, way, z);
      let far = 0;
      while (far < Math.min(wall, 300) && guided(way * (far + 0.25))) far += 0.25;
      return far + 0.25 > wall ? wall : far;
    });
    const held = [-1, 1].some((way) => hits(b.mesh, add(middle, normal, 0.7 * r), z.map((v) => v * way)) < half(z) + WIDEST);
    if (held && low + high > POCKET && low + high > (best?.range[1] ?? 0) - (best?.range[0] ?? 0)) best = { axis, at: middle, range: [-low, high], glides: a, why: 'Its groove is a bit wider, so it slides along it.' };
  }
  return best;
}

/** How far a flat magnet can go sideways until its rim hits b. */
function sideWall(b, a, axis, way, z = null) {
  if (!b.mesh) return Infinity; // beside a coil or another magnet: bumping decides
  const shape = shapeOf(a);
  const { round, middle, half } = shape;
  const up = z ?? shape.lies.find((n) => Math.abs(dot(n, axis)) < 0.01);
  if (!up) return Infinity;
  const [across, dir] = [cross(up, axis), axis.map((x) => x * way)];
  const [wide, high] = [half(across), half(up)];
  let near = Infinity;
  for (const w of [-0.85, -0.5, 0, 0.5, 0.85]) for (const h of [-0.8, 0, 0.8]) {
    const inside = middle.map((v, i) => v + across[i] * w * wide + up[i] * h * high);
    const rim = round ? wide * Math.sqrt(1 - w * w) : hits(a.mesh, inside, dir);
    if (rim === Infinity) continue;
    near = Math.min(near, hits(b.mesh, add(inside, dir, rim - 0.02), dir));
  }
  return Math.max(0, near - 0.02);
}

/** From where to where the hole (or rod) goes, seen from the middle of the fit. */
function nearest(list, { at, axis, d, space }) {
  for (const { at: from, axis: way, from: a, to: b, d: wide } of list) {
    if (Math.abs(dot(way, axis)) < 0.999 || (Math.abs(wide - d) > 1e-6 && Math.abs(wide - d - space) > 1e-6)) continue;
    const start = sub(from, at);
    const along = dot(start, axis);
    if (Math.hypot(...add(start, axis, -along)) > 1.3) continue;
    const ends = [along + a * dot(way, axis), along + b * dot(way, axis)].sort((x, y) => x - y);
    if (ends[0] <= 0.01 && ends[1] >= -0.01) return ends;
  }
  return null;
}

/**
 * Everything that is fixed to the hole stops it too: a coil at the end, a lid. If something else hangs on
 * it and gets stuck first, bumping decides. j: a joint made by glide().
 */
export function stopsAt(j, groups, rootOf) {
  const mover = j.glides;
  const guide = j.a === mover ? j.b : j.a;
  const sign = j.b === mover ? 1 : -1;
  j.stops = [];
  for (const other of groups.get(rootOf(guide.key))) {
    if (other === guide || other.card?.spring || !(other.mesh || other.card?.round || other.card?.coil)) continue;
    const [down, up] = [-1, 1].map((way) => wallAt(other, mover, j.axis, way));
    if (down === Infinity && up === Infinity) continue;
    j.stops.push(other);
    const free = sign > 0 ? [-down, up] : [-up, down];
    j.range = [Math.max(j.range[0], free[0]), Math.min(j.range[1], free[1])];
  }
}

/** How far a can go this way until it hits b: the bottom of its hole, a collar, or another part. */
function wallAt(b, a, axis, way) {
  const { round, z, middle, ...shape } = shapeOf(a);
  if (!round || Math.abs(dot(z, axis)) < 0.5) return sideWall(b, a, axis, way);
  const hole = shape.hole / 2;
  if (b.card?.round || b.card?.coil) return coilAt(b, middle, axis, way, round, hole);
  if (!b.mesh) return Infinity;
  const u = unit(cross(axis, Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const v = cross(axis, u);
  const start = add(middle, axis, way * (round.length / 2 - 0.05)); // just inside its own end
  const dir = axis.map((x) => x * way);
  let near = Infinity;
  for (const r of [hole + 0.15 * (round.d / 2 - hole), hole + 0.9 * (round.d / 2 - hole)]) for (let k = 0; k < 6; k++) {
    const angle = (Math.PI * k) / 3 + r;
    const from = start.map((x, i) => x + r * (u[i] * Math.cos(angle) + v[i] * Math.sin(angle)));
    near = Math.min(near, hits(b.mesh, from, dir));
  }
  return Math.max(0, near - 0.05);
}

/** The same for a coil, or another magnet, on one line with it. */
function coilAt(b, middle, axis, way, round, hole) {
  const { coil, magnet, iron } = b.card;
  const { length: long } = b.card.round ?? coil;
  const off = sub(spotOf(b.place, [0, 0, long / 2]), middle);
  const along = dot(off, axis) * way;
  const aside = Math.hypot(...add(off, axis, -along * way));
  if (along < 0 || Math.abs(dot(b.place.z, axis)) < 0.999) return Infinity;
  const stop = Math.max(0, along - long / 2 - round.length / 2);
  if (coil?.wide) { // its hole isn't round: does it fit in there, or go past it?
    const [x, y] = [b.place.x, b.place.y].map((side) => Math.abs(dot(off, side)) + round.d / 2);
    const [u, v] = [coil.wide / 2, coil.deep / 2];
    const inCorner = Math.hypot(Math.max(0, x - round.d / 2 - u + coil.corner), Math.max(0, y - round.d / 2 - v + coil.corner)) + round.d / 2 <= coil.corner || coil.corner < round.d / 2;
    if (!coil.core && x <= u - LOOSE / 2 && y <= v - LOOSE / 2 && inCorner) return Infinity;
    return x - round.d + LOOSE / 2 > u + coil.build || y - round.d + LOOSE / 2 > v + coil.build ? Infinity : stop;
  }
  const open = coil ? (coil.core ? 0 : coil.hole / 2) : (magnet ?? iron).hole / 2;
  if (aside + LOOSE / 2 > b.card.round.d / 2 + round.d / 2) return Infinity;
  if (aside + round.d / 2 <= open - LOOSE / 2 || hole >= aside + b.card.round.d / 2 + LOOSE / 2) return Infinity; // one goes into the other
  return stop;
}

/** How far along a line the first triangle is (Möller and Trumbore). */
function hits({ vertices: p, triangles: t }, from, dir) {
  let best = Infinity;
  const at = (i) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
  for (let k = 0; k < t.length; k += 3) {
    const o = at(t[k]);
    const [e1, e2] = [sub(at(t[k + 1]), o), sub(at(t[k + 2]), o)];
    const h = cross(dir, e2);
    const det = dot(e1, h);
    if (Math.abs(det) < 1e-12) continue;
    const s = sub(from, o);
    const u = dot(s, h) / det;
    if (u < -1e-9 || u > 1 + 1e-9) continue;
    const q = cross(s, e1);
    const w = dot(dir, q) / det;
    if (w < -1e-9 || u + w > 1 + 1e-9) continue;
    const far = dot(e2, q) / det;
    if (far > 0) best = Math.min(best, far);
  }
  return best;
}

/** What slides must not count as glued to what stops it: a coil, another magnet, or a lid on its tube. */
export function setFree(contacts) {
  for (const { a, b, glides, kind } of contacts) {
    if (!glides || kind !== 'slides') continue;
    const [piece, guide] = glides.mesh ? (glides === a ? [a, b] : [b, a]) : a.card?.round && !a.card.coil && !(b.card?.magnet || b.card?.iron) ? [a, b] : [b, a];
    const holds = (other) => contacts.some((c) => c.kind === 'fixed' && [c.a, c.b].includes(guide) && [c.a, c.b].includes(other));
    // What is attached to it goes along, and isn't glued to them either
    const along = new Set([piece]);
    for (const one of along) for (const c of contacts) if (c.tied && [c.a, c.b].includes(one)) along.add(c.a === one ? c.b : c.a);
    for (const c of contacts) {
      const mine = [c.a, c.b].filter((p) => along.has(p));
      if (c.kind !== 'fixed' || mine.length !== 1 || !(c.rank === 4 || (c.rank === 2 && c.pin && mine[0] !== piece))) continue;
      const other = c.a === mine[0] ? c.b : c.a;
      if (isMagnetic(other) || holds(other)) Object.assign(c, { kind: 'loose', auto: 'loose', bumps: true, why: 'It only lies against it.' });
    }
  }
}

// ---- Between two coils -------------------------------------------------------------------------

/**
 * How far a magnet of any shape can go until a coil stops it, or Infinity if it is not in the way. Through a hole
 * that is wide enough it goes on.
 */
function coilStop(coil, { middle, half }, axis, way) {
  const { length: long, wide, deep, hole, core, outside } = coil.card.coil;
  const off = sub(spotOf(coil.place, [0, 0, (coil.card.round?.length ?? long) / 2]), middle);
  const along = dot(off, axis) * way;
  if (along < 0) return Infinity;
  const [x, y] = [coil.place.x, coil.place.y].map((side) => Math.abs(dot(off, side)) + half(side));
  const fits = !core && (wide ? x <= wide / 2 - LOOSE / 2 && y <= deep / 2 - LOOSE / 2 : Math.hypot(x, y) <= hole / 2 - LOOSE / 2);
  return fits ? Infinity : Math.max(0, along - long / 2 - half(axis.map((v) => v * way)));
}

/**
 * A magnet (or iron) between two coils that look at each other, with room to go to and fro: it is there to move, also
 * if it touches the casing all around, or if nothing guides it. WHY only then: anywhere else a magnet that touches
 * something is usually glued to it. rigid(a, b): do they hold each other still? Returns what glide() gives, and { mover, coil }.
 */
export function betweenCoils(pieces, rigid, alone) {
  const coils = pieces.filter((p) => p.card?.coil);
  const found = [];
  for (const mover of pieces) {
    const shape = mover.card?.coil ? null : shapeOf(mover);
    if (!shape) continue;
    const middleOf = (c) => spotOf(c.place, [0, 0, c.card.coil.length / 2]);
    for (const [i, one] of coils.entries()) {
      const two = coils.slice(i + 1).find((c) => {
        const way = sub(middleOf(c), middleOf(one));
        return rigid(one, c) && Math.hypot(...way) > 1e-6 && [one, c].every((x) => Math.abs(dot(unit(way), x.place.z)) > 0.99);
      });
      if (!two || !(rigid(mover, one) || alone(mover))) continue;
      const axis = unit(sub(middleOf(two), middleOf(one)));
      const from = sub(shape.middle, middleOf(one));
      const along = dot(from, axis);
      const size = one.card.coil.outside ?? one.card.round?.d ?? one.card.coil.wide;
      if (along <= 0 || along >= Math.hypot(...sub(middleOf(two), middleOf(one))) || Math.hypot(...add(from, axis, -along)) > size / 2) continue;
      const free = [-1, 1].map((way) => Math.min(...pieces.filter((p) => p !== mover && rigid(p, one)).map((p) => (p.card?.coil ? coilStop(p, shape, axis, way) : p.mesh ? wallAt(p, mover, axis, way) : Infinity))));
      if (!free.every(Number.isFinite) || free[0] + free[1] < Math.min(0.2, 0.1 * shape.half(axis))) continue;
      found.push({ mover, coil: one, axis, at: shape.middle, range: [-free[0], free[1]], glides: mover, between: true, why: 'It lies between two coils, so it slides between them.' });
      break;
    }
  }
  return found;
}

const SIDES = [['Up', [0, 0, 1]], ['Down', [0, 0, -1]], ['Left', [-1, 0, 0]], ['Right', [1, 0, 0]], ['Front', [0, -1, 0]], ['Back', [0, 1, 0]]];

/** What to know about a magnet that slides: it can't get going if its poles look past the coils. */
export function glideHints(joints, pieces) {
  const coils = pieces.filter((p) => p.card?.coil);
  return joints.filter((j) => j.glides && coils.length).flatMap((j) => {
    const { mover = j.glides } = j;
    const said = [];
    const poles = mover.mesh ? mover.part.magnet?.kind === 'magnet' && mover.part.magnet.way : mover.card?.magnet && mover.place.z;
    const facing = coils.every((c) => Math.abs(dot(c.place.z, j.axis)) > 0.9);
    if (poles && facing && Math.abs(dot(poles, j.axis)) < 0.7) {
      const sides = SIDES.filter(([, v]) => Math.abs(dot(v, j.axis)) > 0.9).map(([name]) => name);
      const open = mover.part.of ? ', press “Change it” to open the actuator' : '';
      said.push(`${mover.name}: its poles look past the coils, so they hardly push it. ${mover.mesh ? `On the Model page, tap the magnet${open && `${open}, tap the magnet again`} and press “Turn the poles”: then red and blue look at the coils` : `On the Model page, turn it so that red and blue look at the coils${sides.length ? ` (${sides.join(' and ').toLowerCase()})` : ''}`}.`);
    }
    if (j.squeezed) said.push(`${mover.name} touches what is around it. It slides here, but a real one needs about 0.2 mm of room on every side.`);
    return said;
  });
}
