// models.js — how each kind of part behaves, for solver.js.
//
// p is the part's own list of values. Models read it at every step, so moving a slider
// works while the circuit is running. Pins are numbered in the order of parts.js.
// The formulas are the usual textbook ones; the numbers come from data sheets.

import { Memory } from './solver.js';

const HEAT = 0.0258649; // V: "thermal voltage" at 27 °C, sets how sharply a diode opens
const OFF = 1e-9;       // S: an open switch

export const resistor = (ohms) => ({ stamp(s) { s.g(0, 1, 1 / Math.max(1e-3, ohms())); } });

export function capacitor(farad, loss = 0.05) {
  // loss: every real capacitor has a small resistance inside
  const charge = new Memory(0);
  return {
    memories: [charge], charge,
    stamp(s) {
      const g = farad() * s.first;
      const all = g / (1 + g * loss);
      s.g(0, 1, all);
      s.i(0, 1, (farad() * s.rest(charge)) / (1 + g * loss));
    },
    remember(s) {
      // The voltage behind the small resistance
      const g = farad() * s.first;
      const v = s.v(0) - s.v(1);
      charge.now = (v - loss * farad() * s.rest(charge)) / (1 + g * loss);
    },
  };
}

/** fine: A that don't matter. */
export function inductor(henry, ohms, fine = 2e-5) {
  const flow = new Memory(0, fine);
  const line = (s) => {
    const r = ohms() + henry() * s.first;
    return { g: 1 / r, push: (henry() * s.rest(flow)) / r };
  };
  return {
    memories: [flow], flow,
    stamp(s) {
      const { g, push } = line(s);
      s.g(0, 1, g);
      s.i(0, 1, -push);
    },
    remember(s) {
      const { g, push } = line(s);
      flow.now = g * (s.v(0) - s.v(1)) - push;
    },
  };
}

export const source = (volts, ohms) => ({ stamp(s) { s.source(0, 1, volts(s), ohms()); } });

/** A signal that goes up and down: sine or square. */
export function signal(p) {
  const wave = (t) => {
    const turns = t * p.frequency;
    const phase = turns - Math.floor(turns);
    return p.wave === 'square' ? (phase < 0.5 ? 1 : -1) : Math.sin(2 * Math.PI * phase);
  };
  let half = -1;
  return {
    // The middle of the step for a square, so that it is never exactly on an edge
    stamp(s) { s.source(0, 1, p.offset + p.amplitude * wave(p.wave === 'square' ? s.next - s.h / 2 : s.next), 1); },
    soonest: (t) => (p.wave === 'square'
      ? (Math.floor(t * p.frequency * 2 + 1e-6) + 1) / p.frequency / 2
      : t + 1 / p.frequency / 40),
    after(s) {
      const now = Math.floor(s.time * p.frequency * 2 + 1e-6);
      const jumped = p.wave === 'square' && now !== half;
      half = now;
      return jumped;
    },
  };
}

/** An on/off contact. */
export function contact(closed, ohms = 0.02) {
  let was;
  return {
    stamp(s) { s.g(0, 1, closed() ? 1 / ohms : OFF); },
    after() { const jumped = was !== undefined && was !== closed(); was = closed(); return jumped; },
  };
}

export function potentiometer(p) {
  return {
    stamp(s) {
      const part = Math.min(0.999, Math.max(0.001, p.turn / 100));
      s.g(0, 1, 1 / (p.ohms * part));
      s.g(1, 2, 1 / (p.ohms * (1 - part)));
    },
  };
}

// ---- Diodes and transistors ------------------------------------------------------------------

/**
 * One junction. A diode's current grows ten times every 60–120 mV, so a wrong guess gives
 * absurd numbers. at() lets the guess climb slowly, as SPICE does.
 * back: the tiny current when it is closed. 0 for breakdown curves: those are nothing until they open.
 */
function junction(leak, slope, back = leak) {
  const vt = slope * HEAT;
  const knee = vt * Math.log(vt / (Math.SQRT2 * leak));
  let last = 0;
  return {
    begin() { last = Math.min(last, knee); },
    /** v: across it. Returns { i, g } of the straight line through the guess. */
    at(s, v) {
      let u = v;
      if (!s.meter) {
        if (u > knee && Math.abs(u - last) > 2 * vt) {
          u = last > 0 ? last + (1 + (u - last) / vt > 0 ? vt * Math.log(1 + (u - last) / vt) : -last + knee) : vt * Math.log(Math.max(u / vt, 1e-9));
          s.limited = true;
        }
        last = u;
      }
      const e = Math.exp(Math.min(80, u / vt));
      return { u, i: leak * e - back, g: (leak * e) / vt + 1e-12 };
    },
  };
}

