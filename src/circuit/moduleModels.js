// moduleModels.js — how the ready-made boards behave: sensors, drivers, the screen, converters.
//
// Every sensor has "felt": what it feels now. On the Circuit page that comes from its sliders, on
// the Machine page from the simulated world (see machine/machineCircuit.js). Null: the sliders.

import { inductor, logicChip, diode, regulator, together } from './models.js';
import { Memory } from './solver.js';

const OFF = 1e-9;
const HANGS = 0.1; // V between switching on and off, or a board could flicker

/** Is there enough voltage between two pins? Counts how often it came back: chips forget then. */
function powerSwitch(plus, minus, least) {
  const own = {
    on: false, times: 0,
    after(s) {
      const volts = s.v(plus) - s.v(minus);
      const now = volts > (own.on ? least - HANGS : least);
      if (now && !own.on) own.times += 1;
      const jumped = now !== own.on;
      own.on = now;
      return jumped;
    },
  };
  return own;
}

/**
 * A board with an I2C chip. Pins: VCC, GND, SDA, SCL, and more for "extra". What the chip does is in
 * pico/chips.js, next to the program. Here it only needs power, and listens to what it "shows".
 */
export function busBoard(feels, { draws = 0.004, least = 2.5, extra } = {}) {
  const power = powerSwitch(0, 1, least);
  const device = {
    felt: null, queue: [], shown: null,
    get on() { return power.on; },
    get power() { return power.times; },
    feels: () => device.felt ?? feels(),
    stamp(s) {
      s.g(0, 1, device.on ? draws / 3.3 : 1e-6);
      for (const wire of [2, 3]) s.g(wire, 0, 1e-4); // 10 kΩ to plus, as on every such board
      extra?.stamp(s, device);
    },
    after(s) {
      let jumped = power.after(s);
      if (!device.on) { device.queue.length = 0; device.shown = null; }
      while (device.queue.length && device.queue[0].at <= s.time + 1e-9) { device.shown = device.queue.shift().shows; jumped = true; }
      return extra?.after?.(s, device) || jumped;
    },
  };
  if (extra?.soonest) device.soonest = (t) => extra.soonest(t, device);
  return device;
}

/** PCA9685. Pins: VCC, GND, SDA, SCL, V+, then the 16 signals. V+ is only for the servos. */
export function servoBoard() {
  const FIRST = 5;
  const phase = (t, { freq }) => { const x = t * freq; return x - Math.floor(x); };
  const high = (t, shown, n) => phase(t, shown) < shown.duty[n];
  return busBoard(() => null, {
    draws: 0.01,
    extra: {
      stamp(s, { on, shown }) {
        s.g(4, 1, 1e-6);
        const t = s.next - s.h / 2;
        for (let n = 0; n < 16; n++) {
          if (on && shown && high(t, shown, n)) s.g(FIRST + n, 0, 1 / 220);
          else s.g(FIRST + n, 1, on ? 1 / 220 : 1e-6);
        }
      },
      soonest(t, { on, shown, queue }) {
        let next = queue.length ? Math.max(t, queue[0].at) : Infinity;
        if (!on || !shown) return next;
        const round = Math.floor(t * shown.freq + 1e-6);
        const edge = (x) => { const at = (round + x) / shown.freq; if (at > t + 1e-9) next = Math.min(next, at); };
        edge(1);
        for (const duty of shown.duty) if (duty > 0 && duty < 1) edge(duty);
        return next;
      },
    },
  });
}

/**
 * HC-SR04, distance with sound. Pins: VCC, TRIG, ECHO, GND. A pulse on TRIG, then ECHO is high for
 * as long as the sound is on its way: 5.8 ms for 1 m and back.
 */
