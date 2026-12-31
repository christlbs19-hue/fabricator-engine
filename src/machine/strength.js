// strength.js — how hard every real part of a machine works, compared with what it can take.
//
// It gets its forces from forces.js, several hundred times per second, and keeps the highest.
// The rules are the ones from a book on machine parts: a shaft is a beam, a tooth is a small beam,
// a bearing has a load from its datasheet. Limits that no datasheet gives are marked "about".
//
// Every check is { part, what, now, most, careful, bad, says(value) }, with now and most as shares of
// the limit: 1 is the limit itself. In N, N·mm, mm and MPa (N/mm²).

import { SCREWS, BEARINGS } from '../library/mechanics.js';
import { threadOf } from '../library/threads.js';
import { spotIn, spotOf, wayIn, wayOf } from '../library/place.js';
import { limitsOf, volumeOf } from '../library/solids.js';
import { cross, dot, length, sub } from '../model/vec.js';
import { MATERIALS } from '../parts/materials.js';
import { strongest } from './motors.js';
import { addTo, inverse3, multiply, seenFrom, spreadOut, zero } from '../model/wrench.js';

/** MPa: what shafts and screws take before they stay bent. Careful, typical values. */
const TAKES = { steel: 300, screw: 340, metal: 200, plastic: 40 };
const GEARBOX = { plastic: 1.5, metal: 3 }; // about: teeth break at this many times the motor's own highest force
const NUT_TAKES = 10;  // MPa between the threads of a brass nut that moves slowly: from tables
const STEEL = 210000;  // MPa: how stiff steel is
const SHOCK = 0.01;    // s: shorter knocks than this are smoothed out: the stiff model exaggerates them
const WORKING = 0.4;   // s: starting is always hard work. Only what lasts counts for a motor
const ROOM = 20;       // °C
const COOLING = 12;    // W per m² and °C, for something that stands in still air
const HEAT = 500;      // J per kg and °C: a mix of steel, copper and plastic
const WARM = [60, 80]; // °C: PLA gets soft; the glue and magnets inside suffer
const LAST = 5;        // s: over this time the heat of a motor is averaged

const size = (v) => Math.hypot(v[0], v[1], v[2]);
const nice = (v) => (v >= 100 ? String(Math.round(v)) : v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2));
const percent = (v) => `${Math.round(100 * v)}%`;
export const newtons = (v) => `${nice(v)} N`;

/** Lewis: how strong the shape of a tooth is, from the number of teeth (20° teeth, from tables). */
const TOOTH = [[8, 0.18], [10, 0.201], [12, 0.245], [14, 0.276], [16, 0.295], [18, 0.308], [20, 0.32], [25, 0.34], [30, 0.358], [40, 0.389], [50, 0.408], [75, 0.434], [100, 0.446], [300, 0.471]];
export function toothShape(teeth) {
  const i = TOOTH.findIndex(([n]) => n >= teeth);
  if (i <= 0) return i ? 0.485 : TOOTH[0][1]; // more teeth than any: a straight rack
  const [[a, y], [b, z]] = [TOOTH[i - 1], TOOTH[i]];
  return y + ((z - y) * (teeth - a)) / (b - a);
}

/** Bending and turning together, for a round shaft: MPa. */
export const shaftStress = (d, bend, twist) => Math.hypot((32 * bend) / (Math.PI * d ** 3), (Math.sqrt(3) * 16 * twist) / (Math.PI * d ** 3));

/** What a motor makes of its current: W. */
const heatOf = (d) => {
  const { motor, constants } = d;
  if (motor.type === 'stepper') return (motor.coils ?? 1) * d.amps ** 2 * motor.ohms;
  return d.amps ** 2 * (motor.type === 'solenoid' ? motor.ohms : constants.ohms);
};

export class Strength {
  constructor(sim, forces) {
    Object.assign(this, { sim, forces });
    this.checks = [];
    this.motors();
    this.bearings();
    this.shafts();
    this.gears();
    this.threads();
    this.screws();
  }

