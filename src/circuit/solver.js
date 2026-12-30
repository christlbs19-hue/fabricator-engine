// solver.js — calculates what a circuit does over time.
//
// The idea (nodal analysis, as in professional simulators): at every connection the currents
// must add up to zero. That gives one equation per connection, and solving them together gives
// all voltages. Curved parts such as diodes are replaced by a straight line at the present
// guess; solve, draw a better line, and repeat until nothing changes (Newton's method).
// Parts with a memory, such as capacitors, depend on the moment before, so we go in small steps.
//
// WHY no perfect voltage sources: every part here has some resistance, like real ones. Then one
// equation per connection is enough, and a short circuit gives a large current instead of an error.

import { Equations } from './linear.js';

const LEAK = 1e-12;       // S from every connection to 0 V, so loose ends have a voltage too
const ROUNDS = 60;        // guesses per step
// V: two guesses are the same. Each guess is off by about the square of the one before, so the
// answer itself is then right to a millionth of a volt.
const CLOSE = 3e-5;
const SMALLEST = 1e-10;   // s
const TINY = 1e-4;        // the shortest first step after a jump, as a share of the longest step

/** One remembered value: the latest one and the two before. */
export class Memory {
  /** fine: a change this small doesn't matter (in its own unit). */
  constructor(value = 0, fine = 0.004) { this.set(value); this.fine = fine; }
  set(value) { this.now = this.one = this.two = this.three = value; }
}

/** A device with its connections, or everything that it consists of. */
const singles = (device, nodes) => (device.members ? device.members(nodes).flatMap((m) => singles(m.device, m.nodes)) : [{ device, nodes }]);

/**
 * A device describes one part:
 *   nodes       which connection each of its pins is on (-1 is 0 V); the solver fills it in
 *   inside      how many extra connections it needs inside itself (they come after its pins)
 *   curved      its line depends on the voltage, so several guesses are needed
 *   members(nodes)  [{ device, nodes }] if it consists of several (see "together" in models.js)
 *   memories    [Memory]
 *   stamp(s)    says what it does, with s.g, s.i and s.gm
 *   after(s)    a step is final: update states. Returns true if something jumped.
 *   watch(s)    numbers whose change of sign must be hit exactly, e.g. a comparator
 *   soonest(t)  the next moment at which it wants a step to end
 */
export class Solver {
  constructor(devices, connections, { longest = 1e-3 } = {}) {
    this.devices = devices;
    let n = connections;
    for (const d of devices) {
      d.pins ??= d.nodes.length;
      d.nodes = d.nodes.slice(0, d.pins);
      for (let i = 0; i < (d.inside ?? 0); i++) d.nodes.push(n++);
    }
    this.n = n;
    const all = devices.flatMap((d) => singles(d, d.nodes));
    this.bent = all.filter((d) => d.device.curved);
    this.straight = all.filter((d) => !d.device.curved);
    const late = new Uint8Array(n);
    for (const { nodes } of this.bent) for (const node of nodes) if (node >= 0) late[node] = 1;
    this.equations = new Equations(n, late);
    this.volts = new Float64Array(n);
    this.guess = new Float64Array(n);
    this.time = 0;
    this.longest = longest;
    this.start = TINY;
    this.second = false; // is this the first step that can be checked after a jump?
    this.unsure = 0;        // 0 = every step has an answer, 1 = none has
    this.giveUp = SMALLEST; // steps shorter than this aren't tried any more
    this.jump();
  }

  /** Something changed at once (a switch, a chip): start again with tiny steps. */
  jump() {
    this.fresh = true;
    this.step = Math.max(SMALLEST, Math.min(this.step ?? 1, this.longest * this.start));
  }

  /**
   * How long may the first step after a jump be? For it we can't measure a mistake, but for the next
   * one we can. So we learn it from jump to jump: carefully longer, much quicker shorter.
   * WHY: a motor driver jumps 2000 times per second, and each time costs many tiny steps.
   */
  learn(bend) {
    if (bend > 1) this.start = Math.max(TINY, (0.3 * this.start) / Math.sqrt(bend));
    else if (bend < 0.3) this.start = Math.min(300 * TINY, this.start * 1.3);
    this.second = false;
  }

  // ---- What devices may use in stamp() -------------------------------------------------------

  /** Voltage of a pin of the device that is stamping. */
  v(pin) {
    const node = this.at[pin];
    return node < 0 ? 0 : this.guess[node];
  }

  /** A conductance (1/ohm) between two pins. */
  g(a, b, g) {
    if (this.meter) { this.gm(a, b, a, b, g); return; }
    const { at, n, equations } = this;
    const A = at[a];
    const B = at[b];
    if (A >= 0) equations.add(A * n + A, g);
    if (B >= 0) equations.add(B * n + B, g);
    if (A >= 0 && B >= 0) { equations.add(A * n + B, -g); equations.add(B * n + A, -g); }
  }

