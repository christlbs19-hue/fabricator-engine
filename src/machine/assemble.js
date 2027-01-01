// assemble.js — finds out what a machine is: which parts hold each other, and what can move.
//
// The rules, in this order. A later one never locks what an earlier one lets move:
//   1. a servo's shaft turns in its body, a bearing's ring in its other ring, and so on
//   2. what you decided yourself
//   3. magnets and iron in a wider hole slide (glide.js), things on shafts and in holes, carriages on rails, screws
//   4. what lies against the arm or wheel of a motor goes along with it
//   5. everything else that touches is fixed together
//
// All in mm and in the room, as the Model page left it.

import { add, dot, length, sub, unit } from '../model/vec.js';
import { wayOf, spotOf } from '../library/place.js';
import { gearDistance } from '../library/gears.js';
import { materialOf } from '../parts/materials.js';
import { beltsOf } from './belts.js';
import { jointsOf, Ways } from './couplings.js';
import { betweenCoils, glide, glideHints, setFree, stopsAt } from './glide.js';
import { isBearing, keyOf, piecesOf } from './pieces.js';
import { atSpringEnd, pinInHole, touching } from './touch.js';

const APART = 1.6;     // sizes of a tooth: gears further apart than they should be by this much don't catch any more
const INTO = 1.25;     // … and deeper in each other than this, a tooth stands in the other's body
const PRESSED = 0.15; // mm: a hole with less space than this around a shaft holds it tight

export const KINDS = { fixed: 'Fixed', turns: 'Turns', slides: 'Slides', loose: 'Not joined' };

/** settings.joins: { "3|5": { kind, axis? } }, what the person chose. noBelts: { id: true }. stand: 'auto', 'table' or 'free'. */
export function assemble(record, settings = {}) {
  const pieces = piecesOf(record);
  const byKey = new Map(pieces.map((p) => [p.key, p]));
  const contacts = findContacts(pieces, { ...savedJoins(record), ...settings.joins });
  const own = pieces.filter((p) => p.half !== 'still').map((p) => ownJoint(p, byKey.get(keyOf(p.part.id))));
  const meshes = meshing(pieces);
  const once = contacts.map((c) => ({ ...c })); // joining changes them
  const made = put({ pieces, contacts, own, settings, meshes });
  // Tight on an axle that stands still, a gear would only block what its teeth are in. Nobody means that.
  const tight = made.meshes.length ? stillGears(made).flatMap((gear) => once.filter((c) => c.kind === 'fixed' && c.rank > 1 && c.pin?.space < PRESSED && [c.a, c.b].includes(gear) && !fastens(c.a) && !fastens(c.b) && [c.a, c.b].every((p) => p.half === 'still'))) : [];
  const sliding = loosened(made, once, pieces);
  if (!tight.length && !sliding) return made;
  for (const c of tight) Object.assign(c, { kind: 'turns', auto: 'turns', rank: 2, tight: true, why: 'Its hole is as wide as the axle. A real one needs 0.2 mm more to turn.' });
  runFree(once);
  if (sliding) setFree(once);
  return put({ pieces, contacts: once, own, settings, meshes });
}

/** Magnets between two coils that came out glued, or held by nothing: changes "contacts" so that they slide. Did it find any? */
function loosened({ groups }, contacts, pieces) {
  const group = new Map(groups.flatMap((list) => list.map((p) => [p, list])));
  const alone = (p) => group.get(p).every((q) => q === p || contacts.some((c) => c.tied && [c.a, c.b].includes(q)));
  const free = (p) => contacts.every((c) => ![c.a, c.b].includes(p) || (c.kind !== 'slides' && c.kind !== 'turns' && (c.tied || c.rank !== 1)));
  const found = betweenCoils(pieces, (a, b) => group.get(a) === group.get(b), alone).filter((f) => free(f.mover));
  for (const { mover, coil, ...joint } of found) {
    const mine = contacts.filter((c) => [c.a, c.b].includes(mover) && !c.tied);
    const first = pieces.indexOf(mover) < pieces.indexOf(coil); // a joint counts how far its b goes
    const [a, b] = first ? [mover, coil] : [coil, mover];
    const id = `${a.key}|${b.key}`;
    const squeezed = mine.some((c) => c.kind === 'fixed');
    for (const c of mine) Object.assign(c, { kind: 'loose', auto: 'loose', why: 'It slides along it, between the coils.' });
    const slide = { pin: null, area: 0, points: [], areas: [], deep: 0, ...contacts.find((c) => c.id === id), id, a, b, kind: 'slides', auto: 'slides', rank: 2, spin: false, squeezed, ...(first ? turnedRound(joint) : joint) };
    const at = contacts.findIndex((c) => c.id === id);
    if (at < 0) contacts.push(slide); else contacts[at] = slide;
  }
  return found.length > 0;
}

