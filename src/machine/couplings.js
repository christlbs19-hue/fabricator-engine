// couplings.js — what passes on movement without holding: teeth, belts, threads, the second jaw.
//
// For the physics each one is a sum that has to stay 0: "how fast do the two teeth run past each
// other, where they touch?" That speed follows from the joints on the way from one wheel to the
// other. WHY so general: the same sum then works for two gears on a plate, and for a planet that
// runs around on a carrier inside a ring.
//
// Every sum is in metres, so what the engine needs to keep it is a force: that on the teeth, in N.

import { phaseOf } from '../model/teeth.js';
import { add, cross, dot, length, sub, unit } from '../model/vec.js';
import { threadOf } from '../library/threads.js';
import { wayOf } from '../library/place.js';

const OFF = 0.6;     // mm: further away from the middle of its wheel, an axis isn't its axis
const RUBS = 0.15;   // printed teeth with a bit of grease on each other: an estimate
const SLIDES = 0.86; // how far teeth slide on each other for a turn of one of them, in sizes (module). From the usual formula for losses

const straight = (a, b) => Math.abs(dot(a, b)) > 0.999;
const offAxis = (at, centre, axis) => { const r = sub(at, centre); return length(add(r, axis, -dot(r, axis))); };

/** The joints as machineModel.js makes them, without a physics model: axis is the way they count. */
export const jointsOf = (tree) => tree.filter((t) => t.link && t.link.kind !== 'fixed').map(({ piece, link }, i) => ({
  name: `j${i}`, joint: link, piece, kind: link.kind, spin: link.spin && link.kind === 'slides',
  axis: link.axis.map((v) => (link.back ? -v : v)), motor: link.b.half === 'twin' ? null : link.own?.motor,
}));

/** From any piece to any other: which joints move them, and which way round. */
export class Ways {
  constructor(tree, joints) {
    this.hangs = new Map(tree.map((t) => [t.piece, t]));
    this.joints = new Map(joints.map((j) => [j.piece, j]));
  }

  /** The piece that carries its stiff group. */
  root(piece) {
    let t = this.hangs.get(piece);
    while (t.parent && t.link.kind === 'fixed') t = this.hangs.get(t.parent);
    return t.piece;
  }

  up(root) {
    const list = [root];
    for (let t = this.hangs.get(root); t.parent; t = this.hangs.get(list.at(-1))) list.push(this.root(t.parent));
    return list;
  }

  /** The groups between two others, both included, or null if nothing joins them. */
  between(a, b) {
    const [one, two] = [this.up(a), this.up(b)];
    const top = one.find((r) => two.includes(r));
    if (!top) return null;
    return [...one.slice(0, one.indexOf(top) + 1), ...two.slice(0, two.indexOf(top)).reverse()];
  }

  /** How "to" moves, seen from "from": [{ name, kind, axis, at }], axis with the right sign. */
  moves(from, to) {
    const list = [];
    const way = this.between(from, to);
    for (let i = 1; i < way.length; i++) {
      const down = this.hangs.get(way[i]).parent && this.root(this.hangs.get(way[i]).parent) === way[i - 1];
      const { name, kind, axis, joint, spin } = this.joints.get(down ? way[i] : way[i - 1]);
      const mine = down ? axis : axis.map((v) => -v);
      list.push({ name, kind, axis: mine, at: joint.at });
      if (spin) list.push({ name: `${name}s`, kind: 'turns', axis: mine, at: joint.at });
    }
    return list;
  }

  /** Turning around one line only: [{ name, times }] for "how far around axis", or null. */
  turning(from, to, centre, axis) {
    const list = this.moves(from, to).filter((m) => !(m.kind === 'slides' && straight(m.axis, axis))); // along the axis doesn't matter
    if (!list.every((m) => m.kind === 'turns' && straight(m.axis, axis) && offAxis(m.at, centre, axis) < OFF)) return null;
    return list.map((m) => ({ name: m.name, times: Math.sign(dot(m.axis, axis)) }));
  }

  sliding(from, to, way) {
    const list = this.moves(from, to);
    return list.every((m) => m.kind === 'slides' && straight(m.axis, way)) ? list.map((m) => ({ name: m.name, times: dot(m.axis, way) })) : null;
  }
}

