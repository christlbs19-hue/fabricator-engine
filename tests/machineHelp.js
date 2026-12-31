// machineHelp.js — builds small machines for the tests, with the real modeller.
import { loadCad } from '../src/cad/loadCad.js';
import { partOf } from '../src/library/catalogue.js';
import { gearDistance, toothTurn } from '../src/library/gears.js';
import { HERE, putOn, spotOf, wayOf } from '../src/library/place.js';
import { boxAt } from '../src/machine/pieces.js';
import { recordOf } from '../src/machine/record.js';
import { Modeler } from '../src/model/modeler.js';

const cad = await loadCad();
const FLAT = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], normal: [0, 0, 1] };

export class Builder {
  constructor() { this.m = new Modeler(cad); }
  /** A plate or block; frame: where to draw it. Holes: [x, y, d]. */
  plate(w, d, h, { at = [0, 0, 0], holes = [], frame = FLAT, outline } = {}) {
    const face = { ...frame, origin: [0, 1, 2].map((i) => frame.origin[i] + at[i]) };
    const shape = outline ? { kind: 'outline', points: outline } : { kind: 'rectangle', x: 0, y: 0, width: w, height: d, angle: 0 };
    const { parts: [id] } = this.m.commit({ type: 'extrude', frame: face, shapes: [shape], distance: h });
    for (const [x, y, dia] of holes) this.m.commit({ type: 'extrude', part: id, frame: { ...face, origin: face.origin.map((v, i) => v + face.normal[i] * h) }, shapes: [{ kind: 'circle', x, y, diameter: dia }], distance: 0, through: true });
    return id;
  }
  round(d, h, at = [0, 0, 0], frame = FLAT) {
    return this.m.commit({ type: 'extrude', frame: { ...frame, origin: [0, 1, 2].map((i) => frame.origin[i] + at[i]) }, shapes: [{ kind: 'circle', x: 0, y: 0, diameter: d }], distance: h }).parts[0];
  }
  real(id, place = HERE) { return this.m.commit({ type: 'real', real: id, place }).parts[0]; }
  /** Put a real part on a point with its way number "put" (or its name). */
  on(id, goal, put = 0, move = {}) {
    const { puts } = partOf(id);
    return this.real(id, putOn(typeof put === 'number' ? puts[put] : puts.find((p) => p.name === put), goal, move));
  }
  /** The end of the shaft of a motor that is already there: something to put a wheel or arm on. */
  shaftOf(id, other = false) {
    const { real, place } = this.m.part(id);
    const { moves } = partOf(real);
    const { at, axis } = other ? moves.also : moves;
    return { point: spotOf(place, at), normal: wayOf(place, axis) };
  }
  room(parts, more = {}) { this.m.commit({ type: 'room', parts, space: 0.2, screws: 'through', wires: true, ...more }); }
  record() { return recordOf(this.m.parts.map((p) => ({ id: p.id, name: p.name, ...this.m.describe(p) }))); }
}

/** A servo sunk into a plate that lies high on two feet; on it an arm of "long" mm. */
export function servoArm({ long = 60, servo = 'servo-sg90', horn = 'horn-micro' } = {}) {
  const b = new Builder();
  const base = b.plate(70, 40, 5, { at: [0, 0, 30] });
  for (const x of [-30, 30]) b.plate(10, 40, 30, { at: [x, 0, 0] });
  const s = b.on(servo, { point: [0, 0, 35], normal: [0, 0, 1] }, 'Sunk in');
  b.room([s]);
  const h = b.on(horn, b.shaftOf(s));
  const top = b.m.describe(b.m.part(h)).max[2];
  const [x, y] = b.shaftOf(s).point;
  const arm = b.plate(long + 10, 12, 4, { at: [x + long / 2, y, top] });
  return { b, base, s, h, arm };
}