/** breakdown: V at which it conducts backwards (what a Zener is made for). */
export function diode({ leak, slope, ohms = 0.05, breakdown = 0, at = 1e-3 }) {
  const forward = junction(leak(), slope);
  // The reverse branch is the same curve, shifted by the breakdown voltage.
  const reverse = breakdown ? junction(at, slope, 0) : null;
  return {
    inside: ohms ? 1 : 0, curved: true,
    begin() { forward.begin(); reverse?.begin(); },
    stamp(s) {
      const end = ohms ? 2 : 1;
      if (ohms) s.g(2, 1, 1 / ohms);
      const v = s.v(0) - s.v(end);
      const f = forward.at(s, v);
      s.g(0, end, f.g);
      s.i(0, end, f.i - f.g * f.u);
      if (reverse) {
        const b = reverse.at(s, -v - breakdown);
        s.g(end, 0, b.g);
        // the line is through u = -v - breakdown
        s.i(end, 0, b.i - b.g * (b.u + breakdown));
      }
    },
  };
}

export const led = ({ volts }) => {
  const ohms = 4;
  const slope = 2;
  return diode({ leak: () => 0.02 / Math.exp((volts - 0.02 * ohms) / (slope * HEAT)), slope, ohms });
};

/**
 * Bipolar transistor. Pins: collector, base, emitter. sign: 1 for NPN, -1 for PNP.
 * most: V it can hold back between collector and emitter.
 */
export function bipolar({ sign, leak, gain, backGain, early, most }) {
  const be = junction(leak, 1);
  const bc = junction(leak, 1);
  const spike = junction(1e-3, 2, 0);
  const [C, B, E] = [0, 1, 2];
  // WHY these tiny capacitors, which real transistors have too: in a circuit that flips over by
  // itself, they make the flip very fast instead of infinitely fast. Otherwise there is a moment
  // without any answer.
  const tiny = [[B, E, 25e-12], [B, C, 8e-12]].map(([a, b, farad]) => ({ a, b, farad, charge: new Memory(0, 0.4) }));
  return {
    curved: true,
    memories: tiny.map((t) => t.charge),
    remember(s) { for (const t of tiny) t.charge.now = s.v(t.a) - s.v(t.b); },
    begin() { be.begin(); bc.begin(); spike.begin(); },
    stamp(s) {
      const f = be.at(s, sign * (s.v(B) - s.v(E)));
      const r = bc.at(s, sign * (s.v(B) - s.v(C)));
      // Early effect: a bit more current at a higher collector voltage
      const wide = 1 - r.u / early;
      const through = (f.i - r.i) * wide;
      const gF = f.g * wide;
      const gR = r.g * wide + (f.i - r.i) / early;
      // Currents into the transistor, for an NPN; "sign" turns everything around for a PNP.
      const line = (a, b, i, dF, dR) => {
        s.gm(a, b, B, E, dF);
        s.gm(a, b, B, C, dR);
        s.i(a, b, sign * (i - dF * f.u - dR * r.u));
      };
      for (const t of tiny) {
        s.g(t.a, t.b, t.farad * s.first);
        s.i(t.a, t.b, t.farad * s.rest(t.charge));
      }
      line(C, E, through, gF, -gR);
      line(B, E, f.i / gain, f.g / gain, 0);
      line(B, C, r.i / backGain, 0, r.g / backGain);
      const over = spike.at(s, sign * (s.v(C) - s.v(E)) - most);
      s.g(C, E, over.g);
      s.i(C, E, sign * (over.i - over.g * (over.u + most)));
    },
  };
}

