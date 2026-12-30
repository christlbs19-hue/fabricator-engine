// device.js — the electrical side of the Raspberry Pi Pico: power supply and pins.
//
// The program runs somewhere else (virtualPico.js), a little ahead of the circuit. It sends lists
// of "at this moment, that pin did this". They wait in queue until the circuit is there.

export const GPIO = [...Array.from({ length: 23 }, (_, n) => n), 26, 27, 28];
export const PICO_PINS = [...GPIO.map((n) => `GP${n}`), '3V3', 'VSYS', 'VBUS', 'GND'];
const [V33, VSYS, VBUS, GND] = [26, 27, 28, 29];
const LED = 25; // the light on the board
const [IN, OUT, OPEN] = [0, 1, 2];

const DRIVE = 35;     // Ω of an output, from the chip's current curves (12 mA setting)
const PULL = 55e3;    // Ω of PULL_UP and PULL_DOWN
const OWN = 0.025;    // A that the board needs for itself
const CONVERTER = 0.87; // this part of the power reaches the 3.3 V side
const WAKES = 1.85;   // V on VSYS
const SLEEPS = 1.6;
const RESTART = 0.1;  // s without power before it starts again

export function picoDevice(p) {
  const io = Array.from({ length: 29 }, () => ({ mode: IN, pull: 0, level: 0, freq: 0, duty: 0, since: 0 }));
  let fromUsb = true;   // is the diode between VBUS and VSYS open?
  let input = 0;        // A that the converter takes
  let offAt = -1;
  let longest = 2e-3;
  const device = {
    on: false, queue: [], io, levels: new Array(29).fill(0), adc: {}, fastest: 0,

    /** Forget what the last program did with the pins. */
    clear() { device.queue.length = 0; for (const pin of io) Object.assign(pin, { mode: IN, pull: 0, level: 0, freq: 0, duty: 0 }); },

    /** Is this pin high now? Between the edges, so never exactly on one. */
    high(pin, time) {
      if (!pin.freq) return pin.level;
      const turns = (time - pin.since) * rate(pin);
      if (turns < 0) return false; // its first pulse is still to come
      return turns - Math.floor(turns) < pin.duty;
    },

    /** How bright the light on the board is, 0 to 1. */
    get led() { const pin = io[LED]; return !device.on || pin.mode !== OUT ? 0 : pin.freq ? pin.duty : pin.level; },

    stamp(s) {
      longest = s.longest;
      const time = s.next - s.h / 2;
      if (p.power === 'usb') s.source(VBUS, GND, 5, 0.15);
      else s.g(VBUS, GND, 1e-6);
      if (fromUsb) s.source(VBUS, VSYS, 0.25, 0.3);
      s.g(VSYS, GND, 1e-6);
      if (device.on) {
        s.source(V33, GND, 3.3, 0.05);
        s.g(V33, GND, OWN / 3.3);
        s.i(VSYS, GND, input);
      } else s.g(V33, GND, 1e-3);
      GPIO.forEach((n, k) => {
        const pin = io[n];
        s.g(k, GND, 1e-8);
        if (!device.on) return;
        if (pin.mode !== IN) {
          const high = device.high(pin, time);
          if (high && pin.mode === OUT) s.g(k, V33, 1 / DRIVE);
          if (!high) s.g(k, GND, 1 / DRIVE);
        }
        if (pin.pull & 1) s.g(k, V33, 1 / PULL);
        if (pin.pull & 2) s.g(k, GND, 1 / PULL);
      });
    },

    /** The next moment something changes by itself. */
    soonest(t) {
      let next = Infinity;
      if (device.queue.length) next = Math.max(t, device.queue[0].at);
      if (!device.on) return next;
      for (const pin of io) {
        if (!pin.freq || pin.duty <= 0 || pin.duty >= 1) continue;
        const f = rate(pin);
        if (t < pin.since - 1e-9) { next = Math.min(next, pin.since); continue; }
        const turn = Math.floor((t - pin.since) * f + 1e-6);
        const edge = pin.since + (turn + pin.duty) / f;
        next = Math.min(next, edge > t + 1e-9 ? edge : pin.since + (turn + 1) / f);
      }
      return next;
    },

    after(s) {
      const ground = s.v(GND);
      const own = s.v(VSYS) - ground;
      let jumped = false;
      // The diode: closes when the current would go back
      const open = s.v(VBUS) - s.v(VSYS) > 0.25;
      if (open !== fromUsb) { fromUsb = open; jumped = true; }
      if (device.on && own < SLEEPS) { device.on = false; offAt = s.time; device.clear(); jumped = true; }
      if (!device.on && own > WAKES && (offAt < 0 || s.time > offAt + RESTART)) { device.on = true; jumped = true; }
      const amps = Math.max(0, (3.3 - (s.v(V33) - ground)) / 0.05);
      input = device.on ? Math.min(1, (3.3 * amps) / CONVERTER / Math.max(1.5, own)) : 0;
      GPIO.forEach((n, k) => {
        const volts = s.v(k) - ground;
        if (volts > 2) device.levels[n] = 1;
        else if (volts < 0.8) device.levels[n] = 0;
        if (n >= 26) device.adc[n] = Math.max(0, volts);
      });
      while (device.queue.length && device.queue[0].at <= s.time + 1e-9) {
        const { pin, at, time, ...now } = device.queue.shift();
        // A new duty goes on in the same rhythm, like the real chip
        const fresh = now.freq !== io[pin].freq;
        Object.assign(io[pin], now);
        // All pulses with the same rhythm start together. WHY: then there are fewer moments at which
        // something jumps, and those are what costs time.
        if (fresh && now.freq) { const f = rate(io[pin]); io[pin].since = Math.ceil(Math.max(at, s.time) * f - 1e-6) / f; }
        jumped = true;
      }
      if (device.on && io.some((pin) => pin.freq && device.high(pin, s.time + 1e-9) !== device.high(pin, s.time - s.h / 2))) jumped = true;
      return jumped;
    },
  };
  // WHY: calculating 62,000 pulses per second would be far too much work. Faster signals are
  // shown slower, with the same share of "on". For lamps and motors that makes no difference.
  const rate = (pin) => Math.min(pin.freq, 2 / longest);
  return device;
}