/** Two TT motors on a plate, two wheels, one ball caster. */
export function car() {
  const b = new Builder();
  const plate = b.plate(120, 60, 4, { at: [0, 0, 45] });
  // Motors hang under the plate, lying on their backs, shafts to the sides
  const motors = [1, -1].map((side) => b.on('motor-tt', { point: [-30, side * 20, 45], normal: [0, 0, -1] }, 'Lying'));
  const wheels = motors.map((m) => {
    const outer = [false, true].map((o) => b.shaftOf(m, o)).sort((p, q) => Math.abs(q.point[1]) - Math.abs(p.point[1]))[0];
    return b.on('wheel-65', outer);
  });
  // A block between, so that the ball reaches the floor when the plate is level
  b.plate(30, 24, 22, { at: [45, 0, 23] });
  const caster = b.on('caster-ball', { point: [45, 0, 23], normal: [0, 0, -1] });
  return { b, plate, motors, wheels, caster };
}

/** Drawing on an upright face: x stays x, up is up, and "out" looks to −y. */
export const FRONT = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 0, 1], normal: [0, -1, 0] };

/** The car with two line sensors that look down, on a foot in front. */
export function lineCar() {
  const made = car();
  const { b } = made;
  b.plate(0, 0, 44, { frame: FRONT, at: [0, 22, 0], outline: [[60, 14], [92, 14], [92, 18], [64, 18], [64, 49], [60, 49]] });
  const eyes = [1, -1].map((side) => b.on('line-tcrt', { point: [78, side * 9.5, 14], normal: [0, 0, -1] }, 'Flat'));
  return { ...made, eyes };
}

/** A motor under a plate that turns a small gear, which turns a large one on its own shaft. */
export function gearPair(motor = 'stepper-17') {
  const b = new Builder();
  const plate = b.plate(120, 60, 5, { at: [0, 0, 40], holes: [[30, 0, 5.4]] });
  const m = b.on(motor, { point: [0, 0, 40], normal: [0, 0, -1] }, 'Shaft through');
  b.room([m]);
  const small = b.on('gear-20x1x6x5', b.shaftOf(m), 0, { distance: 8 });
  const shaft = b.on('shaft-5x40', { point: [30, 0, 45], normal: [0, 0, 1] }, 'In a hole', { distance: -10 });
  const z = b.m.part(small).place.at[2];
  const large = b.on('gear-40x1x6x5', { point: [30, 0, z], normal: [0, 0, 1] }, 0, { distance: -0.5, turn: 4.5 });
  return { b, plate, motor: m, small, large, shaft };
}

/** A motor with a small belt pulley, and a large one on a loose shaft 60 mm away. */
export function beltPair() {
  const b = new Builder();
  b.plate(140, 60, 5, { at: [20, 0, 40], holes: [[40, 0, 5.4]] });
  const m = b.on('motor-micro', { point: [0, 0, 40], normal: [0, 0, -1] }, 'Shaft through');
  b.room([m]);
  const small = b.on('pulley-20x7x3', b.shaftOf(m), 0, { distance: 6 });
  b.on('shaft-5x30', { point: [60, 0, 45], normal: [0, 0, 1] }, 'In a hole', { distance: -5 });
  const large = b.on('pulley-60x7x5', { point: [60, 0, b.m.part(small).place.at[2]], normal: [0, 0, 1] }, 0, { distance: -0.5 });
  return { b, motor: m, small, large };
}

/**
 * Four bars, lying flat: a servo that keeps turning drives a short crank; a bar joins it to a long
 * lever. All pins are steel shafts, tight in one part and loose in the other.
 */
