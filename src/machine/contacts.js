// contacts.js — tells MuJoCo how each thing grips and bounces against each other one. The rules are in
// parts/touch.js.
//
// WHY not simply a number on every shape: MuJoCo makes the grip of two shapes from their own numbers, always
// the higher one. Teflon would grip rubber like rubber. So every shape carries what it does on the FLOOR, and
// where two others would touch in a different way than MuJoCo makes of it, that pair is written down by itself.

import { bounceOf, dampingFor, gripOf, swingOf } from '../parts/touch.js';

const n = (v) => Number(v.toPrecision(5));
const SPIN = 0.003; // grip against turning on the spot, m
const SAME = 0.03;  // grip or bounce that differ less than this count as the same
const QUIET = 0.1;  // m/s: a slower knock doesn't bounce: that is half a millimetre high
const HOLD = 10;    // so many times 1/swing is the speed remembered: three bounces
const LOWEST = 0.15; // less bounce than that is none
const MOST = 4000;  // pairs: more would take longer to look through than they are worth

export class Contacts {
  /** floor: see floorOf(). usual: it is the wooden table. kilos: of the whole machine. small, step: see buildMachine(). */
  constructor({ floor, usual, kilos, step, small }) {
    Object.assign(this, { floor, usual, kilos, small, list: [], fastest: small ? 1 / (2 * step) : 400 });
    this.hard = small ? `solimp="0.99 0.999 0.0005"` : '';
    this.plain = small ? [2 * step, 1] : [0.006, 1]; // what it is without any bounce
  }

  /** How two of them touch. */
  between(a, b) {
    const grip = gripOf(a.stuff, b.stuff);
    if (!(a.own || a.thing || b.own || b.thing || (b.ground && !this.usual))) return { grip, bounce: 0, spring: this.plain };
    const bounce = bounceOf(a.stuff, b.stuff);
    const swing = swingOf(a.stuff, b.stuff, { kilos: Math.min(a.kilos ?? this.kilos, b.kilos ?? this.kilos), size: Math.min(a.size, b.size ?? a.size), fastest: this.fastest });
    const damped = dampingFor(bounce);
    return { grip, bounce, swing, spring: [1 / (damped * swing), damped] };
  }

  /** One shape: { name, body, stuff: { grip, bounce, stiffness }, own, thing, size, kilos, rolls }. Gives the text for its geom. */
  add(shape) {
    const { grip, spring } = shape.floor = this.between(shape, { stuff: this.floor, ground: true });
    this.list.push(shape);
    return `friction="${n(grip)} ${SPIN} ${shape.rolls ?? 0.0001}" solref="${spring.map(n).join(' ')}"`;
  }

  /** Those that MuJoCo would get wrong. never: pairs of bodies that don't bump, as "a,b". */
  pairs(never) {
    const found = [];
    this.written = [];
    const { list } = this;
    for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) {
      const [a, b] = [list[i], list[k]];
      if (a.body === b.body || !(a.own || b.own || a.thing || b.thing) || never.has([a.body, b.body].sort().join())) continue;
      const real = this.between(a, b);
      const first = Boolean(a.thing) === Boolean(b.thing) ? null : a.thing ? b : a; // a machine against a thing: the machine decides
      const grip = first ? first.floor.grip : Math.max(a.floor.grip, b.floor.grip);
      const bounce = first ? first.floor.bounce : (a.floor.bounce + b.floor.bounce) / 2;
      if (Math.abs(grip - real.grip) < SAME && Math.abs(bounce - real.bounce) < SAME) continue;
      const rolls = Math.max(a.rolls ?? 0.0001, b.rolls ?? 0.0001);
      found.push({ far: Math.abs(grip - real.grip) + Math.abs(bounce - real.bounce), a, b, real, text: `<pair name="pair${found.length}" geom1="${a.name}" geom2="${b.name}" condim="${this.small ? 6 : 4}" friction="${n(real.grip)} ${n(real.grip)} ${SPIN} ${rolls} ${rolls}" solref="${real.spring.map(n).join(' ')}" ${this.hard}/>` });
    }
    if (found.length > MOST) found.sort((a, b) => b.far - a.far).length = MOST;
    this.written = found.map((f) => ({ ...f, name: f.text.match(/name="(\w+)"/)[1] }));
    return found.map((f) => f.text).join('');
  }
}

/**
 * Something that lies still must lie still. A springy contact would let it tremble for ever, by a few mm/s, and
 * every balance sensor on it would feel that. So below a small speed nothing bounces, as in reality.
 * WHY the speed is remembered for a moment: at the deepest point of a real bounce it is 0 too.
 */
export class Bounces {
  /** contacts: Contacts of this model. id(kind, name): its number in MuJoCo, kind is 'geom' or 'pair'. */
  constructor(contacts, model, id) {
    const list = [];
    const row = (real) => ({ live: real.spring, still: [1 / real.swing, 1], hold: HOLD / real.swing, speed: 0, on: true });
    for (const s of contacts.list) if (s.floor.bounce > LOWEST) { const g = id('geom', s.name); list.push({ ...row(s.floor), g, a: model.geom_bodyid[g], size: s.size }); }
    for (const { name, real, a, b } of contacts.written) if (real.bounce > LOWEST) list.push({ ...row(real), p: id('pair', name), a: model.geom_bodyid[id('geom', a.name)], b: model.geom_bodyid[id('geom', b.name)], size: (a.size + b.size) / 2 });
    Object.assign(this, { model, list, were: null });
  }

  reset() { this.were = null; for (const c of this.list) { c.speed = 0; if (!c.on) this.set(c, true); } }

  set(c, on) {
    c.on = on;
    const spring = on ? c.live : c.still;
    if (c.g !== undefined) this.model.geom_solref.set(spring, 2 * c.g);
    else this.model.pair_solref.set(spring, 2 * c.p);
  }

  /** Before every step. */
  step({ xipos: at, cvel }, dt) {
    if (!this.list.length) return;
    const { were } = this;
    if (!were) { this.were = Float64Array.from(at); return; }
    for (const c of this.list) {
      const [a, b] = [3 * c.a, 3 * c.b];
      let v;
      if (c.b === undefined) v = Math.abs(at[a + 2] - were[a + 2]) / dt; // only up and down: along the floor it may slide
      else v = Math.hypot(at[a] - were[a] - at[b] + were[b], at[a + 1] - were[a + 1] - at[b + 1] + were[b + 1], at[a + 2] - were[a + 2] - at[b + 2] + were[b + 2]) / dt;
      v += Math.hypot(cvel[2 * a], cvel[2 * a + 1]) * c.size;
      if (b === b) v += Math.hypot(cvel[2 * b], cvel[2 * b + 1]) * c.size;
      c.speed = Math.max(v, c.speed * (1 - Math.min(1, dt / c.hold)));
      if (c.speed > QUIET !== c.on) this.set(c, !c.on);
    }
    were.set(at);
  }
}
