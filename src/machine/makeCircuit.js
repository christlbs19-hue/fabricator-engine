// makeCircuit.js — a complete circuit for a machine: a Pico, power, drivers, all motors and sensors,
// wired up, and with a first program (starterProgram.js). Everything can be changed afterwards.
//
// The pins are chosen so that it also works on a real Pico:
//   GP4, GP5     the two wires of I2C, for boards that share them
//   GP26 to 28   the only ones that can measure a voltage
//   PWM          pins 0–1, 2–3, … share one rhythm, so motors and servos stay in different pairs

import { splitPin } from '../circuit/nets.js';
import { BATTERIES, PARTS } from '../circuit/parts.js';
import { turned } from '../circuit/symbols.js';
import { partOf } from '../library/catalogue.js';
import { coilValues } from '../circuit/movers.js';
import { roleOf } from './machineCircuit.js';
import { Rhythm } from './rhythm.js';
import { starterProgram } from './starterProgram.js';

const DRIVER_PINS = [[10, 11, 12], [13, 14, 15], [6, 7, 8], [9, 0, 1]]; // the first of each can do PWM on its own
const SERVO_PINS = [16, 17, 18, 19];
const OTHER_PINS = [3, 2, 20, 21, 22, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 1, 0];
const PAIRS = [[10, 11], [12, 13], [14, 15], [6, 7], [8, 9], [2, 3], [0, 1], [4, 5]]; // for coils: both can do PWM, and share their rhythm with nobody
const MEASURE_PINS = [26, 27, 28];
const SERVO_AMPS = 3; // A: what one converter can give

/** Which battery of the circuit is the one on the machine? n equal cells count as one battery. */
function batteryOf(real) {
  const cells = real.filter((p) => partOf(p.real).battery);
  if (!cells.length) return null;
  const all = cells.map((p) => partOf(p.real).battery.volts);
  const same = all.every((v) => v === all[0]);
  const volts = same && all[0] < 4 ? all.reduce((a, b) => a + b, 0) : Math.max(...all);
  const kind = { 9: 'block', 11.1: 'lipo3', 7.4: 'lipo2', 3.7: 'lipo1', 14.8: 'lipo4', 22.2: 'lipo6', 6: 'aa4', 4.5: 'aa3', 3: 'aa2', 1.5: 'aa1' }[Math.round(volts * 10) / 10];
  return kind ? { kind, volts } : null;
}

/** Which converter feeds a servo that is made for this voltage? null: straight from the battery. */
function supplyOf(made, battery) {
  if (made <= 7.2) return '5';
  if (made >= 0.8 * battery && made * 1.2 >= battery) return null;
  return ['12', '9', '7.4'].find((v) => Number(v) <= made * 1.05 && Number(v) + 0.5 < battery) ?? null;
}

/**
 * sim: the machine. wheels: from wheelsOf(), or null. nameOf(part id).
 * Returns { circuit, links: { circuit part: machine part }, notes }.
 */