export function fourBar({ crank = 15, bar = 50, lever = 35, base = 45 } = {}) {
  const b = new Builder();
  // Where the pins are at the start: crank straight up (+y)
  const [A, D] = [[0, 0], [base, 0]];
  const B = [0, crank];
  const far = Math.hypot(D[0] - B[0], D[1] - B[1]);
  const t = Math.acos((far ** 2 + bar ** 2 - lever ** 2) / (2 * far * bar)) + Math.atan2(D[1] - B[1], D[0] - B[0]);
  const C = [B[0] + bar * Math.cos(t), B[1] + bar * Math.sin(t)];
  const plate = b.plate(100, 40, 5, { at: [20, 0, 40], holes: [[D[0] - 20, 0, 5]] });
  const m = b.on('motor-micro', { point: [0, 0, 40], normal: [0, 0, -1] }, 'Shaft through');
  b.room([m]);
  const link = (p, q, z, holes) => {
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const long = Math.hypot(dx, dy);
    const [u, v] = [[dx / long, dy / long], [-dy / long, dx / long]];
    const at = (s, w) => [p[0] + u[0] * s + v[0] * w, p[1] + u[1] * s + v[1] * w];
    return b.plate(0, 0, 4, { at: [0, 0, z], outline: [at(-5, -5), at(long + 5, -5), at(long + 5, 5), at(-5, 5)], holes: holes.map(([c, d]) => [...c, d]) });
  };
  const one = link(A, B, 46, [[A, 3], [B, 5]]);
  const two = link(B, C, 51, [[B, 5.4], [C, 5]]);
  const three = link(C, D, 46, [[C, 5.4], [D, 5.4]]);
  const pins = [b.on('shaft-5x9', { point: [...B, 46], normal: [0, 0, 1] }, 'Standing'), b.on('shaft-5x9', { point: [...C, 46], normal: [0, 0, 1] }, 'Standing'), b.on('shaft-5x10', { point: [...D, 40], normal: [0, 0, 1] }, 'Standing')];
  return { b, plate, motor: m, one, two, three, pins, points: { A, B, C, D }, sizes: { crank, bar, lever, base } };
}

/** Lets a machine run with its circuit, waiting for the programs like the page does. each(time) every 10 ms. */
export async function runMachine(machine, seconds, each) {
  const { PicoRuns } = await import('../src/circuit/pico/runs.js');
  const { makeWorker } = await import('./picoCircuitThread.js');
  const runs = new PicoRuns(() => {}, makeWorker);
  const { electric, sim } = machine;
  const hasPico = machine.circuit.parts.some((p) => p.type === 'pico');
  const SLICE = 0.005;
  try {
    // First the Pico has to start; the page doesn't wait for that either, but here time should be exact
    if (hasPico) {
      sim.advance(0.03, (dt) => machine.step(dt)); // a real one needs a moment too, until every board has power
      for (let i = 0; i < 4000 && ![...runs.runs.values()].some((r) => r.started); i++) { await runs.goOn(electric, electric.solver.time + SLICE); electric.solver.runTo(electric.solver.time + 1e-6); await new Promise((ok) => { setTimeout(ok, 2); }); }
    }
    const start = sim.time;
    for (let n = 1; sim.time - start < seconds - 1e-9; n++) {
      if (hasPico) await runs.goOn(electric, electric.solver.time + SLICE);
      sim.advance(SLICE, (dt) => machine.step(dt));
      if (n % 4 === 0) machine.look();
      if (n % 2 === 0) each?.(sim.time - start, runs);
    }
    const [run] = runs.runs.values();
    return { state: run?.state, error: run?.error, lines: run?.lines ?? [] };
  } finally { runs.stopAll(); }
}

/**
 * A planetary gearbox on a motor: sun, three planets on a carrier, a ring gear around them. The
 * carrier's shaft comes out on top, through a bearing.
 */