/** MOSFET. Pins: gate, drain, source. sign: 1 for N, -1 for P. */
export function mosfet({ sign, opens, strength, most }) {
  const body = junction(1e-12, 1);
  const spike = junction(1e-3, 2, 0);
  const [G, D, S] = [0, 1, 2];
  let lastGate = 0;
  return {
    curved: true,
    begin() { body.begin(); spike.begin(); },
    stamp(s) {
      s.g(G, S, 1e-9);
      let [d, src] = [D, S];
      if (sign * (s.v(D) - s.v(S)) < 0) [d, src] = [S, D]; // it conducts both ways
      let vgs = sign * (s.v(G) - s.v(src));
      const vds = sign * (s.v(d) - s.v(src));
      if (!s.meter) {
        if (Math.abs(vgs - lastGate) > 1.5) { vgs = lastGate + 1.5 * Math.sign(vgs - lastGate); s.limited = true; }
        lastGate = vgs;
      }
      const over = vgs - opens;
      if (over > 0) {
        const longer = 1 + 0.01 * vds;
        const linear = vds < over;
        const shape = linear ? over * vds - (vds * vds) / 2 : (over * over) / 2;
        const i = strength * shape * longer;
        const gGate = strength * longer * (linear ? vds : over);
        const gOut = strength * (longer * (linear ? over - vds : 0) + 0.01 * shape) + 1e-12;
        s.gm(d, src, G, src, gGate);
        s.g(d, src, gOut);
        s.i(d, src, sign * (i - gGate * vgs - gOut * vds));
      }
      // The diode that is inside every MOSFET
      const b = body.at(s, sign * (s.v(S) - s.v(D)));
      s.g(S, D, b.g);
      s.i(S, D, sign * (b.i - b.g * b.u));
      const high = spike.at(s, sign * (s.v(D) - s.v(S)) - most);
      s.g(D, S, high.g);
      s.i(D, S, sign * (high.i - high.g * (high.u + most)));
    },
  };
}

/**
 * Several devices in one housing, e.g. the lights of a digit.
 * list: [{ device, on: [pin numbers of the housing] }]
 */
export function together(pins, list) {
  let extra = pins;
  const members = list.map(({ device, on }) => {
    const places = [...on];
    for (let i = 0; i < (device.inside ?? 0); i++) places.push(extra++);
    return { device, places };
  });
  // Each member sees only its own pins, numbered from 0. Remembered, because this is asked all the time.
  let housing = null;
  let inHere = null;
  const nodesIn = (nodes) => {
    if (nodes !== housing) { housing = nodes; inHere = members.map(({ device, places }) => ({ device, places, nodes: places.map((p) => nodes[p]) })); }
    return inHere;
  };
  const each = (s, action) => {
    const { at, meter } = s;
    for (const { device, places, nodes } of nodesIn(at)) {
      s.at = nodes;
      if (meter) s.meter = new Float64Array(places.length);
      action(device);
      if (meter) places.forEach((p, i) => { meter[p] += s.meter[i]; });
    }
    s.at = at;
    s.meter = meter;
  };
  return {
    pins, inside: extra - pins, members: nodesIn,
    curved: members.some((m) => m.device.curved),
    memories: members.flatMap((m) => m.device.memories ?? []),
    begin: (s) => members.forEach((m) => m.device.begin?.(s)),
    stamp: (s) => each(s, (d) => d.stamp(s)),
    remember: (s) => each(s, (d) => d.remember?.(s)),
    watch: (s) => { const all = []; each(s, (d) => all.push(...(d.watch?.(s) ?? []))); return all; },
    after: (s) => { let jumped = false; each(s, (d) => { if (d.after?.(s)) jumped = true; }); return jumped; },
  };
}

// ---- Things that move ------------------------------------------------------------------------

/**
 * DC motor: a coil, plus a voltage of its own that grows with the speed.
 *   pull: N·m per A. push: V per rad/s. drag: N·m per rad/s, friction: N·m always, most: its strongest
 * shaft: on the Machine page the real physics turns the shaft; then { speed } comes from there.
 */
export function motor(p, { ohms, henry, pull, push, inertia, drag = 0, friction = 0, most }) {
  const flow = new Memory(0, Math.max(4e-3, most ? (0.01 * most) / pull : 0)); // A: not finer, so that fast switching stays quick to calculate
  const quick = most ? (most / pull) * ohms / push : 1000; // rad/s, about, with nothing to turn
  const speed = new Memory(0, quick * 4e-4); // rad/s
  const line = (s) => {
    if (device.shaft) {
      const r = ohms + henry * s.first;
      return { g: 1 / r, back: henry * s.rest(flow) + push * device.shaft.speed };
    }
    // Load only brakes, with the same torque at every speed. WHY divided by the speed and not just
    // subtracted: subtracted, it would push a standing motor backwards and forwards in every step.
    const load = ((p.load / 100) * most + friction) / (Math.abs(speed.one) + quick * 1e-4);
    const heavy = inertia * s.first + drag + load;
    const freeSpeed = (-inertia * s.rest(speed)) / heavy;
    const r = ohms + henry * s.first + (push * pull) / heavy;
    return { g: 1 / r, back: henry * s.rest(flow) + push * freeSpeed, heavy, freeSpeed };
  };
  const device = {
    memories: [flow, speed], speed, flow, shaft: null,
    charge: 0, // A·s that went through: for the mean current of a longer time
    stamp(s) {
      const { g, back } = line(s);
      s.g(0, 1, g + 1 / 5000); // and losses, as in the relay
      s.i(0, 1, -back * g);
    },
    remember(s) {
      const { g, back, heavy, freeSpeed } = line(s);
      flow.now = g * (s.v(0) - s.v(1) - back);
      speed.now = device.shaft ? speed.one : freeSpeed + (pull * flow.now) / heavy;
    },
    after(s) { device.charge += ((flow.one + flow.two) / 2) * s.h; return false; }, // one: now, two: before this step
    /** The machine tells how fast its shaft turns now. */
    follow(now) { device.shaft = { speed: now }; speed.set(now); },
  };
  return device;
}