export function soundDistance(feels) {
  const power = powerSwitch(0, 3, 2.8);
  let was = false;
  let echo = null; // { from, to }
  const device = {
    felt: null, power: 1,
    get on() { return power.on; },
    feels: () => device.felt ?? feels(),
    stamp(s) {
      s.g(0, 3, device.on ? 0.003 : 1e-6);
      s.g(1, 3, 1e-5);
      const t = s.next - s.h / 2;
      if (device.on && echo && t > echo.from && t < echo.to) s.g(2, 0, 1 / 200);
      else s.g(2, 3, 1 / 200);
    },
    soonest: (t) => (echo ? [echo.from, echo.to].find((x) => x > t + 1e-9) ?? Infinity : Infinity),
    after(s) {
      const jumped = power.after(s);
      const high = s.v(1) - s.v(3) > 1.6;
      if (device.on && was && !high && (!echo || s.time > echo.to)) {
        const { metres } = device.feels();
        const from = s.time + 0.45e-3; // first it sends eight clicks
        echo = { from, to: from + (metres === null ? 0.038 : (2 * metres) / 343) };
      }
      const changed = was !== high;
      was = high;
      return jumped || changed || Boolean(echo && Math.min(Math.abs(s.time - echo.from), Math.abs(s.time - echo.to)) < 1e-8);
    },
  };
  return device;
}

/** A sensor whose OUT is a voltage between 0 and its supply. Pins: VCC, GND, OUT. share(felt) → 0 to 1. */
export function shareSensor(feels, share, { ohms = 10e3, draws = 0.01 } = {}) {
  const device = {
    felt: null,
    feels: () => device.felt ?? feels(),
    stamp(s) {
      const part = Math.min(0.99, Math.max(0.01, share(device.feels())));
      s.g(0, 1, draws / 3.3);
      s.g(0, 2, part / ohms);
      s.g(2, 1, (1 - part) / ohms);
    },
  };
  return device;
}

/** A thin sheet that conducts better the harder it is pressed. */
export function forceSheet(feels) {
  const device = {
    felt: null,
    feels: () => device.felt ?? feels(),
    stamp(s) { s.g(0, 1, 1e-7 + Math.max(0, device.feels().newton) / 60e3); },
  };
  return device;
}

/** A contact that a machine can press too. */
export function endSwitch(p) {
  let was = null;
  const device = {
    felt: null,
    get closed() { return device.felt ? device.felt.pressed : Boolean(p.on); },
    stamp(s) { s.g(0, 1, device.closed ? 50 : OFF); },
    after() { const jumped = was !== null && was !== device.closed; was = device.closed; return jumped; },
  };
  return device;
}

/**
 * Drivers for motors, as ready-made boards.
 *   halves: [{ out, up, down }]: up/down say from the levels if it pulls to plus or to minus
 *   high, low: { volts, ohms } lost on the way to plus and to minus
 */
export function driverBoard({ pins, inputs, halves, plus, minus, least, high, low, draws = 0.01, five }) {
  const chip = logicChip({ inputs: inputs.map((i) => i.pin), outputs: [], high: plus, low: minus, least, most: 46, switches: 1.6, rest: 3e-3, logic: (levels) => { state = levels; return []; } });
  let state = inputs.map(() => false);
  let before = '';
  const inside = {
    stamp(s) {
      chip.stamp(s);
      s.g(plus, minus, chip.powered ? draws / 7 : OFF);
      if (five) s.g(five, minus, 1e-3); // the little light on the board
      for (const { pin, pulled } of inputs) if (pulled) s.source(pin, minus, chip.powered ? 3.3 : 0, 10e3); // open is high, as TTL inputs are
      for (const { out, up, down } of halves) {
        if (chip.powered && up(state)) s.source(out, plus, -high.volts, high.ohms);
        else if (chip.powered && down(state)) s.source(out, minus, low.volts, low.ohms);
        else s.g(out, minus, OFF);
      }
    },
    watch: chip.watch,
    after(s) {
      const jumped = chip.after(s);
      const now = state.join();
      const changed = now !== before;
      before = now;
      return jumped || changed;
    },
  };
  const guard = () => diode({ leak: () => 1e-9, slope: 1.7, ohms: 0.1 });
  return Object.assign(together(pins, [
    { device: inside, on: Array.from({ length: pins }, (_, i) => i) },
    ...halves.flatMap(({ out }) => [{ device: guard(), on: [minus, out] }, { device: guard(), on: [out, plus] }]),
    ...(five ? [{ device: regulator({ volts: 5, drop: 1.5, most: 0.5 }), on: [plus, minus, five] }] : []),
  ]), { chip });
}