/** Complaints of a real Pico. */
export function picoCheck(m, write) {
  const ground = m.volts('GND');
  for (const n of GPIO) {
    const volts = m.volts(`GP${n}`) - ground;
    if (volts > 6 || volts < -2) return { state: 'bad', breaks: true, text: `GP${n} got ${write(volts, 'V')}. That destroys the chip: 3.3 V is the most.` };
    if (volts > 3.65) return { state: 'bad', text: `GP${n} gets ${write(volts, 'V')}, and the Pico only takes 3.3 V. Use two resistors to make it lower.` };
    if (volts < -0.35) return { state: 'bad', text: `GP${n} gets less than 0 V. That can destroy the chip.` };
  }
  if (m.volts('VSYS') - ground > 5.6) return { state: 'bad', breaks: m.volts('VSYS') - ground > 7, text: `VSYS gets ${write(m.volts('VSYS') - ground, 'V')}. It takes 1.8 to 5.5 V.` };
  let all = 0;
  for (const n of GPIO) {
    const amps = Math.abs(m.amps(`GP${n}`));
    all += amps;
    if (amps > 0.025) return { state: 'bad', text: `GP${n} gives ${write(amps, 'A', 2)}. A pin is made for at most 12 mA. Use a larger resistor, or a transistor.` };
    if (amps > 0.0135) return { state: 'careful', text: `GP${n} gives ${write(amps, 'A', 2)}. A pin is made for at most 12 mA.` };
  }
  if (all > 0.055) return { state: 'careful', text: `All pins together give ${write(all, 'A', 2)}. The chip is made for 50 mA.` };
  if (-m.amps('3V3') > 0.3) return { state: 'careful', text: `${write(-m.amps('3V3'), 'A', 2)} from 3V3 is too much for long: at most 300 mA.` };
  if (m.device && !m.device.on) return { state: 'careful', text: 'It has no power. Choose “USB cable”, or connect 1.8 to 5.5 V to VSYS and GND.' };
  return null;
}