  /** A current from pin a to pin b that is g × (voltage between c and d). */
  gm(a, b, c, d, g) {
    if (this.meter) {
      const i = g * (this.v(c) - this.v(d));
      this.meter[a] += i;
      this.meter[b] -= i;
      return;
    }
    const { at, n, equations } = this;
    const A = at[a] * n;
    const B = at[b] * n;
    const C = at[c];
    const D = at[d];
    if (A >= 0) {
      if (C >= 0) equations.add(A + C, g);
      if (D >= 0) equations.add(A + D, -g);
    }
    if (B >= 0) {
      if (C >= 0) equations.add(B + C, -g);
      if (D >= 0) equations.add(B + D, g);
    }
  }

  /** A fixed current from pin a, through the device, to pin b. */
  i(a, b, i) {
    if (this.meter) {
      this.meter[a] += i;
      this.meter[b] -= i;
      return;
    }
    const A = this.at[a];
    const B = this.at[b];
    if (A >= 0) this.equations.right[A] -= i;
    if (B >= 0) this.equations.right[B] += i;
  }

  /** A voltage source with its own resistance: pin a is "volts" above pin b. */
  source(a, b, volts, ohms) {
    this.g(a, b, 1 / ohms);
    this.i(a, b, -volts / ohms);
  }

  /** Speed of change of a remembered value = first × now + rest. */
  get first() { return this.c0; }
  rest(memory) { return this.c1 * memory.one + this.c2 * memory.two; }

  // ---- Solving -------------------------------------------------------------------------------

  /** Write down what these devices do. */
  stamp(devices) {
    for (const { device, nodes } of devices) {
      this.at = nodes;
      device.stamp(this);
    }
  }

  /** All voltages for the present guess. quick: the straight parts are settled. */
  answer(quick) {
    const { equations } = this;
    if (quick) {
      equations.again();
      this.stamp(this.bent);
      const found = equations.finish();
      if (found) return found;
    }
    equations.clear(LEAK);
    this.stamp(this.straight);
    this.stamp(this.bent);
    return equations.solve();
  }

  /** Find the voltages after one step of h seconds. Returns false if no answer was found. */
  solve(h) {
    // Speed of change from three moments (BDF2). r = 0 uses two, for right after a jump.
    // WHY this one: it doesn't invent wobbles after a switch, and hardly damps real ones.
    const r = this.fresh ? 0 : h / this.before;
    this.r = r;
    this.h = h;
    this.c0 = (1 + 2 * r) / (1 + r) / h;
    this.c1 = -(1 + r) / h;
    this.c2 = (r * r) / (1 + r) / h;
    this.next = this.time + h;
    this.guess.set(this.volts);
    for (const d of this.devices) d.begin?.(this);
    this.equations.clear(LEAK);
    this.stamp(this.straight);
    const quick = this.equations.settle();
    for (let round = 0; round < ROUNDS; round++) {
      this.round = round;
      this.limited = false; // a device sets this when it doesn't trust the guess yet
      const answer = this.answer(quick);
      if (!answer) return false;
      const most = this.difference(answer);
      for (let i = 0; i < this.n; i++) {
        // Still jumping to and fro after many guesses? Then take the middle.
        this.guess[i] = round < 15 ? answer[i] : (answer[i] + this.guess[i]) / 2;
      }
      if (!Number.isFinite(most)) return false;
      if (!this.bent.length) return true;
      if (most < CLOSE && !this.limited) return true;
    }
    return false;
  }

  /**
   * How far the new answer is from the guess.
   * WHY only across each curved part, not against 0 V: a second battery with a circuit of its own
   * isn't connected to 0 V. All its voltages can drift together, which changes nothing, but
   * then the guesses would never settle.
   */
  difference(answer) {
    let most = 0;
    for (const { nodes } of this.bent) {
      const first = nodes[0];
      const new0 = first < 0 ? 0 : answer[first];
      const old0 = first < 0 ? 0 : this.guess[first];
      for (let i = 1; i < nodes.length; i++) {
        const n = nodes[i];
        const now = (n < 0 ? 0 : answer[n]) - new0;
        const was = (n < 0 ? 0 : this.guess[n]) - old0;
        most = Math.max(most, Math.abs(now - was) / (1 + 10 * Math.abs(now)));
      }
    }
    return most;
  }