/** Gears that hold still what they are in, because they can't turn themselves. */
function stillGears({ tree, meshes }) {
  const ways = new Ways(tree, jointsOf(tree));
  const turns = (one, other) => {
    const [a, b] = [ways.root(one), ways.root(other)];
    const ground = ways.root(tree[0].piece);
    return { still: a === ground, moves: b !== ground && ways.between(ground, b)?.length === 2 };
  };
  return [...new Set(meshes.flatMap(({ a, b }) => [[a, b], [b, a]].filter(([one, other]) => { const { still, moves } = turns(one, other); return one.card.gear && still && moves; }).map(([one]) => one)))];
}

function put({ pieces, contacts, own, settings, meshes }) {
  const { joints, rootOf } = join(pieces, contacts, own);
  const groups = Map.groupBy(pieces, (p) => rootOf(p.key));
  const real = [...mergeJoints(joints.filter((j) => !j.thread), rootOf), ...joints.filter((j) => j.thread && !j.stuck).map((j) => ({ ...j, also: [] }))];
  for (const j of real) if (j.glides) stopsAt(j, groups, rootOf);
  const stand = standsHow(pieces, real, settings.stand);
  const { tree, loops, springs } = grow(pieces, contacts, real, groups, rootOf, stand);
  return {
    pieces, contacts, groups: [...groups.values()], joints: real, tree, loops, springs, stand,
    hints: glideHints(real, pieces), meshes, belts: beltsOf(pieces, settings.noBelts), stuck: joints.filter((j) => j.stuck),
    threads: contacts.filter((c) => c.kind === 'slides' && c.thread).map(({ a, b }) => (a.card.lead ? { rod: a, nut: b, a, b } : { rod: b, nut: a, a: b, b: a })),
  };
}

/**
 * What was set by hand in an actuator before it was saved. part.of (see model/modeler.js) says which
 * parts belong together, and the first of them carries of.joins, with keys instead of ids.
 */
function savedJoins({ parts }) {
  const found = {};
  for (const { of } of parts) {
    if (!of?.joins) continue;
    const ids = new Map(parts.filter((p) => p.of?.copy === of.copy).map((p) => [String(p.of.key), p.id]));
    for (const [id, join] of Object.entries(of.joins)) {
      const sides = id.split('|').map((side) => side.replace(/^\d+/, (key) => ids.get(key) ?? '?'));
      if (sides.some((side) => side.startsWith('?'))) continue;
      for (const name of [sides, sides.toReversed()]) found[name.join('|')] = { ...join, saved: true };
    }
  }
  return found;
}

// ---- What touches, and what that means --------------------------------------------------