/** Relay. Pins: coil, coil, common, normally closed, normally open. */
export function relay({ ohms, henry, pulls }) {
  const coil = inductor(() => henry, () => ohms);
  const relayDevice = {
    memories: coil.memories, on: false, peak: 0,
    stamp(s) {
      coil.stamp(s);
      s.g(0, 1, 1 / 5000); // losses in the iron: without them, switching off would give an endless spike
      s.g(2, 3, relayDevice.on ? OFF : 50);
      s.g(2, 4, relayDevice.on ? 50 : OFF);
    },
    remember: coil.remember,
    after(s) {
      relayDevice.peak = Math.max(Math.abs(s.v(0) - s.v(1)), relayDevice.peak * (1 - Math.min(1, s.h)));
      const flow = Math.abs(coil.flow.now);
      const now = relayDevice.on ? flow > pulls * 0.4 : flow > pulls;
      const jumped = now !== relayDevice.on;
      relayDevice.on = now;
      return jumped;
    },
  };
  return relayDevice;
}

const SILENT = 0.1; // s without a pulse: then a servo lets go

/**
 * Hobby servo. Pins: signal, plus, minus. It measures how long the signal is high.
 *   fast: ° per second, draws: A while it moves; round: it keeps turning, and the pulse is its speed
 * shaft: on the Machine page the real physics moves it; then { angle, amps } come from there.
 */
export function servo({ fast = 600, draws = 0.2, round = false } = {}) {
  let rose = null;
  let was = false;
  let heard = -1;
  const device = {
    angle: 0, target: null, volts: 0, shaft: null,
    /** What the signal asks for: −1 to 1, or null if there is none. */
    get wish() { return device.target === null ? null : device.target / 90; },
    get powered() { return device.volts > 3.5; },
    stamp(s) {
      s.g(0, 2, 1e-5);
      const powered = s.v(1) - s.v(2) > 3.5;
      const moving = device.target !== null && (round ? Math.abs(device.target) > 1 : Math.abs(device.target - device.angle) > 1);
      if (device.shaft) s.g(1, 2, 0.002 + device.shaft.amps / Math.max(1, device.volts));
      else s.g(1, 2, powered ? (moving ? draws / 5 : 0.002) : 1e-4);
    },
    watch: (s) => [s.v(0) - s.v(2) - 1.5],
    after(s) {
      const high = s.v(0) - s.v(2) > 1.5;
      if (high && !was) rose = s.time;
      if (!high && was && rose !== null) {
        const wide = (s.time - rose) * 1e6;
        const [middle, side] = round ? [1500, 500] : [1500, 1000];
        if (wide > 400 && wide < 2600) { device.target = Math.max(-90, Math.min(90, ((wide - middle) / side) * 90)); heard = s.time; }
      }
      was = high;
      if (device.target !== null && s.time - heard > SILENT) device.target = null;
      device.volts = s.v(1) - s.v(2);
      if (device.shaft) { device.angle = device.shaft.angle; return false; }
      if (device.target === null || !device.powered) return false;
      if (round) { device.angle = (device.angle + (device.target / 90) * fast * s.h) % 360; return false; }
      const far = device.target - device.angle;
      device.angle += Math.sign(far) * Math.min(Math.abs(far), fast * s.h);
      return false;
    },
  };
  return device;
}

/**
 * For curves with flat ends, where a guess can jump from one end to the other for ever.
 * Lets the voltage move by a limited amount, and by less each time it turns around.
 */