/**
 * A brushless motor with its driver built in, like the actuators of walking robots. Pins: +, −, PWM, DIR.
 * WHY no single pulses inside: such a driver measures how much of the time PWM is high, and makes the
 * currents of its three coils itself, much faster than anything else here. Seen from outside it is a
 * motor that gets that share of the supply, with a limit for its current.
 */
export function brushless(p, motor, { ohms, push, most, least }) {
  let edge = null;  // when PWM went high
  let was = null;
  let last = 0;     // s: when PWM changed
  let high = 0;     // s it was high in this pulse
  let input = 0;    // A from the supply
  let volts = 0;    // for the motor
  const driver = {
    inside: 2, share: 0, on: false,
    stamp(s) {
      s.g(0, 1, driver.on ? 0.02 / 12 : 1e-5);
      s.g(2, 1, 1e-5);
      s.g(3, 1, 1e-5);
      s.i(0, 1, input);
      if (!driver.on) { s.g(4, 1, 1e-5); s.g(5, 1, 1e-5); return; }
      s.source(4, 1, Math.max(0, volts), 1e-3);
      s.source(5, 1, Math.max(0, -volts), 1e-3);
    },
    watch: (s) => [s.v(2) - s.v(1) - 1.5, s.v(3) - s.v(1) - 1.5],
    after(s) {
      const supply = s.v(0) - s.v(1);
      const now = s.v(2) - s.v(1) > 1.5;
      if (now !== was) {
        if (now && edge !== null) driver.share = high / Math.max(1e-9, s.time - edge);
        if (now) edge = s.time; else if (edge !== null) high = s.time - edge;
        was = now;
        last = s.time;
      } else if (s.time - last > 0.02) { driver.share = now ? 1 : 0; edge = null; } // no pulses: always on, or off
      const on = supply > (driver.on ? 0.8 : 1) * least;
      const back = push * motor.speed.now;
      const way = s.v(3) - s.v(1) > 1.5 ? -1 : 1;
      const limit = (v) => Math.max(back - most * ohms, Math.min(back + most * ohms, v));
      const wish = on ? limit(way * driver.share * supply) : 0;
      const jumped = on !== driver.on || Math.abs(wish - volts) > 0.02 * Math.max(1, supply);
      driver.on = on;
      volts = wish;
      const power = on ? volts * motor.flow.now : 0;
      input += (power / 0.95 ** Math.sign(power) / Math.max(3, supply) - input) * Math.min(1, s.h / 1e-4);
      return jumped;
    },
  };
  const both = together(4, [{ device: driver, on: [0, 1, 2, 3] }, { device: motor, on: [4, 5] }]);
  Object.assign(both, { speed: motor.speed, flow: motor.flow, follow: motor.follow, driver });
  // WHY not in the line above: Object.assign would copy the number and not the getter
  return Object.defineProperty(both, 'charge', { get: () => motor.charge, set: (v) => { motor.charge = v; } });
}