function findContacts(pieces, chosen) {
  const contacts = [];
  pieces.forEach((a, i) => {
    for (const b of pieces.slice(i + 1)) {
      if (a.part === b.part) continue;
      const pin = pinInHole(a, b) ?? pinInHole(b, a);
      const touch = teeth(a) && teeth(b) ? teethNear(a, b) : a.card?.spring ? atSpringEnd(a, b) : b.card?.spring ? atSpringEnd(b, a) : touching(a, b);
      // A joint counts how far its b goes, so if it is a that rides, everything is the other way round
      const ride = turnedRound(rides(a, b)) ?? rides(b, a) ?? turnedRound(glide(a, b)) ?? glide(b, a);
      const tied = heldBy(a, b) || heldBy(b, a);
      if (!touch && !pin && !ride && !tied) continue;
      const met = touch ?? (tied && !pin ? apart(a, b) : null);
      const id = `${a.key}|${b.key}`;
      const contact = { id, a, b, pin, ...(met ?? { area: 0, points: [], areas: [], deep: 0 }), ...shapeOf(met, pin) };
      if (pin || fastens(a) || fastens(b) || (teeth(a) && teeth(b))) contact.deep = 0; // meant to be in each other
      const auto = guess(contact, ride);
      if (tied) Object.assign(auto, { kind: 'fixed', rank: 1, tied: true, glides: undefined, range: undefined, why: touch || pin ? 'You attached them on the Model page.' : 'You attached them on the Model page, but nothing connects them there. In reality something has to.' });
      contacts.push({ ...contact, ...auto, auto: auto.kind, ...(chosen[id] && { ...picked(contact, chosen[id]), rank: 1 }) });
    }
  });
  setFree(contacts);
  runFree(contacts);
  // Two parts on the same loose pin: the pin is their hinge, so they aren't glued together.
  const loosePins = contacts.filter((c) => c.kind === 'turns' && c.pin);
  for (const c of contacts) {
    if (c.rank !== 4 || c.kind !== 'fixed') continue;
    const on = (piece) => loosePins.flatMap((x) => (x.a === piece ? [x.b] : x.b === piece ? [x.a] : []));
    if (on(c.a).some((p) => p !== c.b && on(c.b).includes(p))) Object.assign(c, { kind: 'loose', auto: 'loose', why: 'They share a loose shaft.' });
  }
  return contacts;
}

/**
 * A wheel with a loose hole on a pin, and what holds the pin stands against its side: a holder, and not glue.
 * WHY: nearly every gear on an axle touches its holder, and would stand still for ever.
 */
function runFree(contacts) {
  /** Is this fixed to what the teeth of the wheel are in? Then it can't be fixed to the wheel too. */
  const withPartner = (wheel, side) => {
    const seen = new Set(contacts.filter((c) => teeth(c.a) && teeth(c.b) && [c.a, c.b].includes(wheel)).map((c) => (c.a === wheel ? c.b : c.a)));
    for (const one of seen) for (const c of contacts) if (c.kind === 'fixed' && ![c.a, c.b].includes(wheel) && [c.a, c.b].includes(one)) seen.add(c.a === one ? c.b : c.a);
    return seen.has(side);
  };
  for (const { kind, pin, a, b, axis } of contacts) {
    if (kind !== 'turns' || !pin) continue;
    for (const [wheel, rod] of [[a, b], [b, a]]) for (const c of contacts) {
      if (c.kind !== 'fixed' || c.rank !== 4 || ![c.a, c.b].includes(wheel)) continue;
      const side = c.a === wheel ? c.b : c.a;
      if (teeth(wheel) && withPartner(wheel, side)) { Object.assign(c, { kind: 'loose', auto: 'loose', why: 'It only brushes along it: the teeth have to move between them.' }); continue; }
      const holds = Math.abs(dot(c.axis, axis)) > 0.99 && contacts.some((x) => x.kind === 'fixed' && [x.a, x.b].includes(rod) && [x.a, x.b].includes(side));
      if (holds && (teeth(wheel) || wheel.card?.pulley || wheel.card?.roll)) Object.assign(c, { kind: 'loose', auto: 'loose', why: 'It turns on its axle, along the side of this.' });
    }
  }
}

/**
 * "Attach" on the Model page: b is held by a. Of a motor it is the shaft that something is attached to, and
 * the body that is attached to something.
 */
const heldBy = (a, b) => Boolean(b.part.holds?.includes(a.part.id)) && b.half === 'still' && a.half === (a.card?.motor ? 'moves' : 'still');