const times = (terms, by) => terms.map((t) => ({ name: t.name, times: t.times * by }));

const FINE = 0.3; // sizes of a tooth: as far off as this is normal play

/** What to know about teeth that do run: where they don't sit well, or hold each other still. */
function aboutTeeth({ a, b, off, belt, across }, { terms }, names) {
  if (belt) return [];
  if (across && terms.length > 1) return [`${names}: the gear lies across the rack. It runs here, but real teeth would soon jam. On the Model page, turn the rack a quarter around its long side, so that its teeth point at the gear.`];
  const { size } = a.card.gear;
  const said = [];
  if (off > FINE * size) said.push(`${names}: ${off.toFixed(2)} mm too far apart. They run here, but real teeth would have a lot of play. Drag the gear a bit on the Model page: it jumps into place.`);
  if (off < -FINE * size) said.push(`${names}: ${(-off).toFixed(2)} mm too close. They run here, but real teeth would jam. Drag the gear a bit on the Model page: it jumps into place.`);
  const step = 360 / a.card.gear.teeth;
  if (!b.card.ring && !across && Math.abs(off) <= FINE * size && Math.abs(phaseOf(a, b)) > 0.3 * step) said.push(`${names}: their teeth stand on each other. They run, but it looks wrong. Drag the gear a bit on the Model page: it jumps into the gaps.`);
  if (terms.length === 1) said.push(`${names}: one of them can’t move, so it holds the other still. Does the gear sit tight on its axle? Its hole has to be at least 0.15 mm wider, and the axle held by something else.`);
  return said;
}

/** Teeth in each other that no sum could be made for: they push each other tooth by tooth, see toothContact.js. */
function looseTeeth(contacts, done) {
  const toothed = ({ card }) => card?.gear ?? card?.rack;
  return contacts.filter((c) => c.kind === 'loose' && toothed(c.a) && toothed(c.b) && !done.some((p) => (p.a === c.a && p.b === c.b) || (p.a === c.b && p.b === c.a)));
}

/** joints: from machineModel.js, { name, piece, kind, axis (as it turns), joint, spin }. */
export function couplingsOf({ tree, meshes, belts, threads, contacts }, joints) {
  const list = [];
  const notes = [];
  const ways = new Ways(tree, joints);
  for (const pair of [...meshes, ...belts.filter((x) => x.on)]) {
    const [a, b] = [ways.root(pair.a), ways.root(pair.b)];
    if (a === b) continue;
    const names = `${pair.a.name} and ${pair.b.name}`;
    const fit = pair.belt ? 'a belt could join them' : 'their teeth fit';
    const made = wheels(pair, ways, a, b);
    if (typeof made === 'string') { notes.push(`${names}: ${fit}, but ${made}`); continue; }
    Object.assign(pair, { works: true, base: made.from });
    notes.push(...aboutTeeth(pair, made, names));
    list.push(made);
  }
  const pushing = looseTeeth(contacts, [...list.map((c) => c.pair), ...meshes.filter((p) => ways.root(p.a) === ways.root(p.b))]);
  for (const { a, b } of pushing) {
    const [one, two] = [a, b].map(({ card }) => (card.gear ?? card.rack).size);
    if (Math.abs(one - two) > 1e-6) notes.push(`${a.name} and ${b.name}: their teeth have different sizes (${one} and ${two}), so they catch badly. Give both the same size (module).`);
  }
  for (const { a, b } of contacts.filter((c) => c.tight)) notes.push(`${a.name} and ${b.name}: the hole is as wide as the axle. It turns here, but a printed one would be stuck: make the axle 0.2 mm thinner.`);
  for (const pair of threads) {
    const made = thread(pair, ways);
    if (!made) continue;
    if (typeof made === 'string') { notes.push(`${pair.nut.name}: ${made}`); continue; }
    pair.works = true;
    list.push(made);
  }
  return { list, notes, pushing };
}

