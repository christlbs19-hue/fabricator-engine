// machineCircuit.js — a circuit drives a machine, and the machine's sensors feed the circuit.
//
// Both are calculated in step, 1 ms after 1 ms:
//   machine → circuit   how fast each shaft turns, how much current each servo takes, what sensors feel
//   circuit → machine   the current that really flows through each motor, or where a servo should go
// So a motor that is held makes the current rise, the battery sags, and everything gets weaker.
// Nothing here knows about graphics.

import { partOf } from '../library/catalogue.js';
import { coilValues } from '../circuit/movers.js';
import { PARTS } from '../circuit/parts.js';
import { Simulation } from '../circuit/simulation.js';
import { Senses } from './senses.js';

const DEG = 180 / Math.PI;
const MEASURE_EVERY = 7; // steps
const COARSE = 6;        // times less exact for the ripple of motor currents. Their mean stays within 1%, and it is twice as fast.
const DRIVES = new Set(['motor', 'brushless', 'servo', 'stepper', 'solenoid', 'coil']);
const PULSES = 0.05;     // machines with magnets: the circuit is calculated in 20 times finer steps, so that a coil feels each pulse of PWM
const SPINS = new Set(['motor', 'brushless']); // the current in their coils pushes

/** The parts of a circuit that can belong to something on the machine. */
export const canLink = (part) => DRIVES.has(part.type) || Boolean(PARTS[part.type].senses) || part.type === 'potentiometer';

/** What a real part is in a circuit: 'servo', 'distanceSound', … or null. */
export function roleOf(id) {
  const { circuit, motor } = partOf(id);
  if (!circuit || !PARTS[circuit] || !canLink({ type: circuit })) return null;
  return DRIVES.has(circuit) && circuit !== 'coil' && !motor ? null : circuit; // a fan or pump turns nothing here
}

/**
 * Which part of the circuit is which part of the machine? Yours count first (links: { M1: 5 }, or
 * null for "none"). Then the same product, then the same kind, in the order they were added.
 * Returns Map circuit part id → machine part id.
 */
export function linkUp(circuit, record, links = {}) {
  const real = record.parts.filter((p) => p.real && roleOf(p.real));
  const found = new Map();
  const left = new Set(real);
  const take = (part, one) => { found.set(part.id, one.id); left.delete(one); };
  const open = circuit.parts.filter(canLink);
  for (const part of open) {
    const mine = real.find((p) => p.id === links[part.id] && roleOf(p.real) === part.type);
    if (mine && left.has(mine)) take(part, mine);
  }
  const free = () => open.filter((p) => !found.has(p.id) && links[p.id] !== null);
  for (const part of free()) { const same = [...left].find((p) => p.real === part.values.kind); if (same) take(part, same); }
  for (const part of free()) { const same = [...left].find((p) => roleOf(p.real) === part.type); if (same) take(part, same); }
  return found;
}

export class MachineCircuit {
  /** circuit: from the Circuit page. sim: the machine. links: see linkUp(). */
  constructor(circuit, sim, links = {}) {
    this.circuit = structuredClone(circuit);
    this.sim = sim;
    this.links = linkUp(this.circuit, sim.record, links);
    this.senses = new Senses(sim);
    const real = new Map(sim.record.parts.map((p) => [p.id, p.real]));
    for (const part of this.circuit.parts) {
      part.broken = null;
      // The motor on the machine counts, not the one that was chosen in the circuit.
      const kind = real.get(this.links.get(part.id));
      if (kind && 'kind' in part.values) part.values.kind = kind;
      if (kind && part.type === 'coil') Object.assign(part.values, coilValues(kind));
    }
    this.electric = new Simulation({ speed: sim.magnets?.coils.length ? PULSES : 1 });
    this.electric.build(this.circuit);
    this.steps = 0;
    this.connect();
  }