/** Attached without touching: the force goes through the middle between them. */
function apart(a, b) {
  const [p, q] = [[a, b], [b, a]].map(([one, two]) => one.box.min.map((v, i) => Math.min(one.box.max[i], Math.max(v, (two.box.min[i] + two.box.max[i]) / 2))));
  return { area: 1, points: [p.map((v, i) => (v + q[i]) / 2)], areas: [1], deep: 0 };
}

const turnedRound = (ride) => ride && { ...ride, range: [-ride.range[1], -ride.range[0]] };

/** Teeth that are in each other hold nothing, so where exactly they touch doesn't matter. It takes long to find out. */
function teethNear(a, b) {
  const near = [0, 1, 2].every((i) => a.box.min[i] <= b.box.max[i] + 0.25 && b.box.min[i] <= a.box.max[i] + 0.25);
  return near ? { area: 0, points: [a.place.at], areas: [0], deep: 0 } : null;
}

/** Middle and main direction of a contact: straight out of a flat one, along a pin. */
function shapeOf(touch, pin) {
  if (pin) return { at: pin.at, axis: pin.axis };
  if (!touch) return {};
  const all = touch.areas.reduce((s, a) => s + a, 0) || 1;
  const at = [0, 1, 2].map((i) => touch.points.reduce((s, p, k) => s + p[i] * touch.areas[k], 0) / all);
  const spread = [0, 1, 2].map((i) => [0, 1, 2].map((j) => touch.points.reduce((s, p, k) => s + (p[i] - at[i]) * (p[j] - at[j]) * touch.areas[k], 0) / all));
  const [flat, , long] = directions(spread);
  return { at, axis: flat, long };
}

/** The three main directions of a cloud of points, from its thinnest to its longest (Jacobi). */
function directions(m) {
  const a = m.map((r) => [...r]);
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let round = 0; round < 12; round++) {
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(a[p][q]) < 1e-12) continue;
      const t = 0.5 * Math.atan2(2 * a[p][q], a[p][p] - a[q][q]);
      const [c, s] = [Math.cos(t), Math.sin(t)];
      for (let k = 0; k < 3; k++) [a[k][p], a[k][q]] = [c * a[k][p] + s * a[k][q], c * a[k][q] - s * a[k][p]];
      for (let k = 0; k < 3; k++) [a[p][k], a[q][k]] = [c * a[p][k] + s * a[q][k], c * a[q][k] - s * a[p][k]];
      for (let k = 0; k < 3; k++) [v[k][p], v[k][q]] = [c * v[k][p] + s * v[k][q], c * v[k][q] - s * v[k][p]];
    }
  }
  return [0, 1, 2].sort((i, j) => a[i][i] - a[j][j]).map((i) => unit([v[0][i], v[1][i], v[2][i]]));
}

/** A carriage on its rail, or a sliding bearing on a rod. */
function rides(a, b) {
  if (a.card?.leadnut && b.card?.lead) return onThread(a, b);
  if (a.half !== 'still' || !a.card?.rides) return null;
  const along = wayOf(a.place, a.card.rides.guide ? [1, 0, 0] : [0, 0, 1]);
  if (a.card.rides.guide) {
    if (b.card?.guide?.type !== a.card.rides.guide) return null;
    const axis = wayOf(b.place, b.card.guide.axis);
    const between = sub(a.place.at, b.place.at);
    const t = dot(between, axis);
    if (Math.abs(dot(axis, along)) < 0.999 || length(add(between, axis, -t)) > 6) return null;
    const room = (b.card.guide.length - 45.4) / 2;
    return { axis, at: a.place.at, range: [-room - t, room - t] };
  }
  const pin = pinInHole(b, a);
  if (!pin || Math.abs(pin.space) > 0.6) return null;
  const rod = b.card?.shaft && b.solids[0];
  const t = rod ? dot(sub(pin.at, spotOf(b.place, rod.from)), pin.axis) : 0;
  const half = pin.length / 2;
  return { axis: pin.axis, at: pin.at, spin: true, range: rod ? [half - t, rod.length - half - t] : [-20, 20] };
}