  add(check) {
    const c = { careful: 0.5, bad: 1, smooth: SHOCK, now: 0, most: 0, ...check };
    this.checks.push(c);
    return c;
  }

  limitOf(part) { return MATERIALS[this.sim.settings.materials?.[part.id] ?? 'pla'].limit / 1e6; }
  jointAt(piece) { return this.forces.links.find((l) => l.kind === 'joint' && l.b === piece && l.joint.own); }

  // ---- Motors and servos ------------------------------------------------------------------------

  motors() {
    for (const d of this.sim.drives) {
      const piece = d.joint.b;
      const { part, card } = piece;
      const { motor } = d;
      const straight = motor.linear || d.kind === 'solenoid';
      const most = strongest(motor);
      const unit = straight ? 'N' : 'N·m';
      this.add({
        part, what: straight ? 'Its force' : 'Its turning force', smooth: WORKING, careful: 0.6, bad: 0.95,
        read: () => Math.abs(d.torque) / most,
        says: (v) => (v > 0.95 ? `At its limit of ${nice(most)} ${unit}: it can’t push harder, and stuck motors get hot.` : `Works with ${percent(v)} of its ${nice(most)} ${unit}.`),
      });
      const link = this.jointAt(piece);
      if (link && !straight) {
        const torque = () => turning(link.joint.at, link.onB, link.joint.axis)[1];
        const teeth = GEARBOX[motor.gears];
        if (teeth) {
          this.add({
            part, what: 'Teeth inside', about: true, read: () => torque() / (teeth * most * 1000),
            says: (v) => (v > 1 ? `${nice(v * teeth)} times its own strength turned it back. ${motor.gears === 'plastic' ? 'Plastic' : 'Even metal'} teeth break then.` : `Up to ${percent(v)} of what ${motor.gears} teeth take.`),
          });
        }
        this.axle(piece, link, axleOf(card, motor));
      }
      this.warmth(d, piece);
    }
  }

  /** Where a shaft comes out of its motor, everything on it bends it most. Some come out on both sides. */
  axle(piece, link, { d, made }) {
    const { axis } = link.joint;
    const links = this.linksOf(piece).filter((l) => l !== link);
    const ends = [1, -1].map((s) => axis.map((v) => v * s)).map((way) => {
      const out = exitOf(piece, link, way);
      return { out, tables: links.map((l) => beyond(l, out, way)) };
    });
    this.add({
      part: piece.part, what: 'Its shaft', about: made === 'plastic', read: () => {
        let worst = 0;
        for (const { out, tables } of ends) {
          const sum = zero();
          links.forEach((l, k) => addTo(sum, multiply(tables[k], l.a === piece ? l.onA : l.onB)));
          const [bend, twist] = turning(out, sum, axis);
          worst = Math.max(worst, shaftStress(d, bend, twist));
        }
        return worst / TAKES[made];
      },
      says: (v) => (v > 1 ? `Bends for good: too much weight too far out, on a ${made} shaft of ${d} mm.` : `${nice(v * TAKES[made])} of ${TAKES[made]} MPa, in ${made} of ${d} mm.`),
    });
  }

  /** Warming up takes minutes, so we also say where it ends if it goes on like this. */
  warmth(d, { part, card }) {
    const cool = COOLING * skinOf(card); // W per °C
    const holds = (card.mass / 1000) * HEAT;            // J per °C
    const check = this.add({
      part, what: 'Heat', about: true, heat: true, careful: (WARM[0] - ROOM) / (WARM[1] - ROOM), smooth: 0,
      degrees: ROOM, watts: 0,
      read: (dt) => {
        const watts = heatOf(d);
        check.watts += (watts - check.watts) * Math.min(1, dt / LAST);
        check.degrees += ((watts - cool * (check.degrees - ROOM)) * dt) / holds;
        check.ends = ROOM + check.watts / cool;
        return (check.ends - ROOM) / (WARM[1] - ROOM);
      },
      says: () => {
        const minutes = Math.max(1, Math.round((3 * holds) / cool / 60));
        const now = `${Math.round(check.degrees)} °C now`;
        if (check.ends < check.degrees + 3) return `${now}.`;
        const ends = check.ends > 200 ? 'far above 200 °C: it burns out' : `about ${Math.round(check.ends)} °C`;
        return `${now}. If it goes on like this for ${minutes} minutes: ${ends}.`;
      },
    });
  }

