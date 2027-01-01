// machineMagnets.js — the magnets, coils and iron of a machine: brings their places from the physics
// engine to magnets.js, and the forces back.

import { cross, dot } from '../model/vec.js';
import { rubbing } from './machineModel.js';
import { isMagnetic, magneticsOf } from './magneticParts.js';
import { Magnetic, Magnets } from './magnets.js';
import { circleOf, turned } from './circle.js';
import { Beat, Rhythm, rhythmsFor, Swing } from './rhythm.js';

const MM = 1e-3;
const RUBS = 0.2; // printed plastic on smooth metal: how hard it is to slide, for each N that presses it against the wall

/** Is there anything magnetic in it? */
export const hasMagnets = (pieces) => pieces.some(isMagnetic);

/** A magnet that isn't round is several rods. For what slides, they count as one. */
class Together {
  constructor(things) { Object.assign(this, { things, kind: things[0].kind, piece: things[0].piece, body: things[0].body }); }
  sum(what) { return this.things.reduce((s, t) => s.map((v, i) => v + t[what][i]), [0, 0, 0]); }
  get force() { return this.sum('force'); }
  get at() { return this.sum('at').map((v) => v / this.things.length); }
  get axis() { return this.things[0].axis; }
}

export class MachineMagnets {
  constructor(sim) {
    const { assembled: { pieces, groups }, built } = sim;
    this.sim = sim;
    this.things = [];
    const cores = [];
    const group = new Map(groups.flatMap((list, i) => list.map((p) => [p, i])));
    for (const piece of pieces) {
      const from = built.mass.get(piece)?.centre;
      const mine = magneticsOf(piece).map(({ spec, at, axis, core, across }) => Object.assign(new Magnetic(spec), { piece, core, middle: at, body: sim.bodies.get(piece), spot: at.map((v, i) => (v - from[i]) * MM), way: axis, sideWay: across }));
      this.things.push(...mine);
      if (mine[1]?.core) cores.push(mine);
    }
    const slides = (piece) => { const all = this.things.filter((t) => t.piece === piece); return all.length > 1 ? new Together(all) : all[0] ?? null; };
    this.fields = new Magnets(this.things, { cores, together: (a, b) => group.get(a.piece) === group.get(b.piece) });
    this.coils = this.fields.coils.map((c) => ({ coil: c, core: cores.find(([w]) => w === c)?.[1] ?? null, piece: c.piece, id: c.piece.part.id, share: 0 }));
    this.sliders = sim.joints.filter((j) => j.joint.glides && !j.spin).map((j) => ({ ...j, thing: slides(j.joint.glides), axis: j.piece === j.joint.glides ? j.axis : j.axis.map((v) => -v), swing: new Swing() }));
    for (const s of this.sliders) {
      // On springs it swings by itself, like a child on a swing: small pushes at that speed go furthest
      const mine = groups.find((list) => list.includes(s.thing?.piece)) ?? [];
      const stiff = sim.springs.reduce((k, { joint: { a, b, own } }) => k + (mine.includes(a) || mine.includes(b) ? own.spring.strength * 1000 : 0), 0);
      const mass = mine.reduce((m, p) => m + sim.model.body_mass[sim.bodies.get(p)], 0);
      s.rubs = RUBS * rubbing(s.joint, sim.settings.materials);
      s.swings = stiff ? Math.sqrt(stiff / mass) / 2 / Math.PI : 0; // times per second
    }
    this.turner = sim.joints.some((j) => j.joint.kind === 'turns' && !j.motor);
    this.steps = 0;
    this.read();
    this.waysOf();
    this.circle = this.sliders.some((s) => s.thing) ? null : this.findCircle(group);
    const { settings } = sim;
    if (this.coils.length && !rhythmsFor(this).includes(settings.rhythm?.how)) settings.rhythm = Rhythm.fresh(this);
    this.rhythm = this.coils.length ? new Rhythm(this, settings.rhythm) : null;
    this.beat = new Beat(settings.rhythm?.speed ?? 0);
    this.watch = null; // called after every step, for graphs
  }

  /** Rounds per second of the coils now. 0: there is no rhythm. */
  get tempo() {
    const { rhythm, beat } = this;
    if (!rhythm) return 0;
    return rhythm.off ? beat.speed : rhythm.settings.how === 'hand' ? 0 : rhythm.settings.speed;
  }