function careful() {
  let last = 0;
  let most = 2;
  let way = 0;
  return {
    begin() { most = 2; way = 0; },
    at(s, v) {
      if (s.meter) return v;
      const change = v - last;
      if (way && Math.sign(change) !== way) most = Math.max(1e-7, most / 2);
      way = Math.sign(change);
      if (Math.abs(change) > most) s.limited = true;
      last += Math.max(-most, Math.min(most, change));
      return last;
    },
  };
}

// ---- Chips -----------------------------------------------------------------------------------

/** Voltage regulator. Pins: in, ground, out. */
export function regulator({ volts, drop, most }) {
  // The current is the smallest of three: what brings the output to the right voltage, what the
  // input can give, and what the chip allows. Rounded corners, because Newton's method gets
  // stuck on sharp ones.
  const round = 5e-3; // A
  const smallest = (a, b) => {
    const m = Math.min(a, b);
    const [x, y] = [Math.exp((m - a) / round), Math.exp((m - b) / round)];
    return { value: m - round * Math.log(x + y), part: x / (x + y) };
  };
  const calm = careful();
  return {
    curved: true,
    begin: calm.begin,
    stamp(s) {
      s.g(0, 1, 6e-4); // what the chip needs for itself
      s.g(0, 2, 1e-7);
      const [vin, gnd] = [s.v(0), s.v(1)];
      const out = gnd + calm.at(s, s.v(2) - gnd);
      const first = smallest((volts + gnd - out) / 0.05, (vin - drop - out) / 0.3);
      const second = smallest(first.value, most);
      // Never backwards
      const e = Math.exp(Math.min(50, second.value / round));
      const i = second.value > 50 * round ? second.value : round * Math.log(1 + e);
      const slope = (e / (1 + e)) * second.part;
      const byGround = (slope * first.part) / 0.05;
      const byInput = (slope * (1 - first.part)) / 0.3;
      s.gm(0, 2, 1, 2, byGround);
      s.gm(0, 2, 0, 2, byInput);
      s.i(0, 2, i - byGround * (gnd - out) - byInput * (vin - out));
    },
  };
}

/**
 * Op-amps. Pins of one: plus, minus, out; they share the supply pins.
 * WHY the speed limit (as real ones have): the output can't jump, which also keeps the
 * calculation stable when the output is connected back to the input.
 */
export function opamps(list, high, low, { gain = 1e5, slew = 0.5e6, room = 1.5, ohms = 50 } = {}) {
  const was = list.map(() => 0);
  return {
    curved: true,
    stamp(s) {
      s.g(high, low, 1e-4);
      list.forEach(({ plus, minus, out }, k) => {
        s.g(plus, low, 1e-10);
        s.g(minus, low, 1e-10);
        const [bottom, top] = [s.v(low) + 0.02, Math.max(s.v(low) + 0.02, s.v(high) - room)];
        const [least, most] = [Math.max(bottom, was[k] - slew * s.h), Math.min(top, was[k] + slew * s.h)];
        const wanted = gain * (s.v(plus) - s.v(minus));
        const middle = (top + bottom) / 2;
        const inside = wanted + middle > least && wanted + middle < most;
        if (inside) {
          s.g(out, low, 1 / ohms);
          s.gm(low, out, plus, minus, gain / ohms);
          s.i(low, out, (middle - s.v(low)) / ohms);
        } else {
          const level = wanted + middle >= most ? Math.max(most, Math.min(least, top)) : Math.min(least, Math.max(most, bottom));
          s.source(out, low, level - s.v(low), ohms);
        }
      });
    },
    after(s) {
      list.forEach(({ out }, k) => { was[k] = s.v(out); });
      return false;
    },
  };
}