  /** How far the memories are from a straight continuation, compared with what we allow. */
  bend() {
    if (this.fresh) return 0;
    let worst = 0;
    for (const d of this.devices) {
      for (const m of d.memories ?? []) {
        const straight = m.one + this.r * (m.one - m.two);
        worst = Math.max(worst, Math.abs(m.now - straight) / (m.fine + 0.003 * Math.abs(m.now)));
      }
    }
    return worst;
  }

  /** Go on until the time "end". budget: stop earlier after so many steps. Returns steps used. */
  runTo(end, { budget = Infinity, each = null } = {}) {
    let used = 0;
    while (this.time < end - SMALLEST / 2 && used < budget) {
      this.oneStep(end);
      used++;
      each?.(this.time);
    }
    return used;
  }

  oneStep(end) {
    let soonest = end;
    for (const d of this.devices) if (d.soonest) soonest = Math.min(soonest, d.soonest(this.time));
    const left = Math.max(SMALLEST, soonest - this.time);
    let h = Math.min(this.step, this.longest, left);
    let before = 9;
    let cut = 0; // how long the step was before something had to be hit exactly
    for (let tries = 0; ; tries++) {
      const found = this.solve(h);
      const last = h <= SMALLEST * 2 || tries > 60;
      if (!found && !last && h > this.giveUp) { h = Math.max(SMALLEST, h / 6); continue; }
      // No answer, even for the smallest step: some impossible wirings have none. Go on with
      // larger and larger steps, rather than stand still. The page says that it isn't exact.
      this.unsure = found ? this.unsure * 0.98 : Math.min(1, this.unsure + 0.05);
      this.giveUp = found ? SMALLEST : Math.min(this.longest, Math.max(this.giveUp, h) * 8);
      this.remember();
      const bend = this.bend();
      if (this.second && !this.fresh) this.learn(bend);
      if (bend > 3 && !last) { h = Math.max(SMALLEST, h * Math.max(0.2, 0.8 / Math.sqrt(bend))); continue; }
      const early = this.crossing();
      if (early !== null && early < 0.98 && h > this.longest * 1e-4 && !last && tries < 12) {
        // In a shorter step it happens at the same part of it? Then it happened at once.
        const atOnce = Math.abs(early - before) < 0.05;
        before = early;
        cut ||= h;
        h = Math.max(SMALLEST, atOnce ? this.longest * 1e-4 : h * early);
        continue;
      }
      this.finish(h);
      // Grow at most 2.2 times: the three-moment formula needs that. Steps that were cut short
      // to end at a wanted moment don't make the next ones short.
      this.step = Math.max(h, h * Math.min(2.2, bend > 0 ? 0.85 / Math.sqrt(bend) : 2.2));
      if (bend > 1) this.step = h * Math.max(0.3, 0.85 / Math.sqrt(bend));
      if (this.jumped) { this.step = Math.max(this.step, cut); this.jump(); }
      if (!found) this.step = this.giveUp;
      return;
    }
  }

  /** Let devices work out what they have to remember, from the new voltages. */
  remember() {
    for (const d of this.devices) {
      this.at = d.nodes;
      d.remember?.(this);
    }
  }

  /** Which part of the step has passed when a watched number changes sign? null: none does. */
  crossing() {
    let early = null;
    for (const d of this.devices) {
      if (!d.watch) continue;
      this.at = d.nodes;
      d.watched = d.watch(this);
      d.watched.forEach((now, k) => {
        const was = d.wasWatched?.[k];
        if (was === undefined || was === 0 || Math.sign(was) === Math.sign(now)) return;
        // A little past it, so that it has really changed.
        const part = was / (was - now) + 0.002;
        early = Math.min(early ?? 1, part);
      });
    }
    return early;
  }

  finish(h) {
    this.time += h;
    this.volts.set(this.guess);
    this.before = h;
    this.second = this.fresh;
    this.fresh = false;
    this.jumped = false;
    for (const d of this.devices) {
      for (const m of d.memories ?? []) { m.three = m.two; m.two = m.one; m.one = m.now; }
      this.at = d.nodes;
      if (d.after?.(this)) this.jumped = true;
      if (d.watch) d.wasWatched = d.watched;
    }
  }

  /** The current that flows INTO each pin of a device, in A. */
  currents(device) {
    this.guess.set(this.volts);
    this.at = device.nodes;
    this.meter = new Float64Array(device.nodes.length);
    // Put the memories back to before the last step, so the stamp describes that step.
    const kept = (device.memories ?? []).map((m) => [m.one, m.two]);
    for (const m of device.memories ?? []) { m.one = m.two; m.two = m.three; }
    device.stamp(this);
    const { meter } = this;
    this.meter = null;
    (device.memories ?? []).forEach((m, i) => { [m.one, m.two] = kept[i]; });
    return meter;
  }

  voltage(node) { return node < 0 ? 0 : this.volts[node]; }
}
