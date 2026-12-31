// simulation.js — makes a drawn circuit run, and keeps an eye on every part.

import { PARTS } from './parts.js';
import { solveLinear } from './linear.js';
import { Solver } from './solver.js';
import { findNets, pinsOf, splitPin } from './nets.js';

const LOOKS = 5;        // how often per picture we measure
const PATIENCE = 6;     // pictures in a row that something must be wrong before it breaks
const nothing = { stamp() {} };

export class Simulation {
  /** speed: 1 is real time, 0.01 is a hundred times slower. */
  constructor({ speed = 1 } = {}) {
    this.devices = new Map(); // part id → device. Kept while you build, so capacitors stay charged.
    this.speed = speed;
    this.onStep = null; // called after each step with the time, for the graph
    this.reset();
  }

  reset() {
    this.devices.clear();
    this.readings = new Map();
    this.wrong = new Map();
    this.solver = null;
    this.behind = 1;
  }

  /** Call after parts or wires changed. */
  build(circuit) {
    const time = this.solver?.time ?? 0;
    const old = this.solver;
    const oldNets = this.nets;
    this.circuit = circuit;
    this.nets = findNets(circuit);
    const { of, list, zero } = this.nets;
    // Number the nets for the solver; the 0 V net has no equation of its own.
    this.numbers = list.map((_, n) => (n === zero ? -1 : n - (zero >= 0 && n > zero ? 1 : 0)));
    const present = new Set(circuit.parts.map((p) => p.id));
    for (const id of this.devices.keys()) if (!present.has(id)) this.devices.delete(id);
    this.active = [];
    for (const part of circuit.parts) {
      if (!this.devices.has(part.id)) this.devices.set(part.id, PARTS[part.type].model(part.values, part));
      const device = part.broken ? { ...nothing } : this.devices.get(part.id);
      if (!device) continue;
      device.nodes = pinsOf(part).map((pin) => this.numbers[of.get(pin)]);
      device.pins = device.nodes.length;
      this.active.push({ part, device });
    }
    this.solver = new Solver(this.active.map((a) => a.device), list.length - (zero >= 0 ? 1 : 0), { longest: this.longest });
    this.solver.time = time;
    // Start from the voltages we had, so changing one thing doesn't disturb the rest
    if (old) for (const [pin, net] of of) {
      const was = oldNets.of.get(pin);
      if (was !== undefined && this.numbers[net] >= 0) this.solver.volts[this.numbers[net]] = old.voltage(this.oldNumbers[was]);
    }
    this.oldNumbers = this.numbers;
    for (const id of [...this.readings.keys()]) if (!present.has(id)) { this.readings.delete(id); this.wrong.delete(id); }
  }

  /** The longest step still gives a smooth graph and a servo pulse its edges. */
  get longest() { return Math.min(2e-3, 2e-3 * this.speed); }

  setSpeed(speed) {
    this.speed = speed;
    if (this.solver) { this.solver.longest = this.longest; this.solver.jump(); }
  }

  /** A value changed. fresh: the part must be made anew, e.g. another kind of diode. */
  changed(part, fresh) {
    if (fresh) {
      this.devices.delete(part.id);
      this.wrong.delete(part.id);
      this.build(this.circuit);
    }
    this.solver?.jump();
  }

  /**
   * Let "seconds" of real time pass. millis: how long we may calculate. If that is not enough,
   * the circuit runs slower than asked; "behind" says how much (1 = keeps up).
   */
  advance(seconds, { millis = 8, clock = () => performance.now() } = {}) {
    const { solver } = this;
    if (!solver || !this.active.length) return;
    const begin = solver.time;
    const wanted = seconds * this.speed;
    const stop = clock() + millis;
    const each = this.onStep && ((t) => this.onStep(t));
    let late = false;
    for (let k = 1; k <= LOOKS && !late; k++) {
      // Not evenly spaced: with a regular signal we would always look at the same moment of it.
      const goal = begin + wanted * (k === LOOKS ? 1 : (k - 0.5 + 0.8 * (Math.random() - 0.5)) / LOOKS);
      while (solver.time < goal - 1e-10) {
        solver.runTo(goal, { budget: 20, each });
        if (clock() > stop) { late = true; break; }
      }
      this.measure();
    }
    const did = (solver.time - begin) / wanted;
    this.behind += 0.1 * (Math.min(1, did) - this.behind);
    this.look();
  }