/** A nut on its threaded rod. Only if both have the same thread: else it wouldn't go on. */
function onThread(nut, rod) {
  const pin = pinInHole(rod, nut);
  if (!pin || nut.card.leadnut.lead !== rod.card.lead.lead) return null;
  const t = dot(sub(pin.at, rod.place.at), pin.axis);
  return { axis: pin.axis, at: pin.at, spin: true, thread: true, range: [pin.length / 2 - t, rod.card.lead.length - pin.length / 2 - t], why: `One turn brings it ${rod.card.lead.lead} mm further.` };
}

const fastens = (p) => p.card?.screw || p.card?.nut;
const teeth = (p) => p.card?.gear ?? p.card?.rack ?? p.card?.ring;

function guess({ a, b, pin, area }, ride) {
  if (ride) return { kind: 'slides', rank: 2, ...ride };
  if (fastens(a) || fastens(b)) return { kind: 'fixed', rank: 3 };
  if (a.card?.spring || b.card?.spring) return { kind: 'fixed', rank: 2.5, why: 'The end of a spring stays where it is.' };
  if (teeth(a) && teeth(b)) return { kind: 'loose', rank: 0, why: 'Their teeth pass on the movement.' };
  if (pin) {
    const [ownHole, turning] = [a.mesh || b.mesh || [a, b].some((p) => p.card?.print && !p.card.shaft), [a, b].some((p) => p.half === 'moves')];
    if ([a, b].some((p) => p.card?.round)) return pin.space > 0.3 && ![a, b].some((p) => p.mesh) ? { kind: 'loose', rank: 2, why: 'It passes through without touching.' } : { kind: 'fixed', rank: 2 };
    if ([a, b].some((p) => p.card?.pulley?.smooth)) return { kind: 'turns', rank: 2, why: 'A smooth pulley turns on its shaft.' };
    // A shaft in a wide hole turns; a motor's shaft is pressed or glued into what it moves.
    if (ownHole && !turning && !rolls(a) && !rolls(b) && pin.space >= PRESSED) return { kind: 'turns', rank: 2, why: `The hole is ${pin.space.toFixed(1)} mm wider.` };
    return { kind: 'fixed', rank: turning && ownHole ? 3.5 : 2 };
  }
  return area > 0 ? { kind: 'fixed', rank: 4 } : { kind: 'loose', rank: 4 };
}
const rolls = (p) => isBearing(p.card);