  // ---- What turns -------------------------------------------------------------------------------

  /** A shaft in two bearings gives two links: forces.js has shared the force out over them already. */
  bearings() {
    for (const link of this.forces.links) {
      const { joint } = link;
      const card = joint?.b.card;
      if (!card?.bearing || !joint.own) continue;
      const type = BEARINGS[joint.b.part.real.split('-')[1]];
      const wide = type ? (type.d + type.D) / 2 : 10;
      const { axis } = joint;
      const { at } = link; // its middle
      const force = () => {
        const w = seenFrom(at, link.onB);
        const along = Math.abs(dot(w, axis));
        const side = Math.sqrt(Math.max(0, dot(w, w) - along ** 2));
        const [tilt] = turning(at, link.onB, axis);
        // The rule for ball bearings that stand still or turn slowly. Tilting presses on balls at the edge.
        return Math.max(side, 0.6 * side + 0.5 * (along + (4 * tilt) / wide));
      };
      this.add({
        part: joint.b.part, what: 'Its balls', about: Boolean(card.unsure), read: () => force() / card.bearing.static,
        says: (v) => (v > 1 ? `${newtons(v * card.bearing.static)}: the balls press dents into it.` : `Carries ${newtons(v * card.bearing.static)} of ${newtons(card.bearing.static)}.`),
      });
    }
  }

  /** Steel shafts, as beams: cut in 24 places, what has to go through each cut? */
  shafts() {
    for (const piece of this.sim.assembled.pieces) {
      if (!piece.card?.shaft) continue;
      const { core: d = piece.card.shaft.d } = piece.card.shaft; // a thread only carries with what is left inside it
      const axis = piece.place.z;
      const long = piece.solids[0].length;
      const links = this.linksOf(piece);
      if (links.length < 2) continue;
      const cuts = Array.from({ length: 24 }, (_, i) => piece.place.at.map((v, k) => v + axis[k] * long * ((i + 0.5) / 24)));
      const parts = links.map((l) => cuts.map((c) => beyond(l, c, axis)));
      this.add({
        part: piece.part, what: 'Bending', read: () => {
          let worst = 0;
          cuts.forEach((at, i) => {
            const sum = zero();
            links.forEach((l, k) => addTo(sum, multiply(parts[k][i], l.a === piece ? l.onA : l.onB)));
            const [bend, twist] = turning(at, sum, axis);
            worst = Math.max(worst, shaftStress(d, bend, twist));
          });
          return worst / TAKES.steel;
        },
        says: (v) => (v > 1 ? `Bends for good: ${nice(v * TAKES.steel)} MPa in steel that takes ${TAKES.steel}.` : `${nice(v * TAKES.steel)} of ${TAKES.steel} MPa, in steel of ${d} mm.`),
      });
    }
  }

  linksOf(piece) { return this.forces.links.filter((l) => l.a === piece || l.b === piece); }

  gears() {
    for (const tooth of this.forces.teeth) {
      if (tooth.belt || tooth.thread) continue;
      for (const wheel of [tooth.a, tooth.b]) {
        const { teeth, size: m, width } = wheel.card.gear ?? { ...(wheel.card.ring ?? wheel.card.rack), teeth: 1000 }; // teeth of a ring are at least as thick as those of a rack
        const wide = Math.min(width, tooth.wide);
        const takes = this.limitOf(wheel.part) * wide * m * toothShape(teeth); // N at the rim
        this.add({
          part: wheel.part, what: 'Its teeth', read: () => tooth.force / takes,
          says: (v) => (v > 1 ? `Teeth break: ${newtons(v * takes)} on teeth that take ${newtons(takes)}.` : `${newtons(v * takes)} on a tooth. It takes ${newtons(takes)}.`),
        });
      }
    }
  }