/** A switching converter. Pins: IN, GND, OUT. What goes in and what comes out are the same power, almost. */
export function converter(volts, { most, share = 0.88 }) {
  let input = 0; // A
  let weak = 1;  // less than 1: it can't keep up the voltage
  const device = {
    on: false,
    stamp(s) {
      s.g(0, 1, 2e-4);
      if (device.on) { s.i(0, 1, input); s.source(2, 1, volts() * weak, 0.03); } else s.g(2, 1, 1e-4);
    },
    after(s) {
      const [vin, out] = [s.v(0) - s.v(1), s.v(2) - s.v(1)];
      const on = vin > (device.on ? 3.5 : 4);
      const jumped = on !== device.on;
      device.on = on;
      const amps = on ? Math.max(0, (volts() * weak - out) / 0.03) : 0;
      // It can only make less. Too much current, and the voltage goes down.
      const wish = Math.min(1, (0.97 * vin) / volts(), amps > 0.1 ? (weak * most) / amps : 1);
      weak += (wish - weak) * (wish < weak ? 1 : Math.min(1, s.h / 1e-3));
      input += ((amps * out) / share / Math.max(3, vin) - input) * Math.min(1, s.h / 5e-5);
      return jumped;
    },
  };
  return device;
}

/**
 * A coil that you wound yourself. On the Machine page magnets and iron act on it: then "back" is the
 * voltage that they make in it, and "henry" its inductance with all iron near it. Both come from there
 * in every step. numbers() → { ohms, henry, most }
 */
export function winding(numbers) {
  const flow = new Memory(0, 0.02 * numbers().most);
  let mean = 0;
  const line = (s) => {
    const { ohms, henry } = numbers();
    const l = device.henry ?? henry;
    return { g: 1 / (ohms + l * s.first), back: l * s.rest(flow) + device.back };
  };
  const device = {
    memories: [flow], flow, henry: null, back: 0,
    watts: 0,           // heat, the mean of about 20 ms: with PWM one look says nothing
    charge: 0, heat: 0, // A·s that went through and J that it made, since somebody took them
    stamp(s) {
      const { g, back } = line(s);
      s.g(0, 1, g + 1 / 5000); // and losses, as in the relay
      s.i(0, 1, -back * g);
    },
    remember(s) {
      const { g, back } = line(s);
      flow.now = g * (s.v(0) - s.v(1) - back);
    },
    after(s) {
      const [a, b] = [flow.one, flow.two];
      device.charge += ((a + b) / 2) * s.h;
      const watts = (numbers().ohms * (a * a + a * b + b * b)) / 3;
      device.heat += watts * s.h;
      // At full speed the Pico's fast PWM is shown much slower (see pico/device.js). The current of so
      // small a coil then jumps far more than it really would, so there only its mean counts.
      mean += Math.min(1, s.h / 1.5e-3) * (a - mean);
      const shown = s.longest > 5e-4 ? numbers().ohms * mean * mean : watts;
      device.watts += Math.min(1, s.h / 0.02) * (shown - device.watts);
      return false;
    },
  };
  return device;
}

/** A coil that pulls its core in. share: how much of its full current flows. */
export function solenoid({ ohms, volts }) {
  const coil = inductor(() => 0.02, () => ohms, (0.01 * volts) / ohms);
  return {
    memories: coil.memories,
    get share() { return Math.min(1, Math.abs(coil.flow.now) / (volts / ohms)); },
    stamp(s) { coil.stamp(s); s.g(0, 1, 1 / 5000); },
    remember: coil.remember,
  };
}

/**
 * A stepper motor has two coils. Pins: A1, A2, B1, B2. The two currents say where its field points.
 * back: V per rad/s that each coil makes when the shaft turns.
 */
export function stepper({ ohms, henry, amps, steps }) {
  const coils = [0, 1].map(() => inductor(() => henry, () => ohms, 0.005 * amps));
  const both = together(4, [{ device: coils[0], on: [0, 1] }, { device: coils[1], on: [2, 3] }]);
  const device = Object.assign(both, {
    turned: 0, // rad of the shaft, all steps together
    share: 0,
    follow() {
      const [a, b] = coils.map((c) => c.flow.now);
      device.share = Math.min(1.5, Math.hypot(a, b) / amps);
      if (device.share < 0.05) return;
      const wide = (2 * Math.PI) / (steps / 4); // rad of the shaft for one round of the currents
      const field = (Math.atan2(b, a) / (2 * Math.PI)) * wide;
      device.turned += field - device.turned - wide * Math.round((field - device.turned) / wide);
    },
  });
  const { after } = both;
  device.after = (s) => { const jumped = after(s); device.follow(); return jumped; };
  return device;
}

