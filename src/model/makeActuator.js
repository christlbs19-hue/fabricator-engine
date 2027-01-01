// makeActuator.js — turns chosen parts of the model into the recipe of an actuator for the library
// (see library/ownActuator.js), and works out what it can do. No screen here, so tests can run it.

import { SCREWS } from '../library/mechanics.js';
import { carried, HERE, movement, spotIn, spotOf, wayIn, wayOf } from '../library/place.js';
import { limitsOfAll } from '../library/solids.js';
import { actuatorSpec } from '../library/own.js';
import { analyse, factsIn, nameOf } from '../machine/actuatorFacts.js';
import { driveOf } from '../machine/driveFacts.js';
import { recordOf } from '../machine/record.js';
import { add, dot, length, sub } from './vec.js';

const TINY = 0.01;
export const BASE = 'Base plate'; // the same in goals.js
const ways = [[0, 0, -1], [0, 0, 1], [0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0]];
const straightWay = (v) => ways.find((w) => dot(v, w) > 0.999) ?? null;

/** What the functions here want to know about parts of a Modeler, in the order of the ids: its shapes and keys are counted in that order too. */
export const listOf = (m, ids = m.parts.map((p) => p.id)) => ids.map((id) => m.part(id))
  .map((p) => ({ ...m.describe(p), id: p.id, name: p.name, on: p.on, holds: p.holds, room: p.room, was: p.was ?? p.of }));

/** parts: [{ id, name, on, room, was, …picture }]. joins: of the Machine page. Gives what analyse() gives, and what can be the output. */
export function lookInside(parts, joins = {}) {
  const ids = new Set(parts.map((p) => String(p.id)));
  const mine = Object.fromEntries(Object.entries(joins).filter(([id]) => id.split('|').every((side) => ids.has(side.split(' ')[0]))));
  const made = analyse(recordOf(parts), mine);
  const outputs = made.motors.flatMap((motor) => motor.outputs.map((out) => ({ motor, out, name: nameOf(out) })));
  const drive = made.motors.length ? null : driveOf(made); // coils that move something by themselves
  if (drive) outputs.push(...drive.outputs);
  return { ...made, joins: mine, outputs, drive, stuck: made.motors.filter((m) => m.stuck) };
}

/** What it can do, as words. found: from lookInside(). chosen: number of the output. */
export function factsAbout(found, chosen = 0) {
  const main = found.outputs[chosen];
  if (!main) return [];
  if (main.facts) return main.facts;
  const facts = factsIn(found, main.motor, main.out);
  const others = found.motors.filter((m) => m !== main.motor && m.outputs.length);
  return [...facts, ...others.map((m) => ['Another motor moves', `${nameOf(m.outputs[0])}: ${factsIn(found, m, m.outputs[0])[1][1]}`])];
}

/** One solid of a real part, or a whole own part, as a simple solid in the actuator's own directions. */
function solidIn(solid, place) {
  const { color } = solid;
  if (solid.kind === 'ball') return { kind: 'ball', at: spotOf(place, solid.at), d: solid.d, color };
  if (solid.kind === 'box') return { ...boxAround(corners(solid.min, solid.max).map((p) => spotOf(place, p))), color };
  if (solid.kind === 'rod') return { kind: 'rod', from: spotOf(place, solid.from), axis: wayOf(place, solid.axis), d: solid.d, length: solid.length, color };
  const d = solid.d ?? 2 * Math.max(...solid.outline.map(([x, y]) => Math.hypot(x, y)));
  return { kind: 'rod', from: spotOf(place, [0, 0, solid.from]), axis: wayOf(place, [0, 0, 1]), d, length: solid.length, color };
}
const corners = (min, max) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [0, 1, 2].map((i) => ((k >> i) & 1 ? max[i] : min[i])));
const boxAround = (points) => ({ kind: 'box', min: [0, 1, 2].map((i) => Math.min(...points.map((p) => p[i]))), max: [0, 1, 2].map((i) => Math.max(...points.map((p) => p[i]))) });