function picked(contact, { kind, along, saved }) {
  const axes = { out: contact.axis, long: contact.long, x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  const axis = axes[along ?? (kind === 'slides' && !contact.pin ? 'long' : 'out')] ?? contact.axis;
  return { kind, axis, range: null, spin: false, why: saved ? 'It was saved with the actuator.' : 'You chose this.' };
}

/** Between the two halves of one real part. */
function ownJoint(b, a) {
  const { moves, motor } = b.card;
  const axis = wayOf(b.place, unit(moves.axis)).map((v) => (b.half === 'twin' ? -v : v));
  const kind = moves.ball ? 'ball' : moves.slides ? 'slides' : 'turns';
  const turns = motor?.range ?? moves.range;
  const range = moves.slides ?? (turns ? [-turns / 2, turns / 2] : null);
  return { id: b.key, a, b, kind, axis, at: spotOf(b.place, moves.at), range, own: b.card, rank: 0, ...(moves.spring && { spring: moves.spring }), ...(moves.drag && { drag: moves.drag }), ...(moves.oneway && { oneway: { ...moves.oneway, way: 1 } }) };
}

// ---- Joining them -----------------------------------------------------------------------

function join(pieces, contacts, own) {
  const parent = new Map(pieces.map((p) => [p.key, p.key]));
  const rootOf = (k) => { while (parent.get(k) !== k) k = parent.get(k); return k; };
  const joints = [...own];
  const moves = (k) => k === 'turns' || k === 'slides';
  joints.push(...contacts.filter((c) => moves(c.kind)));
  /** Would this take away a movement that is meant to be there? */
  const locks = (a, b) => joints.some((j) => { const [x, y] = [rootOf(j.a.key), rootOf(j.b.key)]; return (x === a && y === b) || (x === b && y === a); });
  const glue = (c, force = false) => {
    const [a, b] = [rootOf(c.a.key), rootOf(c.b.key)];
    if (a === b) return true;
    if (!force && locks(a, b)) return false;
    parent.set(a, b);
    return true;
  };
  const fixed = contacts.filter((c) => c.kind === 'fixed').sort((x, y) => x.rank - y.rank || y.area - x.area);
  const rubs = (c) => Object.assign(c, { kind: 'loose', why: 'They only touch: if they were fixed, something couldn’t move.' });
  const waiting = [];
  for (const c of fixed.filter((x) => x.rank < 4)) {
    // A motor's shaft that sticks through the plate which holds the motor: only a passage.
    const [m, plate] = c.a.half === 'moves' ? [c.a, c.b] : [c.b, c.a];
    if (c.rank === 3.5 && holdsBody(contacts, m, plate, c)) { rubs(c); c.why = 'The shaft only passes through here.'; continue; }
    if (!glue(c, c.rank === 1)) rubs(c);
  }
  // What lies against something that moves goes along with it …
  const moving = new Set(own.filter((j) => !j.own.moves.free).map((j) => j.b));
  for (const c of fixed.filter((x) => x.rank === 4)) {
    const with_ = [...moving].find((m) => [c.a, c.b].some((p) => rootOf(p.key) === rootOf(m.key)));
    if (!with_) { waiting.push(c); continue; }
    const other = rootOf(c.a.key) === rootOf(with_.key) ? c.b : c.a;
    if (holdsBody(contacts, with_, other, c)) { waiting.push(c); continue; }
    if (!glue(c)) rubs(c);
  }
  // … and the rest is held by what it touches most.
  for (const c of waiting) if (!glue(c)) rubs(c);
  for (const j of joints) j.stuck = rootOf(j.a.key) === rootOf(j.b.key);
  return { joints, rootOf };
}

/** Does this piece carry the motor's body, much more than it touches its shaft? In a wide hole, a bit more is enough. */
function holdsBody(contacts, moving, piece, contact) {
  const body = contacts.find((c) => [c.a, c.b].includes(piece) && [c.a, c.b].some((p) => p.part === moving.part && p.half === 'still'));
  return Boolean(body) && body.kind !== 'loose' && body.area > (contact.pin?.space >= PRESSED ? 1 : 3) * contact.area;
}

/** Two bearings on one shaft are one joint. Two rails side by side too. */
function mergeJoints(joints, rootOf) {
  const kept = [];
  const strength = (j) => (j.own?.motor ? 0 : j.glides ? 0.5 : j.own ? 1 : 2);
  const line = (a, b) => { const between = sub(a.at, b.at); return length(add(between, b.axis, -dot(between, b.axis))) < 0.6; };
  for (const j of joints.filter((x) => !x.stuck).sort((x, y) => strength(x) - strength(y))) {
    const pair = [rootOf(j.a.key), rootOf(j.b.key)];
    const same = j.spring ? null : kept.find((k) => { // a spring only pushes (grow() finds out if it has to guide too)
      if (k.spring) return false;
      // What slides on this line may turn there anyway: a second, loose hole changes nothing
      if (k.glides && j.kind === 'turns' && !j.own && Math.abs(dot(k.axis, j.axis)) > 0.999 && line(j, k)) return pair.includes(rootOf(k.a.key)) && pair.includes(rootOf(k.b.key));
      if (k.kind !== j.kind || k.kind === 'ball' || !pair.includes(rootOf(k.a.key)) || !pair.includes(rootOf(k.b.key))) return false;
      if (Math.abs(dot(k.axis, j.axis)) < 0.999) return false;
      return j.kind === 'slides' || line(j, k);
    });
    if (!same) { kept.push({ ...j, also: [] }); continue; }
    same.also.push(j);
    // Do the numbers of both count the same way?
    const way = Math.sign(dot(same.axis, j.axis)) * (rootOf(same.b.key) === rootOf(j.b.key) ? 1 : -1);
    if (j.drag) same.drag = (same.drag ?? 0) + j.drag;
    if (j.oneway) same.oneway = { ...j.oneway, way: way * j.oneway.way };
    if (j.kind === 'slides') {
      const off = sub(j.at, same.at);
      if (length(add(off, same.axis, -dot(off, same.axis))) > 1) same.spin = false; // a second rod next to it
      const range = way > 0 ? j.range : j.range && [-j.range[1], -j.range[0]];
      if (range && same.range) same.range = [Math.max(range[0], same.range[0]), Math.min(range[1], same.range[1])];
    }
  }
  return kept;
}

// ---- From the ground up -------------------------------------------------------------------

/** Wheels, or nothing that moves: it stands free. An arm is screwed to the table. */
function standsHow(pieces, joints, wish = 'auto') {
  if (wish !== 'auto') return wish;
  return pieces.some((p) => p.card?.roll || p.card?.moves?.ball) || !joints.some((j) => !j.spring || joints.length === 1) ? 'free' : 'table';
}

const heavy = (piece) => (piece.half === 'still' ? piece.card?.mass ?? (piece.part.volume ?? 0) * materialOf(piece.part).density * 1e-6 : 0);
const isBody = (piece) => piece.half === 'still';

/**
 * Every piece hangs on one other: rigidly, or with a joint. Joints that would close a ring are
 * returned apart, as loops.
 */
function grow(pieces, contacts, joints, groups, rootOf, stand) {
  const floor = Math.min(...pieces.map((p) => p.box.min[2]));
  const weight = (list) => list.reduce((s, p) => s + heavy(p), 0);
  const low = (list) => list.some((p) => p.box.min[2] < floor + 0.5);
  const order = [...groups.keys()].sort((x, y) => {
    const [a, b] = [groups.get(x), groups.get(y)];
    return b.some(isBody) - a.some(isBody) || (stand === 'table' ? low(b) - low(a) : 0) || weight(b) - weight(a);
  });
  const tree = [];
  const placed = new Set(); // groups
  const loops = [];
  const used = new Set();
  const lay = (root, link, parent) => { // one rigid group, from the piece that carries it
    const mine = new Set(groups.get(rootOf(root.key)));
    placed.add(rootOf(root.key));
    tree.push({ piece: root, parent, link });
    const done = new Set([root]);
    const holding = contacts.filter((c) => c.kind === 'fixed' && mine.has(c.a) && mine.has(c.b));
    while (done.size < mine.size) {
      const next = holding.filter((c) => done.has(c.a) !== done.has(c.b)).sort((x, y) => strong(y) - strong(x))[0];
      if (!next) break;
      const [from, to] = done.has(next.a) ? [next.a, next.b] : [next.b, next.a];
      tree.push({ piece: to, parent: from, link: next });
      done.add(to);
    }
  };
  const strong = (c) => (fastens(c.a) || fastens(c.b) ? 0.001 : 1) * (c.area + 0.1 + (c.pin ? 1000 : 0));
  for (const first of order) {
    if (placed.has(first)) continue;
    const list = groups.get(first);
    const best = [...list].sort((a, b) => isBody(b) - isBody(a) || (stand === 'table' ? (b.box.min[2] < floor + 0.5) - (a.box.min[2] < floor + 0.5) : 0) || heavy(b) - heavy(a))[0];
    lay(best, null, null);
    for (;;) {
      const open = joints.filter((j) => !used.has(j) && placed.has(rootOf(j.a.key)) !== placed.has(rootOf(j.b.key)));
      if (!open.length) break;
      const j = open.find((x) => x.own?.motor) ?? open.find((x) => x.oneway) ?? open.find((x) => x.own && !x.spring) ?? open.find((x) => !x.thread && !x.spring) ?? open.find((x) => !x.thread) ?? open[0];
      used.add(j);
      const turnedRound = placed.has(rootOf(j.b.key));
      lay(turnedRound ? j.a : j.b, { ...j, back: turnedRound }, turnedRound ? j.b : j.a);
    }
  }
  // What is held by something else already needs no joint on its thread: the thread only pushes it (couplings.js)
  for (const j of joints) if (!used.has(j) && !j.thread && !j.spring) loops.push(j);
  // A spring between things that something else guides only pushes and pulls
  return { tree, loops, springs: joints.filter((j) => j.spring && !used.has(j)) };
}

// ---- Teeth --------------------------------------------------------------------------------

/**
 * A rack whose teeth look along the axle of the gear: then the gear reaches in from the side, through the gaps.
 * Real teeth aren't made for that, but you see at once what is meant.
 */
function across(gear, rack) {
  const { x, y, z } = rack.place;
  const { teeth: count, size, width } = gear.card.gear;
  const { rack: bar } = rack.card;
  const way = dot(gear.place.z, y);
  if (Math.abs(way) < 0.999) return false;
  const from = sub(gear.place.at, rack.place.at);
  const [high, side] = [dot(from, y), dot(from, z)];
  const near = side < 0 ? -side : side - bar.width; // from the middle of the gear to the side of the rack
  const r = (count * size) / 2;
  if (near > r + 0.9 * size || near < r - (1.25 + INTO) * size) return false;
  const [low, top] = way > 0 ? [high, high + width] : [high - width, high];
  return Math.min(top, size) - Math.max(low, -1.25 * size) > 0.1 * size && Math.abs(dot(from, x)) < (bar.teeth * size * Math.PI) / 2 + size;
}

/** Pairs of gears (or a gear in a ring gear, or on a rack) whose teeth are in each other: { a, b, off }. a is a normal gear. */
function meshing(pieces) {
  const found = [];
  const toothed = pieces.filter((p) => teeth(p));
  toothed.forEach((a, i) => {
    for (const b of toothed.slice(i + 1)) {
      const [g, r] = a.card.gear ? [a, b] : [b, a];
      if (!g.card.gear) continue;
      const [one, two] = [teeth(g), teeth(r)];
      if (Math.abs(one.size - two.size) > 1e-6) continue;
      if (r.card.rack && across(g, r)) { found.push({ a: g, b: r, off: 0, across: true }); continue; }
      if (Math.abs(dot(g.place.z, r.place.z)) < 0.999) continue;
      const between = sub(r.place.at, g.place.at);
      const up = dot(between, g.place.z);
      const other = dot(g.place.z, r.place.z) > 0 ? [up, up + two.width] : [up - two.width, up];
      if (Math.min(one.width, other[1]) - Math.max(0, other[0]) < Math.min(0.2, 0.3 * one.width, 0.3 * two.width)) continue; // above each other
      if (r.card.ring) {
        const [far, right] = [length(add(between, g.place.z, -up)), ((two.teeth - one.teeth) * one.size) / 2];
        if (right <= 0 || far > right + INTO * one.size || far < right - APART * one.size) continue;
        found.push({ a: g, b: r, off: right - far });
      } else if (r.card.gear) {
        const far = length(add(between, g.place.z, -up));
        const right = gearDistance(one.teeth, two.teeth, one.size);
        if (far < right - INTO * one.size || far > right + APART * one.size) continue;
        found.push({ a: g, b: r, off: far - right });
      } else {
        const out = -dot(between, r.place.y) - (one.teeth * one.size) / 2; // the rack's teeth point along its y
        const along = -dot(between, r.place.x);
        if (out > APART * one.size || out < -INTO * one.size || Math.abs(along) > (two.teeth * two.size * Math.PI) / 2 + one.size) continue;
        found.push({ a: g, b: r, off: out });
      }
    }
  });
  return found;
}