/** NE555 timer. Pins 1–8: GND, TRIG, OUT, RESET, CTRL, THRES, DISCH, VCC. */
export function timer555() {
  const [GND, TRIG, OUT, RESET, CTRL, THRES, DISCH, VCC] = [0, 1, 2, 3, 4, 5, 6, 7];
  const device = {
    on: false, powered: false,
    stamp(s) {
      s.g(VCC, CTRL, 1 / 5000);
      s.g(CTRL, GND, 1 / 10000);
      s.g(VCC, GND, 6e-4);
      s.g(RESET, VCC, 1e-5); // a loose reset pin counts as "don't reset"
      s.g(THRES, GND, 1e-9);
      s.g(TRIG, GND, 1e-9);
      if (!device.powered) return s.g(OUT, GND, OFF);
      if (device.on) s.source(OUT, VCC, -1.2, 8);
      else s.g(OUT, GND, 1 / 8);
      s.g(DISCH, GND, device.on ? OFF : 1 / 12);
    },
    watch: (s) => (device.powered ? [s.v(THRES) - s.v(CTRL), s.v(TRIG) - (s.v(CTRL) + s.v(GND)) / 2, s.v(RESET) - s.v(GND) - 0.7] : []),
    after(s) {
      const { on, powered } = device;
      device.powered = s.v(VCC) - s.v(GND) > 3;
      if (s.v(RESET) - s.v(GND) < 0.7) device.on = false;
      else if (s.v(TRIG) < (s.v(CTRL) + s.v(GND)) / 2) device.on = true;
      else if (s.v(THRES) > s.v(CTRL)) device.on = false;
      return on !== device.on || powered !== device.powered;
    },
  };
  return device;
}

/**
 * Chips that only know high and low.
 *   inputs, outputs: pin numbers; high, low: the supply pins
 *   logic(levels, rose): levels[i] is true if input i is high, rose[i] if it just became high.
 *     Returns the new outputs (true, false, or null for "not connected").
 *   switches: V at which an input counts as high; 0 means the middle of the supply
 *   steady: inputs with a clear gap between "becomes high" and "becomes low" (Schmitt trigger)
 *   rest: s it stays off when the supply was too low. WHY: a driver that switches off lets a weak
 *     battery recover at once. Without a rest it would go on and off a million times per second.
 */
export function logicChip({ inputs, outputs, high, low, logic, ohms = 40, least = 2, most = 7, steady = false, pull = 0, switches = 0, rest = 1e-4 }) {
  let asleep = -1; // until this time
  const levels = inputs.map(() => false);
  let state = outputs.map(() => false);
  let started = false;
  const gap = steady ? 0.18 : 0.02; // part of the supply voltage
  const edge = (s, k) => (switches ? s.v(low) + switches + (levels[k] ? -0.2 : 0.2) : middle(s, k));
  const middle = (s, k) => s.v(low) + (s.v(high) - s.v(low)) * (0.5 + (levels[k] ? -gap : gap));
  const device = {
    powered: false, most,
    get state() { return state; },
    stamp(s) {
      s.g(high, low, 1e-6);
      for (const pin of inputs) s.g(pin, low, pull || 1e-9);
      outputs.forEach((pin, k) => {
        if (!device.powered || state[k] === null) return s.g(pin, low, OFF);
        s.g(pin, state[k] ? high : low, 1 / ohms);
      });
    },
    watch: (s) => (device.powered ? inputs.map((pin, k) => s.v(pin) - edge(s, k)) : []),
    after(s) {
      const was = device.powered;
      device.powered = s.v(high) - s.v(low) > (was ? least : least + 0.05) && s.time >= asleep;
      if (!device.powered) { started = false; if (was) asleep = s.time + rest; return was; }
      const rose = inputs.map((pin, k) => {
        const now = s.v(pin) > edge(s, k);
        const up = started && now && !levels[k];
        levels[k] = now;
        return up;
      });
      started = true;
      const next = logic(levels, rose);
      const jumped = !was || next.some((v, k) => v !== state[k]);
      state = next;
      return jumped;
    },
  };
  return device;
}

/** Four half bridges for motors (L293D). Each: { input, enable, out }. */
export function bridge(list, { ground, logic, power }) {
  const chip = logicChip({
    inputs: list.flatMap((h) => [h.input, h.enable]), outputs: [], high: logic, low: ground, least: 4, most: 36,
    logic: (levels) => list.map((_, k) => (levels[k * 2 + 1] ? levels[k * 2] : null)),
  });
  const inside = {
    stamp(s) {
      chip.stamp(s);
      list.forEach(({ out }, k) => {
        const level = chip.powered ? chip.state[k] ?? null : null;
        if (level === null) s.g(out, ground, OFF);
        else if (level) s.source(out, power, -0.9, 1.2);
        else s.source(out, ground, 0.3, 1.2);
      });
    },
    watch: chip.watch,
    after: chip.after,
  };
  const guard = () => diode({ leak: () => 1e-9, slope: 1.7, ohms: 0.3 });
  const pins = 13;
  return Object.assign(together(pins, [
    { device: inside, on: Array.from({ length: pins }, (_, i) => i) },
    ...list.flatMap(({ out }) => [{ device: guard(), on: [ground, out] }, { device: guard(), on: [out, power] }]),
  ]), { chip });
}