export function planetary({ motor = 'stepper-17', sun = 12, planet = 18, size = 1 } = {}) {
  const b = new Builder();
  const ring = sun + 2 * planet;
  const outside = ring * size + 18;
  const plate = b.plate(outside + 16, outside + 16, 5, { at: [0, 0, 40] });
  const m = b.on(motor, { point: [0, 0, 40], normal: [0, 0, -1] }, 'Shaft through');
  b.room([m]);
  const s = b.on(`gear-${sun}x${size}x6x5`, b.shaftOf(m), 0, { distance: 8 });
  const z = Math.min(b.m.part(s).place.at[2], b.m.describe(b.m.part(s)).min[2]);
  const outer = b.on(`ring-${ring}x${size}x${Math.ceil(z + 6 - 45)}x${outside}`, { point: [0, 0, 45], normal: [0, 0, 1] }, 'Flat');
  const far = gearDistance(sun, planet, size);
  const spots = [0, 120, 240].map((way) => ({ way, x: far * Math.cos((way * Math.PI) / 180), y: far * Math.sin((way * Math.PI) / 180) }));
  const { x } = b.m.part(s).place;
  const turnA = (Math.atan2(x[1], x[0]) * 180) / Math.PI;
  const planets = spots.map(({ way, x: px, y: py }) => b.on(`gear-${planet}x${size}x6x5.3`, { point: [px, py, z], normal: [0, 0, 1] }, 'Flat', { turn: toothTurn({ teethA: sun, turnA, teethB: planet, way }) }));
  const top = Math.max(z + 6, boxAt(partOf(motor).moves.solid, b.m.part(m).place).max[2]) + 1;
  const carrier = b.round(2 * far + 14, 6, [0, 0, top]);
  for (const { x: px, y: py } of [...spots, { x: 0, y: 0 }]) b.m.commit({ type: 'extrude', part: carrier, frame: { ...FLAT, origin: [0, 0, top + 6] }, shapes: [{ kind: 'circle', x: px, y: py, diameter: 5 }], distance: 0, through: true });
  const pins = spots.map(({ x: px, y: py }) => b.on(`shaft-5x${Math.round(top + 6 - z)}`, { point: [px, py, z + 0.5], normal: [0, 0, 1] }, 'Standing'));
  const out = b.on('shaft-5x30', { point: [0, 0, top + 1], normal: [0, 0, 1] }, 'Standing');
  const lid = b.plate(outside + 16, 30, 5, { at: [0, 0, top + 9], holes: [[0, 0, 16]] });
  for (const side of [-1, 1]) b.plate(6, 30, top + 9 - 45, { at: [side * (outside / 2 + 4.5), 0, 45] });
  const bearing = b.on('bearing-625', { point: [0, 0, top + 14], normal: [0, 0, 1] }, 'In a hole');
  return { b, plate, motor: m, sun: s, planets, ring: outer, carrier, pins, out, lid, bearing, teeth: { sun, planet, ring } };
}

/** A lift: a motor under a plate turns a threaded rod; its nut carries a platform that slides on two steel rods. */
export function lift({ motor = 'stepper-17', lead = 8, long = 150, guides = [-35, 35] } = {}) {
  const b = new Builder();
  const base = b.plate(110, 60, 8, { at: [0, 0, 60], holes: guides.map((x) => [x, 0, 8]) });
  const m = b.on(motor, { point: [0, 0, 60], normal: [0, 0, -1] }, 'Shaft through');
  b.room([m]);
  const coupling = b.on('coupling-5-8', b.shaftOf(m), '5 mm side', { distance: 4 });
  const from = b.m.describe(b.m.part(coupling)).max[2] - 14;
  const rod = b.on(`leadscrew-8x${lead}x${long}`, { point: [0, 0, from], normal: [0, 0, 1] }, 'Standing');
  const rails = guides.map((x) => b.on(`shaft-8x${long + 50}`, { point: [x, 0, 60], normal: [0, 0, 1] }, 'Standing'));
  const z = from + 60;
  const platform = b.plate(110, 40, 10, { at: [0, 0, z], holes: [[0, 0, 10.4], ...guides.map((x) => [x, 0, 15])] });
  const nut = b.on(`leadnut-8x${lead}`, { point: [0, 0, z + 10], normal: [0, 0, 1] }, 'Sunk in');
  const slides = guides.map((x) => b.on('bearing-lm8uu', { point: [x, 0, z], normal: [0, 0, 1] }, 'On a rod', { distance: -17 }));
  return { b, base, motor: m, coupling, rod, rails, platform, nut, slides };
}