/** An own part: a box around it, or a rod if it is round. */
function around({ vertices }, place) {
  const points = Array.from({ length: vertices.length / 3 }, (_, n) => spotIn(place, vertices.subarray ? [...vertices.subarray(3 * n, 3 * n + 3)] : vertices.slice(3 * n, 3 * n + 3)));
  const box = boxAround(points);
  const size = box.max.map((v, i) => v - box.min[i]);
  for (const i of [2, 1, 0]) {
    const [j, k] = [(i + 1) % 3, (i + 2) % 3];
    if (Math.abs(size[j] - size[k]) > 0.01 * size[j]) continue;
    const middle = [j, k].map((n) => (box.min[n] + box.max[n]) / 2);
    if (points.some((p) => Math.hypot(p[j] - middle[0], p[k] - middle[1]) > size[j] / 2 + 0.05)) continue;
    const from = [0, 0, 0];
    [from[i], from[j], from[k]] = [box.min[i], ...middle];
    return { kind: 'rod', from, axis: [0, 1, 2].map((n) => (n === i ? 1 : 0)), d: size[j], length: size[i] };
  }
  return box;
}

const solidsOfPiece = (piece, place) => (piece.mesh ? [around(piece.mesh, place)]
  : piece.solids.map((s) => solidIn(s, carried(piece.place, movement(place, HERE)))));

/** Where its middle is, if it wasn't an actuator before: in the middle below it, standing as it does now. */
export function middleOf(parts) {
  const [min, max] = [0, 1].map((m) => [0, 1, 2].map((i) => (m ? Math.max : Math.min)(...parts.map((p) => (m ? p.max : p.min)[i]))));
  return { ...HERE, at: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]] };
}

/** Holes for screws in the still half that open on the side "way", with nothing in them. */
function openHoles(pieces, contacts, place, way, level) {
  const sizes = Object.entries(SCREWS).map(([size, s]) => ({ screw: Number(size), ...s })).filter((s) => [2, 2.5, 3, 4, 5].includes(s.screw)).sort((a, b) => b.free - a.free);
  const taken = contacts.filter((c) => c.pin).map((c) => c.pin);
  return pieces.filter((p) => p.mesh).flatMap((p) => p.faces.filter((f) => f.kind === 'round' && f.hole).flatMap((f) => {
    const [axis, base] = [wayIn(place, f.axis), spotIn(place, f.base)];
    const size = sizes.find((s) => f.diameter >= s.free - 0.15 && f.diameter <= s.free + 0.6);
    if (!size || Math.abs(dot(axis, way)) < 0.999) return [];
    const mouth = [base, add(base, axis, f.height)].find((e) => Math.abs(dot(e, way) - level) < 0.1);
    const full = taken.some((t) => { const r = sub(t.at, f.base); return Math.abs(dot(t.axis, f.axis)) > 0.999 && length(add(r, f.axis, -dot(r, f.axis))) < 0.5; });
    return mouth && !full ? [{ at: mouth, dir: way, d: f.diameter, length: f.height, screw: size.screw }] : [];
  }));
}

/**
 * The own part with which it is screwed onto something: its biggest flat side that looks away from
 * what comes out, if the motor or something else sticks out behind it. Then that goes through a hole.
 */
function baseOf(pieces, place, way, level) {
  const back = way.map((v) => -v);
  const sides = pieces.filter((p) => p.mesh).flatMap((p) => p.faces.filter((f) => f.kind === 'flat' && dot(wayIn(place, f.normal), back) > 0.999)
    .map((f) => ({ at: spotIn(place, f.centre), area: f.size[0] * f.size[1] })));
  const best = sides.sort((a, b) => b.area - a.area)[0];
  return best && level(back) - dot(best.at, back) > 1 ? { name: BASE, at: best.at, dir: back, into: true } : null;
}