function wheels(pair, ways, a, b) {
  const { a: one, b: two, belt } = pair;
  const axis = one.place.z;
  const groups = ways.between(a, b);
  if (!groups) return 'nothing holds them both. Put them on the same part.';
  const between = sub(two.place.at, one.place.at);
  const across = add(between, axis, -dot(between, axis));
  const [rack, ring] = [two.card.rack, two.card.ring];
  const radius = ({ card }) => (belt ? card.pulley.d : (card.gear ?? card.ring).teeth * (card.gear ?? card.ring).size) / 2;
  const r = radius(one);
  // From the middle of a to where the teeth touch
  const out = pair.across ? two.place.z.map((v) => v * (Math.sign(dot(between, two.place.z)) || 1)) : rack ? two.place.y.map((v) => v * Math.sign(dot(between, two.place.y))) : unit(across).map((v) => (ring ? -v : v));
  const along = cross(axis, out); // the teeth of a go this way there
  // The line between both middles has to stay on one group: that is where we look from.
  for (const from of groups) {
    const turns = ways.turning(from, a, one.place.at, axis);
    const other = rack ? ways.sliding(from, b, two.place.x) : ways.turning(from, b, two.place.at, axis);
    if (!turns || !other || (from === a || from === b) && groups.length > 2) continue;
    const s = (belt || ring ? 1 : -1) * (rack ? 1 : radius(two) / 1000);
    const theirs = rack ? times(other, dot(two.place.x, along)) : times(other, s);
    const terms = [...times(turns, r / 1000), ...times(theirs, -1)];
    const still = !turns.length || !other.length;
    // Teeth rub: as hard as they press, and as fast as the wheels turn against each other
    const { size } = one.card.gear ?? {};
    const rubs = belt || still ? null : { terms: rack ? turns : [...turns, ...times(other, -1)], by: (RUBS * SLIDES * size) / 1000 };
    return { pair, kind: belt ? 'belt' : 'mesh', terms, rubs, from, axis, out, along, r };
  }
  return rack ? 'the gear has to turn and the rack to slide, both on the same part.' : 'they don’t turn around their own middles on the same part.';
}

/** The nut runs along the rod as far as one turns on the other. */
function thread(pair, ways) {
  const { rod, nut } = pair;
  const [a, b] = [ways.root(rod), ways.root(nut)];
  if (a === b) return null;
  if (!ways.between(a, b)) return 'nothing holds it on its rod.';
  const axis = rod.place.z;
  const moves = ways.moves(a, b);
  const lost = moves.find((m) => !straight(m.axis, axis) || (m.kind !== 'slides' && (m.kind !== 'turns' || offAxis(m.at, rod.place.at, axis) > OFF)));
  if (lost) return 'it can’t run straight along its rod. It needs a guide: a rail, two rods, or a joint that slides that way.';
  const slides = moves.filter((m) => m.kind === 'slides').map((m) => ({ name: m.name, times: dot(m.axis, axis) }));
  const turns = moves.filter((m) => m.kind === 'turns').map((m) => ({ name: m.name, times: dot(m.axis, axis) }));
  if (!slides.length) return 'it can only turn, not slide. So the rod is stuck: let what holds the nut slide.';
  if (!turns.length) return 'the rod can’t turn, so the nut stays where it is. Let a motor turn the rod.';
  const { slope, mean, grip } = threadOf(rod.card.lead);
  const step = rod.card.lead.lead / (2 * Math.PI * 1000); // m for every radian
  const t = dot(sub(nut.place.at, rod.place.at), axis);
  const [near, far] = nutReach(nut, axis);
  return {
    pair, kind: 'thread', axis, out: null, slope, r: mean / 2, from: a,
    terms: [...slides, ...times(turns, -step)],
    // It rubs along the slope, as hard as the threads press on each other
    rubs: { terms: [...times(slides, Math.sin(slope)), ...times(turns, (mean / 2000) * Math.cos(slope))], by: grip / Math.cos(slope) },
    ends: { terms: slides, range: [-(t + near), rod.card.lead.length - t - far] },
  };
}

/** From where to where the nut is, along the rod, seen from its own middle. */
function nutReach({ place, card }, axis) {
  const ends = [0, card.leadnut.length].map((z) => dot(wayOf(place, [0, 0, z]), axis));
  return [Math.min(...ends), Math.max(...ends)];
}