/**
 * A4988: one pulse on STEP is one (part of a) step. It keeps the current in the coils right by itself.
 * Pins: VDD, GND, VM, STEP, DIR, ~EN, 1A, 1B, 2A, 2B.
 */
export function stepperDriver(p) {
  const [VDD, GND, VM, STEP, DIR, EN] = [0, 1, 2, 3, 4, 5];
  let place = 0.5; // in full steps
  const chip = logicChip({
    inputs: [STEP, DIR, EN], outputs: [], high: VDD, low: GND, least: 2.9, most: 6, pull: 1e-5,
    logic([, dir, off], [step]) {
      if (step) { place = (place + (dir ? 1 : -1) / Number(p.parts)) % 4; device.pulses += 1; }
      device.free = off;
      return [];
    },
  });
  let before = place;
  // Each coil: which current it should have, and if it gets the full supply to reach that quickly
  const coils = [0, 1].map((k) => ({ a: 6 + 2 * k, b: 7 + 2 * k, wish: 0, full: 0, amps: 0 }));
  const LOW = 0.3; // Ω of the switches in the chip
  const flowOf = (s, { a, b, wish }) => (wish < 0 ? -(s.v(a) - s.v(GND)) : s.v(b) - s.v(GND)) / LOW;
  const device = {
    pulses: 0, free: false, on: false, coils,
    stamp(s) {
      chip.stamp(s);
      s.g(VM, GND, 1e-4);
      const supply = s.v(VM) - s.v(GND);
      for (const c of coils) {
        if (!device.on) { s.g(c.a, GND, OFF); s.g(c.b, GND, OFF); continue; }
        // One end lies at ground, the other gets the current. That turns around with its direction.
        const [warm, cold] = c.wish < 0 ? [c.b, c.a] : [c.a, c.b];
        s.g(cold, GND, 1 / LOW);
        if (c.full) s.source(warm, GND, c.full * Math.sign(c.wish || 1) * device.supply, LOW);
        else { s.i(GND, warm, Math.abs(c.wish)); s.g(warm, GND, 1e-4); }
        s.i(VM, GND, Math.min(3, Math.abs(c.power) / Math.max(6, supply)));
      }
    },
    supply: 0,
    watch: (s) => [...chip.watch(s), ...coils.map((c) => (device.on && c.full ? flowOf(s, c) - c.wish : 1))],
    after(s) {
      let jumped = chip.after(s);
      const supply = s.v(VM) - s.v(GND);
      device.supply = supply;
      const on = chip.powered && !device.free && supply > (device.on ? 6 : 7);
      if (on !== device.on) { device.on = on; jumped = true; for (const c of coils) Object.assign(c, { wish: 0, full: 0, amps: 0, power: 0 }); before = null; }
      if (!on) return jumped;
      for (const c of coils) {
        c.amps = flowOf(s, c);
        c.power = c.amps * (s.v(c.a) - s.v(c.b));
        if (c.full && (c.amps - c.wish) * c.full >= 0) { c.full = 0; jumped = true; }
        else if (!c.full && Math.abs(s.v(c.a) - s.v(c.b)) > supply) { c.full = Math.sign(c.wish); jumped = true; }
      }
      if (place !== before) {
        before = place;
        const turn = (place * Math.PI) / 2;
        [Math.cos(turn), Math.sin(turn)].forEach((share, k) => {
          const c = coils[k];
          c.wish = share * p.amps;
          c.full = Math.abs(c.wish - c.amps) > 0.02 * p.amps ? Math.sign(c.wish - c.amps) : 0;
        });
        jumped = true;
      }
      return jumped;
    },
  };
  return device;
}