  /** A nut that pushes, and its rod that gets pressed: too long and thin, and it bends out to the side. */
  threads() {
    for (const tooth of this.forces.teeth) {
      if (!tooth.thread) continue;
      const { a: rod, b: nut, axis } = tooth;
      const { d, length: long } = rod.card.lead;
      const { mean, pitch, core } = threadOf(rod.card.lead);
      const takes = NUT_TAKES * Math.PI * mean * 0.5 * pitch * (nut.card.leadnut.length / pitch);
      this.add({
        part: nut.part, what: 'Its thread', about: true, read: () => tooth.force / takes,
        says: (v) => (v > 1 ? `Wears out fast: ${newtons(v * takes)} on a thread made for ${newtons(takes)}.` : `Pushes with ${newtons(v * takes)}. Its thread is made for ${newtons(takes)}.`),
      });
      const held = this.linksOf(rod).filter((l) => l.kind !== 'thread');
      const middle = nut.card.leadnut.length / 2;
      this.add({
        part: rod.part, what: 'Bending out', about: true, careful: 0.3, bad: 0.7, read: () => {
          const at = this.nutAt(tooth) + middle;
          // The piece between the nut and what holds the rod on the side that is pressed
          const ends = held.map((l) => dot(sub(l.at, rod.place.at), axis));
          const side = ends.filter((e) => (tooth.pushes > 0 ? e < at : e > at));
          if (!side.length || !tooth.pushes) return 0;
          const free = Math.max(d, Math.min(...side.map((e) => Math.abs(at - e))), 0.05 * long);
          return tooth.force / ((Math.PI ** 2 * STEEL * (Math.PI / 64) * core ** 4) / free ** 2);
        },
        says: (v) => (v > 0.7 ? 'Too long and thin for this push: it bends out to the side. Take a thicker rod.' : `Works at ${percent(v)} of what makes it bend out to the side.`),
      });
    }
  }

  /** How far the nut is along its rod now, in mm. */
  nutAt({ a, b, axis }) {
    const { data, bodies, built } = this.sim;
    const [rod, nut] = [a, b].map((p) => { const { centre } = built.mass.get(p); return this.sim.pointOf(bodies.get(p), p.place.at.map((v, i) => (v - centre[i]) / 1000)); });
    const body = bodies.get(a);
    const way = [0, 1, 2].map((i) => data.xmat[9 * body + 3 * i] * axis[0] + data.xmat[9 * body + 3 * i + 1] * axis[1] + data.xmat[9 * body + 3 * i + 2] * axis[2]);
    return 1000 * dot(sub(nut, rod), way);
  }

  // ---- What holds things together ---------------------------------------------------------------