export function makeCircuit(sim, wheels, nameOf) {
  const parts = [];
  const wires = [];
  const links = {};
  const notes = [];
  const used = new Set();
  let ground = 0;

  const add = (type, values = {}, machinePart = null) => {
    const { letter } = PARTS[type];
    const id = `${letter}${1 + parts.filter((p) => p.id.replace(/\d+$/, '') === letter).length}`;
    parts.push({ id, type, x: 0, y: 0, turn: 0, values: { ...PARTS[type].values, ...values } });
    if (machinePart !== null) links[id] = machinePart;
    return id;
  };
  const wire = (a, b) => wires.push({ a, b });
  /** Every GND gets its own ground sign right there: that is how circuits stay readable. */
  const earth = (pin) => { ground += 1; const id = `GND${ground}`; parts.push({ id, type: 'ground', x: 0, y: 0, turn: 0, values: {} }); wire(pin, `${id}.0V`); };
  const pinFrom = (list) => { const pin = list.find((n) => !used.has(n)); if (pin !== undefined) used.add(pin); return pin; };
  const left = (what) => notes.push(`${what} is not connected: the Pico has no free pin for it.`);

  const real = sim.record.parts.filter((p) => p.real);
  const drives = sim.drives.filter((d) => roleOf(d.piece.part.real));
  for (const d of sim.drives) if (!drives.includes(d)) notes.push(`${nameOf(d.id)} is not connected: it needs a driver that the circuit page doesn’t have yet.`);
  const kind = (type) => drives.filter((d) => roleOf(d.piece.part.real) === type);
  const [motors, brushless, servos, steppers, coils] = ['motor', 'brushless', 'servo', 'stepper', 'solenoid'].map(kind);
  const own = sim.magnets?.coils ?? []; // electromagnets
  const rhythm = own.length ? { ...sim.magnets.rhythm.settings } : null;
  const sensors = (type) => real.filter((p) => roleOf(p.real) === type);

  // ---- Power ----
  // The highest voltage that something is made for. Up to 7.2 V a servo is fine with 5 or 6 V.
  const wants = Math.max(0, ...[...motors, ...brushless].map((d) => d.motor.volts), ...servos.map((d) => d.motor.volts).filter((v) => v > 7.2), ...(steppers.length || coils.length ? [12] : []), ...steppers.map((d) => d.motor.volts), ...(own.length && rhythm.volts > 7.3 ? [rhythm.volts > 11 ? Math.max(13.5, rhythm.volts + 2) : 12] : []));
  const strong = wants > 7;
  const least = wants > 13 ? 0.7 * wants : strong ? 9 : motors.length ? 6 : 5.5;
  const mine = batteryOf(real);
  if (mine && mine.volts < least) notes.push(`The battery on your machine gives ${mine.volts} V. That is too little for what it has to drive, so the circuit has a stronger one.`);
  const battery = mine && mine.volts >= least ? mine.kind : wants > 16 ? 'lipo6' : wants > 13 ? 'lipo4' : strong ? 'lipo3' : 'lipo2';
  for (const d of [...motors, ...brushless, ...servos]) if (d.motor.volts > 1.3 * BATTERIES[battery].volts) notes.push(`${nameOf(d.id)} is made for ${d.motor.volts} V. With ${BATTERIES[battery].volts} V it is slower and weaker.`);
  const bt = add('battery', { kind: battery });
  earth(`${bt}.−`);
  /** Pulses may give a motor only this share of the battery, in %, or it wears out. lost: V in its driver. */
  const mostFor = ({ motor }, lost) => Math.min(100, 5 * Math.floor((20 * motor.volts) / (BATTERIES[battery].volts - lost)));
  const fiveVolts = (volts = '5') => { const id = add('converter', { volts }); wire(`${bt}.+`, `${id}.IN`); earth(`${id}.GND`); return `${id}.OUT`; };
  const pico = add('pico', { power: 'pins' });
  const five = fiveVolts();
  wire(five, `${pico}.VSYS`);
  earth(`${pico}.GND`);
  const gp = (n) => `${pico}.GP${n}`;
  const volts3 = `${pico}.3V3`;

  // ---- What the program has to know ----
  const plan = { motors: [], servos: [], board: false, steppers: [], coils: [], windings: [], rhythm: null, sound: [], light: null, near: [], lines: [], switches: [], knobs: [], forces: [], balance: null, angle: null, screen: false, wheels };

  // ---- Everything on the two wires of I2C ----
  const shared = (id) => {
    used.add(4).add(5);
    wire(volts3, `${id}.VCC`);
    earth(`${id}.GND`);
    wire(gp(4), `${id}.SDA`);
    wire(gp(5), `${id}.SCL`);
  };
  const single = [['balance', 'balance'], ['distanceLight', 'light'], ['angleSensor', 'angle']];
  for (const [type, key] of single) {
    const [first, ...more] = sensors(type);
    if (!first) continue;
    shared(add(type, {}, first.id));
    plan[key] = nameOf(first.id);
    if (more.length) notes.push(`Only one ${PARTS[type].name.toLowerCase()} is connected: two of them have the same address.`);
  }
  if (real.some((p) => partOf(p.real).circuit === 'screen')) { shared(add('screen')); plan.screen = true; }

  // ---- Motors ----
  const groups = DRIVER_PINS.map((pins) => [...pins]);
  const driverPins = (count) => {
    const group = groups.shift();
    if (!group) return null;
    group.slice(0, count).forEach((n) => used.add(n));
    return group.slice(0, count);
  };
  const big = (d) => d.motor.stallAmps > 2.5;
  const byTwo = motors.filter((d) => !big(d));
  for (let i = 0; i < byTwo.length; i += 2) {
    const pair = byTwo.slice(i, i + 2);
    if (groups.length < pair.length) { pair.forEach((d) => left(nameOf(d.id))); continue; }
    const chip = add('motorDriver');
    wire(`${bt}.+`, `${chip}.VM`);
    earth(`${chip}.GND`);
    pair.forEach((d, k) => {
      const [enable, a, b] = driverPins(3);
      const m = add('motor', { kind: d.piece.part.real }, d.id);
      [[enable, 'ENA', 'ENB'], [a, 'IN1', 'IN3'], [b, 'IN2', 'IN4']].forEach(([n, ...names]) => wire(gp(n), `${chip}.${names[k]}`));
      wire(`${chip}.OUT${1 + 2 * k}`, `${m}.1`);
      wire(`${chip}.OUT${2 + 2 * k}`, `${m}.2`);
      plan.motors.push({ drive: d, name: nameOf(d.id), pins: [enable, a, b], most: mostFor(d, 1.8) });
    });
  }
  for (const d of brushless) {
    const pins = driverPins(2);
    if (!pins) { left(nameOf(d.id)); continue; }
    const m = add('brushless', { kind: d.piece.part.real }, d.id);
    wire(`${bt}.+`, `${m}.+`);
    earth(`${m}.−`);
    wire(gp(pins[0]), `${m}.PWM`);
    wire(gp(pins[1]), `${m}.DIR`);
    plan.motors.push({ drive: d, name: nameOf(d.id), pins, brushless: true, most: mostFor(d, 0) });
  }
  // One that takes more than a small driver gives gets a very strong one
  const huge = motors.filter((d) => d.motor.stallAmps > 3.6);
  for (const d of huge) {
    const pins = driverPins(2);
    if (!pins) { left(nameOf(d.id)); continue; }
    const chip = add('motorDriverBig');
    const m = add('motor', { kind: d.piece.part.real }, d.id);
    wire(`${bt}.+`, `${chip}.VM`);
    earth(`${chip}.GND`);
    wire(volts3, `${chip}.VCC`);
    wire(volts3, `${chip}.EN`);
    wire(gp(pins[0]), `${chip}.RPWM`);
    wire(gp(pins[1]), `${chip}.LPWM`);
    wire(`${chip}.OUT1`, `${m}.1`);
    wire(`${chip}.OUT2`, `${m}.2`);
    plan.motors.push({ drive: d, name: nameOf(d.id), pins, most: mostFor(d, 0) });
    if (d.motor.stallAmps > 43) notes.push(`${nameOf(d.id)} takes ${Math.round(d.motor.stallAmps)} A when it is stuck. That is more than its driver can give.`);
  }
  for (const d of [...motors.filter((m) => big(m) && !huge.includes(m)), ...coils]) {
    const pins = driverPins(2);
    if (!pins) { left(nameOf(d.id)); continue; }
    const chip = add('motorDriverOne');
    const coil = d.kind === 'solenoid';
    const m = add(coil ? 'solenoid' : 'motor', coil ? {} : { kind: d.piece.part.real }, d.id);
    wire(`${bt}.+`, `${chip}.VM`);
    earth(`${chip}.GND`);
    wire(gp(pins[0]), `${chip}.IN1`);
    if (coil) earth(`${chip}.IN2`); else wire(gp(pins[1]), `${chip}.IN2`);
    wire(`${chip}.OUT1`, `${m}.1`);
    wire(`${chip}.OUT2`, `${m}.2`);
    plan[coil ? 'coils' : 'motors'].push({ drive: d, name: nameOf(d.id), pins: coil ? pins.slice(0, 1) : pins, most: coil ? 100 : mostFor(d, 0.3) });
  }
  for (const d of steppers) {
    const pins = driverPins(2);
    if (!pins) { left(nameOf(d.id)); continue; }
    const chip = add('stepperDriver', { amps: Math.min(2, d.motor.amps) });
    const m = add('stepper', { kind: d.piece.part.real }, d.id);
    wire(volts3, `${chip}.VDD`);
    wire(`${bt}.+`, `${chip}.VM`);
    earth(`${chip}.GND`);
    wire(gp(pins[0]), `${chip}.STEP`);
    wire(gp(pins[1]), `${chip}.DIR`);
    [['1A', 'A1'], ['1B', 'A2'], ['2A', 'B1'], ['2B', 'B2']].forEach(([a, b]) => wire(`${chip}.${a}`, `${m}.${b}`));
    plan.steppers.push({ drive: d, name: nameOf(d.id), pins, steps: d.motor.steps });
  }

  // ---- Electromagnets: each on an H-bridge of its own, so that every one can pull, push or rest ----
  if (own.length) {
    const { volts } = BATTERIES[battery];
    const amps = (c) => Math.min(rhythm.volts, volts) / c.coil.ohms;
    const small = volts < 10 && own.every((c) => amps(c) < 1.2);
    const free = PAIRS.filter(([a]) => ![...used].some((n) => ((n >> 1) & 7) === a >> 1) && !(servos.length && servos.length <= SERVO_PINS.length && a < 4) && !(a === 4 && sensors('distanceLight').length));
    // PWM makes the current of such a small coil jump, and the more so the higher the voltage behind it.
    // That heats it for nothing, so it gets the lowest supply that is enough.
    const supply = !small || rhythm.volts > 6 ? null : rhythm.volts <= 3.3 ? '3.3' : rhythm.volts <= 5 ? '5' : '6';
    const feed = supply === null ? `${bt}.+` : supply === '5' ? five : fiveVolts(supply);
    let chip = null;
    const row = [...own].sort((a, b) => a.turn - b.turn);
    const turnOf = (c) => { const { circle, coils: all } = sim.magnets; return circle ? Number(((((circle.coils[all.indexOf(c)].phase / 2 / Math.PI) % 1) + 1) % 1).toFixed(3)) : 0; };
    row.forEach((c, k) => {
      const pins = free.shift();
      if (!pins) { left(nameOf(c.id)); return; }
      pins.forEach((n) => used.add(n));
      const first = !small || k % 2 === 0;
      if (first) {
        chip = add(small ? 'motorDriverSmall' : 'motorDriverOne');
        wire(feed, `${chip}.VM`);
        earth(`${chip}.GND`);
        if (small) wire(volts3, `${chip}.SLP`);
      }
      const side = small ? (first ? 'A' : 'B') : '';
      const id = add('coil', coilValues(c.piece.part.real), c.id);
      wire(gp(pins[0]), `${chip}.${side}IN1`);
      wire(gp(pins[1]), `${chip}.${side}IN2`);
      const ends = rhythm.swapped[c.id] ? ['2', '1'] : ['1', '2'];
      wire(`${chip}.${side}OUT1`, `${id}.${ends[0]}`);
      wire(`${chip}.${side}OUT2`, `${id}.${ends[1]}`);
      plan.windings.push({ name: nameOf(c.id), pins, way: rhythm.how === 'circle' ? 1 : rhythm.how === 'turns' ? c.pulls : c.way, turn: turnOf(c) });
      if (amps(c) > 3.6) notes.push(`${nameOf(c.id)} takes ${amps(c).toFixed(1)} A at ${rhythm.volts} V. That is more than its driver can give.`);
    });
    // All of them turned round is the same movement, only half a round later
    if (rhythm.how !== 'turns' && plan.windings.every((w) => w.way < 0)) {
      plan.windings.forEach((w) => { w.way = 1; });
      if (rhythm.how === 'crawl') rhythm.back = !rhythm.back; // here it matters which half is the hard one
    }
    if (rhythm.how === 'hand') rhythm.how = Rhythm.fresh(sim.magnets).how;
    plan.rhythm = { ...rhythm, waves: sim.magnets.circle?.waves, start: sim.magnets.circle && sim.magnets.rhythm.start, power: Math.max(1, Math.min(100, Math.round((100 * rhythm.volts) / (Number(supply) || volts)))) };
  }

  // ---- Servos: up to four on pins of the Pico, more on a servo board ----
  if (servos.length) {
    const board = servos.length > SERVO_PINS.length ? add('servoBoard') : null;
    if (board) { shared(board); plan.board = true; }
    if (servos.length > 16) servos.splice(16).forEach((d) => notes.push(`${nameOf(d.id)} is not connected: one servo board has room for 16.`));
    // For each voltage: where it comes from, and how many A it still has
    const feeds = new Map();
    servos.forEach((d, i) => {
      const volts = supplyOf(d.motor.volts, BATTERIES[battery].volts);
      let from = feeds.get(volts);
      if (!from || from.room < d.motor.stallAmps) {
        // Not all servos are stuck at the same time, so count half of that
        from = volts ? { feed: fiveVolts(volts), room: 2 * SERVO_AMPS } : { feed: `${bt}.+`, room: Infinity };
        if (board && volts === '5' && !feeds.has('5')) wire(from.feed, `${board}.V+`);
        feeds.set(volts, from);
      }
      const { feed } = from;
      from.room -= d.motor.stallAmps;
      const id = add('servo', { kind: d.piece.part.real }, d.id);
      const pin = board ? i : pinFrom(SERVO_PINS);
      wire(board ? `${board}.${i}` : gp(pin), `${id}.Signal`);
      wire(feed, `${id}.+`);
      earth(`${id}.−`);
      plan.servos.push({ drive: d, name: nameOf(d.id), pin });
    });
  }

  // ---- Sensors with wires of their own ----
  const measure = (list, connect) => { for (const p of list) { const pin = pinFrom(MEASURE_PINS); if (pin === undefined) left(nameOf(p.id)); else connect(p, pin); } };
  measure(sensors('potentiometer'), (p, pin) => {
    const id = add('potentiometer', { ohms: 10000, turn: 50 }, p.id);
    wire(volts3, `${id}.B`);
    wire(gp(pin), `${id}.W`);
    earth(`${id}.A`);
    plan.knobs.push({ name: nameOf(p.id), pin });
  });
  measure(sensors('forceSensor'), (p, pin) => {
    const id = add('forceSensor', {}, p.id);
    const r = add('resistor', { ohms: 10000 });
    wire(volts3, `${id}.1`);
    wire(`${id}.2`, gp(pin));
    wire(`${id}.2`, `${r}.1`);
    earth(`${r}.2`);
    plan.forces.push({ name: nameOf(p.id), pin });
  });
  const simple = (type, key, pinOut, power = true) => {
    for (const p of sensors(type)) {
      const pin = pinFrom(OTHER_PINS);
      if (pin === undefined) { left(nameOf(p.id)); continue; }
      const id = add(type, {}, p.id);
      if (power) { wire(volts3, `${id}.VCC`); earth(`${id}.GND`); } else earth(`${id}.2`);
      wire(gp(pin), `${id}.${pinOut}`);
      plan[key].push({ name: nameOf(p.id), pin, at: sim.built.mass.get(sim.assembled.pieces.find((q) => q.part.id === p.id)).centre });
    }
  };
  for (const p of sensors('distanceSound')) {
    const pins = [pinFrom(OTHER_PINS), pinFrom(OTHER_PINS)];
    if (pins.includes(undefined)) { left(nameOf(p.id)); continue; }
    const id = add('distanceSound', {}, p.id);
    wire(volts3, `${id}.VCC`);
    earth(`${id}.GND`);
    wire(gp(pins[0]), `${id}.TRIG`);
    wire(gp(pins[1]), `${id}.ECHO`);
    plan.sound.push({ name: nameOf(p.id), pins });
  }
  simple('lineSensor', 'lines', 'OUT');
  simple('obstacle', 'near', 'OUT');
  simple('button', 'switches', '1', false);

  parts.find((p) => p.id === pico).values.code = starterProgram(plan);
  if (plan.lines.length && !sim.settings.things?.some((t) => t.kind === 'line')) notes.push('There is no line to follow yet: put one on the floor under World.');
  return { circuit: { name: 'Machine', parts, wires, graph: [`${bt}.+`] }, links, notes, plan };
}

/**
 * Gives every part its place on the sheet. places: from tidy(). It puts all ground signs in one row;
 * right below their pins they are much easier to read.
 */
export function setPlaces(circuit, places) {
  for (const part of circuit.parts) Object.assign(part, places.get(part.id));
  const near = [];
  for (const g of circuit.parts.filter((p) => p.type === 'ground')) {
    const { a } = circuit.wires.find((w) => w.b === `${g.id}.0V`);
    const [id, pin] = splitPin(a);
    const part = circuit.parts.find((p) => p.id === id);
    const [x, y] = turned(PARTS[part.type].symbol, part.turn).pins[pin];
    Object.assign(g, { x: Math.round((part.x + x) / 10) * 10, y: Math.round((part.y + y) / 10) * 10 + 30, turn: 0 });
    while (near.some((n) => Math.abs(n.x - g.x) < 20 && Math.abs(n.y - g.y) < 30)) g.x += 30;
    near.push(g);
  }
}