  connect() {
    const { devices } = this.electric;
    this.motors = [];
    this.sensors = [];
    this.coils = [];
    for (const part of this.circuit.parts) {
      const id = this.links.get(part.id);
      const drive = this.sim.drives.find((d) => d.id === id);
      const sense = this.senses.list.find((s) => s.id === id);
      const coil = this.sim.magnets?.coils.find((c) => c.id === id)?.coil;
      if (coil) this.coils.push({ part, coil, device: devices.get(part.id) });
      if (drive) this.motors.push({ part, drive, device: devices.get(part.id) });
      else if (sense) this.sensors.push({ part, sense, device: devices.get(part.id) });
    }
    for (const { part, device } of this.motors) if (SPINS.has(part.type) && !device.coarse) { device.coarse = true; device.flow.fine *= COARSE; }
    for (const d of this.sim.drives) d.wired = null;
    // Motors without a wire get nothing
    const wired = new Set(this.motors.map((m) => m.drive));
    for (const d of this.sim.drives) if (!wired.has(d)) { d.command = d.kind === 'servo' ? d.command : 0; d.on = false; }
    if (this.sim.magnets?.rhythm) this.sim.magnets.rhythm.off = true;
    for (const { coil } of this.sim.magnets?.coils ?? []) coil.driven = 0;
    this.feel();
    for (const m of this.motors) this.tellCircuit(m);
  }

  /** Give the motors and coils back to the sliders. */
  letGo() {
    for (const d of this.sim.drives) { d.wired = null; d.reset(); }
    if (this.sim.magnets?.rhythm) this.sim.magnets.rhythm.off = false;
    for (const { coil } of this.sim.magnets?.coils ?? []) coil.driven = coil.warms = null;
  }

  /** A part of the circuit got a new device: after it was replaced, or the power was switched on anew. */
  renew() { this.electric.build(this.circuit); this.connect(); }

  feel() {
    for (const { part, sense, device } of this.sensors) {
      if (part.type === 'potentiometer') { if (Math.abs(part.values.turn - sense.felt.turn) > 0.05) part.values.turn = sense.felt.turn; }
      else device.felt = sense.felt;
    }
  }

  tellCircuit({ part, drive, device }) {
    if (SPINS.has(part.type)) device.follow(drive.speed);
    if (part.type === 'servo') {
      const { range, linear } = drive.motor;
      const [low, high] = linear ? drive.joint.range.map((v) => v / 1000) : [-1, 1].map((s) => (s * (range ?? 180)) / 2 / DEG);
      const angle = drive.kind === 'round' ? (device.shaft?.angle ?? 0) + (drive.speed * DEG) / 1000 : 180 * ((drive.angle - low) / (high - low)) - 90;
      device.shaft = { angle, amps: drive.uses };
    }
  }

  tellMachine({ part, drive, device }, dt) {
    if (SPINS.has(part.type)) {
      drive.wired = { amps: device.charge / dt };
      device.charge = 0;
    } else if (part.type === 'servo') {
      const { wish, powered, volts } = device;
      drive.on = powered && wish !== null;
      drive.wired = { volts: Math.max(0.1, volts) };
      if (wish === null) return;
      const { range, linear } = drive.motor;
      if (drive.kind === 'round') drive.command = wish;
      else if (linear) { const [low, high] = drive.joint.range; drive.command = (low + ((wish + 1) / 2) * (high - low)) / 1000; }
      else drive.command = (wish * range) / 2 / DEG;
    } else if (part.type === 'stepper') drive.wired = { turned: device.turned, share: device.share };
    else if (part.type === 'solenoid') drive.wired = { share: device.share };
  }

  /** Call after every step of the physics, with how long it was. */
  step(dt) {
    const { electric: { solver } } = this;
    this.senses.step(dt);
    this.feel();
    for (const m of this.motors) this.tellCircuit(m);
    // Moving magnets make a voltage in a coil, and iron near it makes it slower
    for (const { coil, device } of this.coils) { device.back = coil.back; device.henry = coil.air + coil.added; }
    const end = solver.time + dt;
    this.steps += 1;
    if (this.steps % MEASURE_EVERY === 0) {
      // Not always at the end of a step: with a regular signal we would always see the same moment of it.
      solver.runTo(end - dt * Math.random(), { budget: 200 });
      this.electric.measure();
    }
    solver.runTo(end, { budget: 400 });
    for (const m of this.motors) this.tellMachine(m, dt);
    for (const { coil, device } of this.coils) {
      [coil.driven, coil.warms] = [device.charge / dt, device.heat / dt];
      device.charge = device.heat = 0;
    }
  }

  /** Call once per picture: does something break? */
  look() {
    const broke = this.electric.look();
    if (broke.length) this.connect();
    return broke;
  }

  /** All sources together: { volts, amps }. Null without one. */
  get supply() {
    const { active } = this.electric;
    const all = active.filter(({ part }) => ['battery', 'supply'].includes(part.type)).map(({ part }) => this.electric.reading(part)).filter(Boolean);
    return all.length ? { volts: all[0].volts('+', '−'), amps: all.reduce((sum, m) => sum - m.amps('+'), 0) } : null;
  }
}