  /** Pieces that touch, with the screws that go through both. */
  screws() {
    const { assembled, built } = this.sim;
    const touches = new Map(); // screw or nut → what it touches: Map piece → contact
    const near = (p, q, c) => { if (!touches.has(p)) touches.set(p, new Map()); touches.get(p).set(q, c); };
    for (const c of assembled.contacts) {
      if (c.a.card?.screw || c.a.card?.nut) near(c.a, c.b, c);
      if (c.b.card?.screw || c.b.card?.nut) near(c.b, c.a, c);
    }
    const all = assembled.pieces.filter((p) => p.card?.screw);
    this.unscrewed = [];
    const worst = new Map(); // screw → what it has to hold, in every place
    for (const link of this.forces.links) {
      if (link.kind !== 'fixed' || link.fastener) continue;
      const mine = all.filter((s) => (reaches(s, link.a, touches) && reaches(s, link.b, touches)));
      if (!mine.length) {
        if (!link.contact?.pin) this.unscrewed.push({ link, a: link.a.part, b: link.b.part, now: 0, most: 0, pull: 0, slide: 0 });
        continue;
      }
      const axis = mine[0].place.z;
      const up = Math.sign(dot(axis, sub(built.mass.get(link.a).centre, built.mass.get(link.b).centre))) || 1;
      const edge = Math.max(1, Math.sqrt(3 * (link.spread[0] + link.spread[4] + link.spread[8]) / link.area) / 2); // from the middle to the edge of where they touch
      const from = mine.map((s) => Math.max(1, length(across(sub(s.place.at, link.at), axis))));
      const load = () => {
        const w = seenFrom(link.at, link.onB);
        const f = dot(w, axis);
        const [tilt, twist] = turning(link.at, link.onB, axis);
        return {
          pull: Math.max(0, f * up) / mine.length + tilt / (mine.length * edge),
          slide: length(across(w.slice(0, 3), axis)) / mine.length + (mine.length > 1 ? twist / from.reduce((a, b) => a + b, 0) : 0),
        };
      };
      for (const s of mine) worst.set(s, [...(worst.get(s) ?? []), load]);
    }
    for (const [screw, loads] of worst) this.addScrew(screw, loads, touches);
  }

  addScrew(screw, loads, touches) {
    const { size: d } = screw.card.screw;
    const { area, head, free } = SCREWS[d];
    const near = [...touches.get(screw)];
    const nut = near.some(([p]) => p.card?.nut);
    // What gives way first, if it is pulled: the thread in plastic, or the plastic under its head
    const bites = nut ? null : near.filter(([p, c]) => p.mesh && c.area > 0.5 * Math.PI * d).sort((a, b) => b[1].area - a[1].area)[0];
    const plastic = near.filter(([p]) => p.mesh).map(([p]) => this.limitOf(p.part));
    const under = plastic.length ? (Math.PI / 4) * (head ** 2 - free ** 2) * Math.min(...plastic) : Infinity;
    const thread = bites ? 0.5 * bites[1].area * 0.58 * this.limitOf(bites[0].part) : Infinity;
    const steel = area * TAKES.screw;
    const weakest = Math.min(steel, under, thread);
    const why = weakest === thread ? 'the thread in the plastic tears out' : weakest === under ? 'its head sinks into the plastic' : 'the steel stretches';
    this.add({
      part: screw.part, what: 'Pulling and sliding', read: () => {
        const shares = loads.map((load) => { const { pull, slide } = load(); return Math.hypot(pull / weakest, (Math.sqrt(3) * slide) / steel); });
        return Math.max(...shares);
      },
      says: (v) => (v > 1 ? `Too much: at ${newtons(weakest)} ${why}.` : `Works at ${percent(v)}. Pulled with more than ${newtons(weakest)}, ${why}.`),
    });
  }

  // ---- Every time -------------------------------------------------------------------------------

  /** After forces.read(). dt: how long ago the last time was, in s. */
  sample(dt) {
    for (const c of this.checks) {
      const v = c.read(dt);
      c.now += (v - c.now) * (c.smooth ? Math.min(1, dt / c.smooth) : 1);
      // Where a motor's heat would end is only a forecast. What counts as "highest so far" is what it really was
      if (c.heat) { c.was = Math.max(c.was ?? 0, (c.degrees - ROOM) / (WARM[1] - ROOM)); c.most = Math.max(c.was, c.now); }
      else if (c.now > c.most) c.most = c.now;
    }
    for (const u of this.unscrewed) {
      const v = size(u.link.onB) + size(seenFrom(u.link.at, u.link.onB).slice(3)) / Math.max(1, Math.sqrt(u.link.area) / 2);
      u.now += (v - u.now) * Math.min(1, dt / SHOCK);
      u.most = Math.max(u.most, u.now);
    }
  }