  /**
   * For each coil: which way round its current must run so that all of them push the middle piece the same
   * way (way), and so that it pulls the piece towards itself (pulls). turn: its place in the row.
   */
  waysOf() {
    const { coils, fields } = this;
    const slider = this.sliders.find((s) => s.thing);
    const force = () => { fields.magnetise(30); fields.pull(); return slider.thing.force.reduce((s, f, i) => s + f * slider.axis[i], 0); };
    const place = (c) => c.coil.at.reduce((s, v, i) => s + v * slider.axis[i], 0);
    coils.forEach((c, k) => Object.assign(c, { way: 1, pulls: 1, turn: k }));
    if (!slider) return;
    fields.reset();
    const middle = slider.thing.at.reduce((s, v, i) => s + v * slider.axis[i], 0);
    const rest = force();
    for (const c of coils) {
      c.coil.strength[0] = 0.1;
      const more = force() - rest;
      c.coil.strength[0] = 0;
      if (slider.thing.kind === 'magnet' && more < 0) c.way = -1;
      c.pulls = slider.thing.kind === 'magnet' ? c.way * Math.sign(place(c) - middle || 1) : 1;
    }
    [...coils].sort((a, b) => place(a) - place(b)).forEach((c, k) => { c.turn = k; });
  }

  /** Something with magnets that turns, and coils next to it that don't: a motor of your own. */
  findCircle(group) {
    for (const j of this.sim.joints) {
      if (j.joint.kind !== 'turns' || j.motor) continue;
      const side = (piece) => this.things.filter((t) => group.get(t.piece) === group.get(piece));
      // Usually the magnets turn. But the disc can be held, and then the half with the coils turns
      const held = side(j.piece).some((t) => t.kind === 'coil');
      const piece = held ? (j.piece === j.joint.a ? j.joint.b : j.joint.a) : j.piece;
      const rotor = side(piece);
      if (!rotor.length || rotor.some((t) => t.kind === 'coil')) continue;
      const [one] = this.things; // how much higher the machine stands now than where it was built
      const at = j.joint.at.map((v, i) => v * MM + one.at[i] - one.middle[i] * MM);
      const found = circleOf(this.fields, rotor, at, held ? j.axis.map((v) => -v) : j.axis);
      if (!found) continue;
      if (!held) this.onRound(rotor, at, j);
      return { ...found, joint: j, inertia: this.sim.model.dof_M0[j.dof], rotor, at, group: this.sim.assembled.groups.find((list) => list.includes(piece)) };
    }
    return null;
  }

  /** The magnets of a rotor pass the same places in every turn, so the sums for them are done once: see fromRound(). */
  onRound(rotor, at, { axis }) {
    const moves = new Set(rotor);
    const still = this.things.filter((t) => !moves.has(t));
    for (const p of this.fields.pairs) {
      p.wheel = moves.has(p.source) !== moves.has(p.target) && p.target.kind !== 'iron' && [p.source, p.target].every((t) => moves.has(t) || t.kind === 'coil');
    }
    const about = (v, angle) => turned(v.map((x, i) => x - at[i]), axis, angle).map((x, i) => x + at[i]);
    const turn = (angle, things) => { // turns those of the rotor for a moment, and gives back how to undo it
      const old = things.map(({ at: a, axis: b, long, e }) => ({ at: a, axis: b, long, e }));
      for (const t of things) if (moves.has(t)) { t.at = about(t.at, angle); t.axis = turned(t.axis, axis, angle); if (t.long) t.long = turned(t.long, axis, angle); t.e = t.across(); }
      return () => things.forEach((t, i) => Object.assign(t, old[i]));
    };
    const side = Math.abs(axis[0]) < 0.6 ? cross(axis, [1, 0, 0]) : cross(axis, [0, 1, 0]);
    const long = Math.hypot(...side);
    const x = side.map((v) => v / long);
    this.round = { at, axis, x, y: cross(axis, x), body: rotor[0].body, spot: this.sim.spotIn(rotor[0].body, at), angle: 0, rests: still.map((t) => [t, [...t.at, ...t.axis]]), sums: { angle: 0, turn } };
  }

  /** What a coil does to the piece in the middle now, with its core: N, seen in the room. */
  pushOf(c, thing) {
    const sum = [0, 0, 0];
    const isIt = (t) => t === thing || Boolean(thing.things?.includes(t));
    for (const { source, target, force } of this.fields.pairs) {
      const [mine, other] = [[c.coil, c.core].includes(source), [c.coil, c.core].includes(target)];
      if (!(mine && isIt(target)) && !(other && isIt(source))) continue;
      for (let i = 0; i < 3; i++) sum[i] += (mine ? 1 : -1) * force[i];
    }
    return sum;
  }

