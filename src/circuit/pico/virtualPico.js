// virtualPico.js — a Raspberry Pi Pico for circuits: real MicroPython, with pins that are
// connected to the simulation. The Program page has its own one, for the robot.

import { loadMicroPython } from '@micropython/micropython-webassembly-pyscript/micropython.mjs';
import { awaitEverywhere } from '../../electronics/simplePython.js';

const PINS = 29;         // GP0 to GP28; 25 is the LED on the board
const LOOP_COST = 0.02;  // ms that one round of a while loop takes, about as on a real Pico
const IN = 0;

/** Let everything Python has queued up finish before we look at the result. */
const letPythonRun = () => new Promise((resolve) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); resolve(); };
  port2.postMessage(0);
});

export class VirtualPico {
  /** libraries: { 'machine.py': source, … } */
  static async create({ libraries, print = console.log, wasmUrl }) {
    const pico = new VirtualPico();
    pico.python = await loadMicroPython({ url: wasmUrl, stdout: print, stderr: print });
    pico.python.registerJsModule('_board', pico.hardware());
    pico.python.FS.mkdir('/lib');
    for (const [name, source] of Object.entries(libraries)) pico.python.FS.writeFile(`/lib/${name}`, source);
    pico.python.runPython("import sys\nsys.path.append('/lib')\nimport _setup\nimport _simple as _c");
    pico.wakePython = pico.python.globals.get('_setup').wake;
    pico.pinChanged = pico.python.globals.get('_c').pin_changed;
    return pico;
  }

  constructor() {
    this.clock = 0;     // ms since the program started
    this.limit = 0;     // ms: until here it may run now
    this.wakeAt = null; // ms: when Python wants to go on
    this.state = 'ready';
    this.changes = [];
    this.pins = Array.from({ length: PINS }, () => ({ mode: IN, pull: 0, level: 0, freq: 0, duty: 0, listens: 0, guessed: -1 }));
    this.outside = { levels: new Array(PINS).fill(0), adc: {} };
  }

  hardware() {
    const change = (n, values) => {
      const pin = this.pins[n];
      if (Object.entries(values).every(([k, v]) => pin[k] === v)) return;
      Object.assign(pin, values);
      this.changes.push({ time: this.clock, pin: n, mode: pin.mode, pull: pin.pull, level: pin.level, freq: pin.freq, duty: pin.duty });
    };
    return {
      ticks_us: () => Math.round(this.clock * 1000),
      wake_in: (ms) => { this.wakeAt = this.clock + ms; },
      skip_us: (us) => { this.clock += us / 1000; },
      due: () => { this.clock += LOOP_COST; return this.clock >= this.limit; },
      set_mode: (n, mode, pull) => {
        change(n, { mode, pull, freq: 0 });
        // The circuit reacts a moment later. Until then: what the pull resistor would do. Otherwise
        // a button with PULL_UP would seem pressed at the start.
        if (mode === IN && pull) { this.outside.levels[n] = pull === 1 ? 1 : 0; this.pins[n].guessed = this.clock; }
      },
      set_level: (n, level) => change(n, { level, freq: 0 }),
      out_level: (n) => this.pins[n].level,
      // Like the real chip: the level that is really on the pin
      get_level: (n) => (this.pins[n].mode === IN ? this.outside.levels[n] : this.pins[n].level),
      set_pwm: (n, freq, duty) => change(n, { mode: 1, freq, duty, level: 0 }),
      listen: (n, edges) => { this.pins[n].listens = edges; },
      read_adc: (n) => {
        const volts = n === 4 ? 0.706 - (25 - 27) * 0.001721 : this.outside.adc[n] ?? 0; // 4: its own temperature, 25 °C
        const steps = Math.max(0, Math.min(4095, Math.round((volts / 3.3) * 4095)));
        return steps * 16 + (steps >> 8);
      },
    };
  }

  /** The levels and voltages that the circuit puts on the pins. time (ms): when it measured them. */
  setInputs({ levels: measured, adc, time = Infinity }) {
    const levels = measured.map((level, n) => (this.pins[n].guessed >= time ? this.outside.levels[n] : level));
    const before = this.outside.levels;
    this.outside = { levels, adc };
    this.pins.forEach((pin, n) => {
      if (pin.listens && pin.mode === IN && levels[n] !== before[n]) this.pinChanged(n, levels[n] ? 8 : 4);
    });
  }

  start(code) {
    this.state = 'running';
    const run = async () => this.python.runPythonAsync(awaitEverywhere(code.replace(/^asyncio\.run\(/gm, 'await asyncio.run(')));
    run().then(
      () => { this.state = 'finished'; },
      (error) => { this.state = 'error'; this.error = explain(error); },
    );
  }

  /** Run up to "time" (ms). Returns [{ time, pin, mode, pull, level, freq, duty }]. */
  async advanceTo(time) {
    this.limit = time;
    await letPythonRun();
    while (this.state !== 'error' && this.wakeAt !== null && this.wakeAt <= time) {
      this.clock = Math.max(this.clock, this.wakeAt);
      this.wakeAt = null;
      this.wakePython();
      await letPythonRun();
    }
    if (this.wakeAt === null || this.wakeAt > time) this.clock = Math.max(this.clock, time);
    const { changes } = this;
    this.changes = [];
    return changes;
  }

  /** Timers and buttons with irq() go on after the last line of a program. */
  get idle() { return this.state === 'finished' && this.wakeAt === null && this.pins.every((p) => !p.listens); }
}

function explain(error) {
  const text = String(error.message ?? error).trim().replaceAll('"<stdin>"', '"main.py"');
  const lines = [...text.matchAll(/"main\.py", line (\d+)/g)];
  return { text, line: lines.length ? Number(lines.at(-1)[1]) : null };
}