  /** Forget the highest values. */
  again() {
    for (const c of [...this.checks, ...this.unscrewed]) {
      c.now = c.most = 0;
      if (c.heat) Object.assign(c, { degrees: ROOM, watts: 0, ends: ROOM, was: 0 });
    }
  }
}

export const stateOf = ({ careful, bad }, v) => (v >= bad ? 'bad' : v >= careful ? 'careful' : 'good');

/** Does a screw go through this piece? Not only if it touches: a hole for sliding through is wider. */
function reaches(screw, piece, touches) {
  if (touches.get(screw)?.has(piece)) return true;
  const { size: d, length: long } = screw.card.screw;
  const { at, z } = screw.place;
  // Something with a hole around it, or a hole of a card on its way
  const holes = piece.mesh ? piece.faces.filter((f) => f.kind === 'round' && f.hole).map((f) => ({ at: f.base, axis: f.axis, d: f.diameter }))
    : piece.card.holes.map((h) => ({ at: spotOf(piece.place, h.at), axis: wayOf(piece.place, h.dir), d: h.d }));
  return holes.some((h) => {
    const from = sub(h.at, at);
    const along = dot(from, z);
    return Math.abs(dot(h.axis, z)) > 0.999 && length(across(from, z)) < 0.5 && h.d < 1.5 * d && along > -1 && along < long + 1;
  });
}

/** How a wrench turns at a place: [bending, twisting around the axis], in N·mm. */
function turning(at, w, axis) {
  const m = seenFrom(at, w).slice(3);
  const twist = dot(m, axis);
  return [length(sub(m, axis.map((a) => a * twist))), Math.abs(twist)];
}

const across = (v, axis) => { const a = dot(v, axis); return v.map((x, i) => x - a * axis[i]); };

/** The outside of a part, in m²: only its main bodies, no ears and shafts. */
function skinOf(card) {
  const most = Math.max(...card.solid.map(volumeOf));
  return card.solid.filter((s) => volumeOf(s) > 0.3 * most).reduce((sum, s) => {
    const { min, max } = limitsOf(s);
    const [a, b, c] = max.map((v, i) => (v - min[i]) / 1000);
    return sum + 2 * (a * b + b * c + c * a);
  }, 0);
}

/** The bare shaft of a motor: how thick, and of what. */
function axleOf(card, motor) {
  if (card.axle) return card.axle;
  const rods = card.moves.solid.filter((s) => s.kind === 'rod');
  return { d: Math.min(...rods.map((r) => r.d)), made: (motor.type === 'servo' && motor.gears) || 'steel' };
}

/** Where the shaft leaves the still half: the furthest place of that half close to the axis. */
function exitOf({ place }, { a, joint: { at } }, along) {
  const [way, p] = [wayIn(place, along), spotIn(place, at)];
  const i = way.findIndex((v) => Math.abs(v) > 0.9); // shafts stand straight in their part
  let top = -Infinity;
  for (const s of a.solids) {
    const { min, max } = limitsOf(s);
    const near = p.every((v, k) => k === i || (v > min[k] - 4 && v < max[k] + 4));
    if (near) top = Math.max(top, way[i] > 0 ? max[i] - p[i] : p[i] - min[i]);
  }
  return at.map((v, k) => v + along[k] * top);
}

/** The part of a contact's wrench that comes in beyond a cut: a 6 × 6 table. */
function beyond(layer, cut, axis) {
  const table = new Float64Array(36);
  const inv = inverse3(layer.spread);
  for (let c = 0; c < 6; c++) {
    // "1 along c, around the zero point", seen from the middle of the layer
    const one = zero();
    one[c] = 1;
    const w = seenFrom(layer.at, one);
    spreadOut(layer, inv, w, w.slice(3), (p, push, twist) => {
      if (dot(sub(p, cut), axis) < 0) return;
      const t = cross(p, push);
      for (let i = 0; i < 3; i++) { table[6 * i + c] += push[i]; table[6 * (i + 3) + c] += t[i] + twist[i]; }
    });
  }
  return table;
}