  /** Where everything is now. */
  read() {
    const { sim } = this;
    const { xmat } = sim.data;
    for (const t of this.things) {
      t.at = sim.pointOf(t.body, t.spot);
      const m = 9 * t.body;
      const turned_ = ([x, y, z]) => [0, 1, 2].map((i) => xmat[m + 3 * i] * x + xmat[m + 3 * i + 1] * y + xmat[m + 3 * i + 2] * z);
      t.axis = turned_(t.way);
      if (t.loops) t.long = turned_(t.sideWay); // a coil that isn't round: where its width goes
      Object.assign(t, sim.motionOf(t.body, t.at));
    }
    if (!this.round) return;
    // How far it has turned is read from the rotor itself: it can hang on several joints, loose on a shaft that turns too
    const { at, axis, x, y, body, spot, rests, sums } = this.round;
    const now = (v) => [0, 1, 2].map((i) => xmat[9 * body + 3 * i] * v[0] + xmat[9 * body + 3 * i + 1] * v[1] + xmat[9 * body + 3 * i + 2] * v[2]);
    const same = (a, b, off) => a.every((v, i) => Math.abs(v - b[i]) < off);
    const seen = now(x);
    const angle = Math.atan2(dot(seen, y), dot(seen, x));
    this.round.angle += Math.atan2(Math.sin(angle - this.round.angle), Math.cos(angle - this.round.angle)); // goes on counting after one turn
    sums.angle = this.round.angle;
    const still = same(now(axis), axis, 1e-6) && same(sim.pointOf(body, spot), at, 1e-7) && rests.every(([t, old]) => same([...t.at, ...t.axis], old, 1e-7));
    this.fields.round = still ? sums : null; // on a robot that moves, every place is new
  }

  /** How far the rotor of a motor of your own has turned: rad. */
  get turned() { return this.round ? this.round.angle : this.sim.data.qpos[this.circle.joint.at]; }

  reset() {
    if (this.round) this.round.angle = 0;
    this.read();
    this.fields.reset();
    this.rhythm?.reset();
    this.beat = new Beat(this.rhythm?.settings.speed ?? 0);
    for (const s of this.sliders) { s.swing.reset(); s.swing.last = null; }
  }

  /** Before every step of the engine: the forces of now, added to what else pulls (your finger). */
  step(dt) {
    const { sim: { data, model }, fields } = this;
    this.read();
    this.rhythm?.step(dt);
    fields.update(dt);
    if (this.rhythm?.off) this.beat.add(this.coils[0].coil.amps, dt);
    const { tempo } = this;
    const push = data.xfrc_applied;
    for (const { body, at, force, torque } of this.things) {
      const [k, c] = [6 * body, 3 * body];
      const arm = [at[0] - data.xipos[c], at[1] - data.xipos[c + 1], at[2] - data.xipos[c + 2]];
      for (let i = 0; i < 3; i++) {
        const [j, l] = [(i + 1) % 3, (i + 2) % 3];
        push[k + i] += force[i];
        push[k + 3 + i] += torque[i] + arm[j] * force[l] - arm[l] * force[j];
      }
    }
    // It rubs as hard as it is pressed sideways: by its weight, and by magnets that don't pull straight
    for (const { thing, dof, at, swing, rubs, axis: first } of this.sliders) {
      if (!thing) continue;
      const m = 9 * thing.body;
      const axis = [0, 1, 2].map((i) => data.xmat[m + 3 * i] * first[0] + data.xmat[m + 3 * i + 1] * first[1] + data.xmat[m + 3 * i + 2] * first[2]); // the machine may stand differently now
      swing.add(data.qpos[at], thing.force.reduce((s, f, i) => s + f * axis[i], 0), dt, tempo ? 1 / tempo : 0.1);
      const { gravity } = model.opt;
      const mass = model.body_mass[thing.body];
      const f = [0, 1, 2].map((i) => thing.force[i] + mass * gravity[i]);
      const along = f[0] * axis[0] + f[1] * axis[1] + f[2] * axis[2];
      model.dof_frictionloss[dof] = rubs * Math.sqrt(Math.max(0, f[0] ** 2 + f[1] ** 2 + f[2] ** 2 - along ** 2)) + 1e-7;
    }
    this.watch?.();
  }
}
