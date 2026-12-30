// circuitHelp.js — short ways to write a circuit in the tests.
import { PARTS } from '../src/circuit/parts.js';
import { Simulation } from '../src/circuit/simulation.js';

/** circuit({ R1: ['resistor', { ohms: 100 }] }, 'R1.1-BT1.+ R1.2-BT1.−') */
export function circuit(parts, wires) {
  return {
    name: 'test',
    parts: Object.entries(parts).map(([id, [type, values = {}]]) => ({ id, type, x: 0, y: 0, turn: 0, values: { ...PARTS[type].values, ...values } })),
    wires: wires.trim().split(/\s+/).filter(Boolean).map((w) => { const i = w.indexOf('-'); return { a: w.slice(0, i), b: w.slice(i + 1) }; }),
  };
}

/** Run without looking at the clock. each(time, volts) after every step; volts(pin). */
export function run(c, seconds, { each, longest = 1e-3, prepare } = {}) {
  const sim = new Simulation();
  sim.build(c);
  sim.solver.longest = longest;
  sim.solver.jump();
  prepare?.(sim);
  sim.solver.runTo(seconds, { each: each && ((t) => each(t, (pin) => sim.voltageAt(pin), sim)), budget: 2e6 });
  sim.measure();
  return sim;
}