  /** Measure all pins, smoothed a little, like a real meter. */
  measure() {
    for (const { part, device } of this.active) {
      const flows = this.solver.currents(device);
      const pins = PARTS[part.type].pins.length;
      const volts = device.nodes.slice(0, pins).map((n) => this.solver.voltage(n));
      let watts = 0;
      for (let i = 0; i < pins; i++) watts += volts[i] * flows[i];
      let r = this.readings.get(part.id);
      if (!r) this.readings.set(part.id, r = { volts, amps: [...flows.slice(0, pins)], watts, new: true });
      const mix = 1 / (LOOKS * 3);
      for (let i = 0; i < pins; i++) {
        r.volts[i] += mix * (volts[i] - r.volts[i]);
        r.amps[i] += mix * (flows[i] - r.amps[i]);
      }
      r.watts += mix * (watts - r.watts);
      r.device = device;
    }
  }

  /** What part.check() and part.show() may ask. */
  reading(part) {
    const r = this.readings.get(part.id);
    const { pins } = PARTS[part.type];
    if (!r) return null;
    const v = (pin) => r.volts[pins.indexOf(pin)];
    return {
      values: part.values, device: r.device, watts: r.device?.watts ?? Math.max(0, r.watts),
      volts: (a, b) => (b === undefined ? v(a) : v(a) - v(b)), amps: (pin) => r.amps[pins.indexOf(pin)],
    };
  }

  /** Check every part. Returns the ones that broke just now. */
  look() {
    this.brokeNow = [];
    for (const { part } of this.active) {
      if (part.broken) continue;
      const measured = this.reading(part);
      if (!measured) continue; // only just added
      const found = PARTS[part.type].check?.(measured) ?? null;
      const before = this.wrong.get(part.id);
      if (!found) { if (before) { before.count -= 1; if (before.count <= 0) this.wrong.delete(part.id); } continue; }
      const count = Math.min(PATIENCE, (before?.count ?? 0) + 1);
      this.wrong.set(part.id, { ...found, count });
      if (found.breaks && count >= PATIENCE) {
        part.broken = found.text;
        this.brokeNow.push(part);
      }
    }
    if (this.brokeNow.length) { this.build(this.circuit); this.solver.jump(); }
    return this.brokeNow;
  }

  /** Something wrong with this part? Only after it lasted a moment. */
  problem(part) {
    if (part.broken) return { state: 'bad', text: part.broken, broken: true };
    const w = this.wrong.get(part.id);
    return w && w.count >= 3 ? w : null;
  }

  /** Voltage of a pin against 0 V, at this very moment. */
  voltageAt(pin) {
    const net = this.nets?.of.get(pin);
    return net === undefined ? 0 : this.solver.voltage(this.numbers[net]);
  }

  /**
   * How much current flows through each wire, from a to b.
   * A net can have several wires to the same place; then the current divides evenly.
   */
  wireCurrents() {
    const result = new Map();
    const { wires } = this.circuit;
    const byNet = new Map();
    for (const wire of wires) {
      const net = this.nets.of.get(wire.a);
      if (!byNet.has(net)) byNet.set(net, []);
      byNet.get(net).push(wire);
    }
    for (const [net, own] of byNet) {
      const { pins } = this.nets.list[net];
      const n = pins.length;
      const at = new Map(pins.map((p, i) => [p, i]));
      const matrix = Array.from({ length: n }, () => new Float64Array(n));
      const right = new Float64Array(n);
      for (let i = 0; i < n; i++) matrix[i][i] = 1e-9;
      for (const { a, b } of own) {
        const [i, j] = [at.get(a), at.get(b)];
        matrix[i][i] += 1; matrix[j][j] += 1; matrix[i][j] -= 1; matrix[j][i] -= 1;
      }
      pins.forEach((pin, i) => {
        const [id, name] = splitPin(pin);
        const part = this.circuit.parts.find((p) => p.id === id);
        if (part.type === 'ground') { matrix[i][i] += 1; return; } // all grounds are joined
        const r = this.readings.get(id);
        right[i] = r ? -r.amps[PARTS[part.type].pins.indexOf(name)] : 0;
      });
      const level = solveLinear(matrix, right, n);
      for (const wire of own) result.set(wire, level ? level[at.get(wire.a)] - level[at.get(wire.b)] : 0);
    }
    return result;
  }
}
