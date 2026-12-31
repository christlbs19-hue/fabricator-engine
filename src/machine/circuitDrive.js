// circuitDrive.js — the circuit of the Circuit page while it drives the machine: opens it, runs its
// programs in step with the physics, and keeps what you change.

import { PicoRunner } from '../circuit/pico/runner.js';
import { keepChange, openKept } from '../circuit/store.js';
import { MachineCircuit } from './machineCircuit.js';

const SLICE = 0.005; // s: after this time a program gets news from its sensors
const FINE = 0.0005; // s: the same with electromagnets. Those take much longer to calculate, so we look at the clock more often

export class CircuitDrive {
  /** changed(id): there is news from a Pico. */
  constructor(changed) {
    this.runner = new PicoRunner(changed);
    this.close();
  }

  /** Throws an Error if there is no such circuit any more. */
  open(sim, name, links) {
    this.close();
    this.circuit = openKept(name);
    Object.assign(this, { sim, links, name });
    this.start();
  }

  start() {
    this.runner.stopAll();
    this.machine = new MachineCircuit(this.circuit, this.sim, this.links);
    this.pico = this.machine.circuit.parts.find((p) => p.type === 'pico') ?? null;
  }

  /** Call this before the simulation is thrown away. */
  close() {
    this.runner.stopAll();
    this.machine?.letGo();
    Object.assign(this, { machine: null, circuit: null, pico: null, name: null });
  }

  /** Keep a changed value of a part, e.g. the program. */
  change(id, key, value) {
    for (const { parts } of [this.circuit, this.machine.circuit]) parts.find((p) => p.id === id).values[key] = value;
    keepChange(this.circuit);
  }

  /** Let the world go on, but calculate no longer than "millis". Returns how many seconds passed. */
  async advance(seconds, millis) {
    const { machine, sim, runner } = this;
    const { electric } = machine;
    const most = sim.magnets ? FINE : SLICE;
    const stop = performance.now() + millis;
    let done = 0;
    while (done < seconds - 1e-9 && performance.now() < stop) {
      const slice = Math.min(most, seconds - done);
      if (this.pico) await runner.goOn(electric, electric.solver.time + slice);
      if (this.machine !== machine) return done; // meanwhile it was built anew
      sim.advance(slice, (dt) => machine.step(dt));
      done += slice;
    }
    machine.look();
    return done;
  }
}
