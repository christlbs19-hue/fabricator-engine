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

const LEAK = 1e-12;       // S from every connection to 0 V, so loose ends have a voltage too
const ROUNDS = 60;        // guesses per step
const CLOSE = 1e-6;       // V: two guesses are the same
const SMALLEST = 1e-10;   // s

/** One remembered value: the latest one and the two before. */
export class Memory {
  /** fine: a change this small doesn't matter (in its own unit). */
  constructor(value = 0, fine = 0.004) { this.set(value); this.fine = fine; }
  set(value) { this.now = this.one = this.two = this.three = value; }
}

/**
 * A device describes one part:
 *   nodes       which connection each of its pins is on (-1 is 0 V); the solver fills it in
 *   inside      how many extra connections it needs inside itself (they come after its pins)
 *   curved      its line depends on the voltage, so several guesses are needed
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
    this.matrix = Array.from({ length: n }, () => new Float64Array(n));
    this.right = new Float64Array(n);
    this.volts = new Float64Array(n);
    this.guess = new Float64Array(n);
    this.time = 0;
    this.longest = longest;
    this.unsure = 0;        // 0 = every step has an answer, 1 = none has
    this.giveUp = SMALLEST; // steps shorter than this aren't tried any more
    this.jump();
  }

  /** Something changed at once (a switch, a chip): start again with tiny steps. */
  jump() {
    this.fresh = true;
    this.step = Math.max(SMALLEST, Math.min(this.step ?? 1, this.longest * 1e-4));
  }

  // ---- What devices may use in stamp() -------------------------------------------------------

  /** Voltage of a pin of the device that is stamping. */
  v(pin) {
    const node = this.at[pin];
    return node < 0 ? 0 : this.guess[node];
  }

  /** A conductance (1/ohm) between two pins. */
  g(a, b, g) { this.gm(a, b, a, b, g); }

  /** A current from pin a to pin b that is g × (voltage between c and d). */
  gm(a, b, c, d, g) {
    if (this.meter) {
      const i = g * (this.v(c) - this.v(d));
      this.meter[a] += i;
      this.meter[b] -= i;
      return;
    }
    const { at, matrix } = this;
    const [A, B, C, D] = [at[a], at[b], at[c], at[d]];
    if (A >= 0) {
      if (C >= 0) matrix[A][C] += g;
      if (D >= 0) matrix[A][D] -= g;
    }
    if (B >= 0) {
      if (C >= 0) matrix[B][C] -= g;
      if (D >= 0) matrix[B][D] += g;
    }
  }

  /** A fixed current from pin a, through the device, to pin b. */
  i(a, b, i) {
    if (this.meter) {
      this.meter[a] += i;
      this.meter[b] -= i;
      return;
    }
    const [A, B] = [this.at[a], this.at[b]];
    if (A >= 0) this.right[A] -= i;
    if (B >= 0) this.right[B] += i;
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

  stampAll() {
    for (let i = 0; i < this.n; i++) {
      this.matrix[i].fill(0);
      this.matrix[i][i] = LEAK;
    }
    this.right.fill(0);
    for (const d of this.devices) {
      this.at = d.nodes;
      d.stamp(this);
    }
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
    for (let round = 0; round < ROUNDS; round++) {
      this.round = round;
      this.limited = false; // a device sets this when it doesn't trust the guess yet
      this.stampAll();
      const answer = solveLinear(this.matrix, this.right, this.n);
      if (!answer) return false;
      const most = this.difference(answer);
      for (let i = 0; i < this.n; i++) {
        // Still jumping to and fro after many guesses? Then take the middle.
        this.guess[i] = round < 15 ? answer[i] : (answer[i] + this.guess[i]) / 2;
      }
      if (!Number.isFinite(most)) return false;
      if (!this.curved) return true;
      if (most < CLOSE && !this.limited && round > 0) return true;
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
    for (const { nodes, curved } of this.devices) {
      if (!curved) continue;
      const [first] = nodes;
      const [new0, old0] = first < 0 ? [0, 0] : [answer[first], this.guess[first]];
      for (let i = 1; i < nodes.length; i++) {
        const n = nodes[i];
        const now = (n < 0 ? 0 : answer[n]) - new0;
        const was = (n < 0 ? 0 : this.guess[n]) - old0;
        most = Math.max(most, Math.abs(now - was) / (1 + 10 * Math.abs(now)));
      }
    }
    return most;
  }

  get curved() { return (this.isCurved ??= this.devices.some((d) => d.curved)); }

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
      if (bend > 3 && !last) { h = Math.max(SMALLEST, h * Math.max(0.2, 0.8 / Math.sqrt(bend))); continue; }
      const early = this.crossing();
      if (early !== null && early < 0.98 && h > this.longest * 1e-4 && !last && tries < 12) {
        h = Math.max(SMALLEST, h * early);
        continue;
      }
      this.finish(h);
      // Grow at most 2.2 times: the three-moment formula needs that. Steps that were cut short
      // to end at a wanted moment don't make the next ones short.
      this.step = Math.max(h, h * Math.min(2.2, bend > 0 ? 0.85 / Math.sqrt(bend) : 2.2));
      if (bend > 1) this.step = h * Math.max(0.3, 0.85 / Math.sqrt(bend));
      if (this.jumped) this.jump();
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

/** Gauss elimination. Changes both arguments; the answer is in "right". */
export function solveLinear(matrix, right, n) {
  for (let k = 0; k < n; k++) {
    let best = k;
    for (let r = k + 1; r < n; r++) if (Math.abs(matrix[r][k]) > Math.abs(matrix[best][k])) best = r;
    const pivotRow = matrix[best];
    const pivot = pivotRow[k];
    if (!(Math.abs(pivot) > 1e-30)) return null;
    if (best !== k) {
      matrix[best] = matrix[k];
      matrix[k] = pivotRow;
      [right[best], right[k]] = [right[k], right[best]];
    }
    for (let r = k + 1; r < n; r++) {
      const row = matrix[r];
      if (row[k] === 0) continue;
      const f = row[k] / pivot;
      for (let c = k + 1; c < n; c++) row[c] -= f * pivotRow[c];
      right[r] -= f * right[k];
    }
  }
  for (let k = n - 1; k >= 0; k--) {
    const row = matrix[k];
    let sum = right[k];
    for (let c = k + 1; c < n; c++) sum -= row[c] * right[c];
    right[k] = sum / row[k];
  }
  return right;
}
