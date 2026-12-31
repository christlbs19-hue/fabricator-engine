// rhythm.js — when each coil is on, and which way its current runs.
//
//   turns: one coil after the other. For iron: it can only be pulled, so each coil waits for its turn.
//   both:  all coils at once, and then all the other way round. For a magnet: one pulls while the other pushes.
//   circle: for something round. The field runs around, and the magnets run after it, see circle.js.
//   hand:  a slider for every coil.

import { circleLevels, holdOf, SHARE, startOf } from './circle.js';

export const RHYTHMS = { both: 'Pull and push', turns: 'Take turns', circle: 'Round and round', hand: 'By hand' };
export const SPEEDS = [1, 1000]; // times per second

/** Which rhythms can move this machine. */
export const rhythmsFor = ({ circle }) => (circle ? ['circle', 'hand'] : ['both', 'turns', 'hand']);

/** What each of n coils gets at a time: −1 … 1. phase: 0 … 1 through one round. share: how much of its time a coil is on. */
export function levelsAt(how, phase, share, n) {
  return Array.from({ length: n }, (_, k) => {
    if (how === 'turns') return Math.floor(phase * n) === k && phase * n - k < share ? 1 : 0;
    const half = phase * 2;
    return half < 1 ? Number(half < share) : -Number(half - 1 < share);
  });
}

/** Drives the coils of a machine by itself, as if a perfect switch sat behind each of them. */
export class Rhythm {
  /** magnets: a MachineMagnets. settings: { how, speed, share, volts, hand: { id }, swapped: { id }, back: the other way round }, see fresh(). */
  constructor(magnets, settings) {
    this.magnets = magnets;
    this.settings = settings;
    this.reset();
    this.off = false; // a circuit drives instead
  }

  /** Good numbers to begin with, for these coils and what is between them. */
  static fresh(magnets) {
    const { coils, sliders, things, circle } = magnets;
    const mover = sliders.find((s) => s.thing)?.thing;
    const pulls = mover ? mover.kind === 'magnet' : things.some((t) => t.kind === 'magnet');
    if (circle) {
      const share = SHARE;
      const most = Math.min(...coils.map(({ coil: { spec } }) => spec.mostAmps * spec.ohms)) / Math.sqrt(share);
      return { how: 'circle', speed: 5, share, volts: Math.max(0.1, Math.min(12, Math.floor(most * 8.5) / 10)), hand: {}, swapped: {} };
    }
    // Coils that take turns rest in between, so they can take more while they are on
    const rests = pulls ? 1 : Math.sqrt(coils.length);
    const volts = rests * Math.min(...coils.map(({ coil: { spec } }) => spec.mostAmps * spec.ohms)) || 3;
    const swings = sliders.find((s) => s.swings)?.swings;
    const speed = magnets.turner ? (pulls ? 10 : 5) : swings ? Number(Math.max(1, swings).toPrecision(2)) : 50; // a crank has to get going first
    return { how: pulls ? 'both' : 'turns', speed, share: 1, volts: Math.max(0.1, Math.min(12, Math.floor(volts * 8.5) / 10)), hand: {}, swapped: {} };
  }

  /** The slow start for something round, see startOf(). */
  get start() {
    const { settings: { volts, share }, magnets: { circle, coils } } = this;
    return startOf(circle, holdOf(circle, share) * Math.min(...coils.map(({ coil }) => volts / coil.ohms)));
  }

  reset() {
    this.phase = 0;
    this.pace = 0;
  }

  step(dt) {
    if (this.off) return;
    const { settings: { how, speed, share, volts, hand, swapped, back }, magnets: { coils, circle } } = this;
    const around = how === 'circle' && circle;
    if (around && speed > this.pace) {
      const { begin, gains } = this.start;
      this.pace = Math.min(speed, Math.max(begin, this.pace) + gains * dt);
    } else this.pace = speed;
    this.phase = (this.phase + this.pace * dt) % 1;
    const levels = how === 'hand' ? null : around ? circleLevels(circle, back ? -this.phase : this.phase, share) : levelsAt(how, this.phase, share, coils.length);
    coils.forEach((c, k) => {
      const level = levels ? (around ? levels[k] : levels[c.turn ?? k] * (how === 'turns' ? c.pulls : c.way)) : hand[c.id] ?? 0;
      c.level = level * (swapped[c.id] ? -1 : 1);
      c.coil.volts = volts * c.level;
    });
  }
}

/** How often per second the current of a coil starts anew: for a circuit, where only its program knows the rhythm. */
export class Beat {
  /** speed: what we believe until we have heard it. */
  constructor(speed) { Object.assign(this, { speed, most: 0, on: false, since: 0 }); }
  add(amps, dt) {
    this.since += dt;
    this.most = Math.max(Math.abs(amps), this.most * (1 - dt / 0.5));
    if (this.since * this.speed > 2) this.speed = 1 / this.since; // it became slower, or stopped
    if (this.on && amps < 0.15 * this.most) this.on = false;
    if (this.on || amps < 0.6 * this.most || amps < 1e-4) return;
    this.on = true;
    if (this.heard) this.speed = 1 / this.since;
    this.heard = true;
    this.since = 0;
  }
}

/** How far something went to and fro, and what pushed it, in the last rounds. Call after every step. */
export class Swing {
  constructor() { this.reset(); }
  reset() { Object.assign(this, { from: Infinity, to: -Infinity, force: 0, time: 0, turns: 0, side: 0, last: null }); }
  /** round: s. One round of the rhythm, or a while if there is none. */
  add(x, force, dt, round) {
    this.from = Math.min(this.from, x);
    this.to = Math.max(this.to, x);
    this.force = Math.max(this.force, Math.abs(force));
    this.time += dt;
    if (this.time < Math.max(3 * round, 0.01)) return;
    const last = { far: this.to - this.from, middle: (this.to + this.from) / 2, force: this.force };
    this.reset();
    this.last = last;
  }
}