/** Its rough shape and the ways to put it down, for "Put on" and "Make room". */
function cardOf(found, chosen, place, mass) {
  const { assembled: { pieces, contacts } } = found;
  const { motor, out } = found.outputs[chosen] ?? {};
  const moving = new Set(out?.pieces);
  const root = motor?.base ?? found.drive?.base;
  const still = out && root ? pieces.filter((p) => found.ways.root(p) === root) : pieces;
  const colored = (list, color) => list.flatMap((p) => solidsOfPiece(p, place).map((s) => ({ ...s, color: s.color ?? color })));
  const [solid, moves] = [colored(pieces.filter((p) => !moving.has(p)), '#8fa3bf'), colored([...moving], '#e8b04a')];
  const body = colored(still);
  const box = limitsOfAll(body);
  const level = (w) => Math.max(dot(box.min, w), dot(box.max, w));
  const middle = (w) => { // the middle of what lies on that side
    const there = limitsOfAll(body.filter((s) => { const l = limitsOfAll([s]); return Math.max(dot(l.min, w), dot(l.max, w)) > level(w) - 0.5; }));
    return [0, 1, 2].map((i) => (w[i] ? w[i] * level(w) : (there.min[i] + there.max[i]) / 2));
  };
  const puts = [];
  let [turning, base] = [null, null];
  if (out) {
    let axis = wayIn(place, out.axis);
    const at = spotIn(place, out.at);
    const reach = limitsOfAll(moves);
    const far = (w) => Math.max(...corners(reach.min, reach.max).map((c) => dot(c, w)));
    const past = (w) => far(w) - level(w);
    const back = axis.map((v) => -v);
    if (past(back) > past(axis) + TINY) axis = back; // it comes out on that side
    const way = straightWay(axis);
    const end = add(at, axis, far(axis) - dot(at, axis));
    turning = { solid: moves, at: end, axis };
    if (way) {
      if (past(axis) > TINY) puts.push({ name: 'Front', at: add(at, way, level(way) - dot(at, way)), dir: way });
      puts.push({ name: 'Moving end', at: end, dir: way });
      base = baseOf(still, place, way, level);
    }
  }
  const NAMES = [['Standing', [0, 0, -1]], ['Back side', [0, 1, 0]], ['Left side', [-1, 0, 0]], ['Right side', [1, 0, 0]], ['Other side', [0, -1, 0]], ['Top side', [0, 0, 1]]];
  const front = puts.find((p) => p.name === 'Front')?.dir;
  const sides = NAMES.filter(([, w]) => w !== front && !(front && dot(front, w) > 0.99)).map(([name, dir]) => ({ name, at: middle(dir), dir }));
  // First the way it stands now, unless what moves is there
  puts.unshift(...sides.slice(0, 1));
  puts.push(...sides.slice(1));
  if (base) puts.push(base);
  const holes = [...ways.map((w) => [w, level(w)]), ...(base ? [[base.dir, dot(base.at, base.dir)]] : [])].flatMap(([w, l]) => openHoles(still, contacts, place, w, l));
  return { solid, holes, puts, mass, ...(turning && { moves: turning }) };
}

/**
 * The recipe. shapes: from Modeler.pack(), in the order of the parts. place: where its middle is.
 * picture: a small one for the library, as a data: address. more: facts that only the one who made it knows.
 */
export function makeActuator({ name, parts, shapes, place, joins, chosen = 0, picture, kit, more = [], found = lookInside(parts, joins) }) {
  const used = parts.map((p) => p.was?.key).filter((k) => k !== undefined);
  let next = Math.max(-1, ...used) + 1;
  const seen = new Set();
  const keys = parts.map((p) => { const old = p.was?.key; if (old === undefined || seen.has(old)) return next++; seen.add(old); return old; });
  const keyOf = new Map(parts.map((p, i) => [p.id, keys[i]]));
  const toKeys = (id) => id.split('|').map((side) => side.replace(/^\d+/, (n) => keyOf.get(Number(n)))).join('|');
  const spec = actuatorSpec({
    name, picture, kit, facts: [...factsAbout(found, chosen), ...more], card: cardOf(found, chosen, place, found.mass),
    joins: Object.fromEntries(Object.entries(found.joins).map(([id, join]) => [toKeys(id), join])),
    parts: parts.map((p, i) => ({
      key: keys[i], name: p.name, on: keyOf.get(p.on), room: p.room || undefined, holds: p.holds?.filter((id) => keyOf.has(id)).map((id) => keyOf.get(id)),
      ...(p.real ? { real: p.real, place: carried(p.place, movement(place, HERE)) } : { shape: shapes[i], ...(p.magnet && { magnet: { ...p.magnet, way: wayIn(place, p.magnet.way) } }), ...(p.material && { material: p.material }) }),
    })),
  });
  return { spec, keys };
}
