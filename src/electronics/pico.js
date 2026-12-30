// pico.js — a virtual Raspberry Pi Pico that runs MicroPython programs.
//
// It runs the real MicroPython language, but not a copy of the Pico's chip: code
// here runs much faster than on a real Pico.
//
// WHY its own clock: "wait 20 ms" must mean 20 ms of ROBOT time, not real time.
// The program only moves on when advanceTo() lets the clock reach its next wake-up.

import { loadMicroPython } from '@micropython/micropython-webassembly-pyscript/micropython.mjs';
import { awaitEverywhere } from './simplePython.js';
import { Pca9685 } from './pca9685.js';
import { Mpu6050 } from './mpu6050.js';
import { LED_PIN, BATTERY_PIN, BATTERY_DIVIDER, SENSOR, SERVO_BOARDS, outputOf } from './wiring.js';

const MOTORS = 18;
const LOOP_COST = 0.02; // ms that one round of a while loop takes, about as on a real Pico
const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex) => (hex.match(/../g) ?? []).map((pair) => parseInt(pair, 16));

// Let everything Python has queued up finish before we look at the result.
function letPythonRun() {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { port1.close(); resolve(); };
    port2.postMessage(0);
  });
}

export class Pico {
  /**
   * libraries: { 'robot.py': source, ... } files that programs can import.
   */
  static async create({ libraries, print = console.log, wasmUrl }) {
    const pico = new Pico();
    pico.python = await loadMicroPython({ url: wasmUrl, stdout: print, stderr: print });
    pico.python.registerJsModule('_board', pico.hardware());
    pico.python.FS.mkdir('/lib');
    for (const [name, source] of Object.entries(libraries)) {
      pico.python.FS.writeFile(`/lib/${name}`, source);
    }
    pico.python.runPython("import sys\nsys.path.append('/lib')\nimport _setup\nimport _simple as _c");
    pico.wakePython = pico.python.globals.get('_setup').wake;
    return pico;
  }

  constructor() {
    this.clock = 0;       // ms since the program started
    this.limit = 1;       // ms: until here it may run now
    this.wakeAt = null;   // ms, when Python wants to run next
    this.pins = new Array(30).fill(0);
    this.battery = 0;     // V
    this.sensor = new Mpu6050();
    this.plugInBoards();
    this.state = 'ready'; // → running → finished or error
    this.lastSent = '';
  }

  /** registers: the servo boards' memory from the previous program, if there was one. */
  plugInBoards(registers = []) {
    this.chips = SERVO_BOARDS.map((_, i) => new Pca9685(registers[i]));
  }

  /** What the Python side (python/machine.py and python/_setup.py) may touch. */
  hardware() {
    const chip = (address) => (address === SENSOR ? this.sensor : this.chips[SERVO_BOARDS.indexOf(address)]);
    return {
      ticks_us: () => Math.round(this.clock * 1000),
      wake_in: (ms) => { this.wakeAt = this.clock + ms; },
      skip_us: (us) => { this.clock += us / 1000; },
      due: () => { this.clock += LOOP_COST; return this.clock >= this.limit; },
      get_pin: (n) => this.pins[n],
      set_pin: (n, value) => { this.pins[n] = value; },
      read_adc: (n) => this.readVoltage(n),
      i2c_has: (address) => chip(address) !== undefined,
      i2c_write: (address, register, hex) => chip(address).write(register, fromHex(hex)),
      i2c_read: (address, register, count) => toHex(chip(address).read(register, count)),
    };
  }

  /** What the outside world does: buttons, battery and movement. */
  setInputs({ pins = {}, battery, accel, gyro }) {
    for (const [pin, value] of Object.entries(pins)) this.pins[pin] = value;
    if (battery !== undefined) this.battery = battery;
    this.motion = accel ? { accel, gyro } : this.motion;
  }

  /** The Pico measures 0 to 3.3 V in 4096 steps and scales that up to 0–65535. */
  readVoltage(pin) {
    if (pin !== BATTERY_PIN) return 0;
    const steps = Math.min(4095, Math.round((this.battery / BATTERY_DIVIDER / 3.3) * 4095));
    return steps * 16 + (steps >> 8);
  }

  /** Start a program. It begins to run at the next advanceTo(). */
  start(code) {
    this.state = 'running';
    // On a real Pico asyncio.run() blocks until the program ends. Here it has to let
    // the page breathe, so we wait for it instead. The line numbers stay the same.
    // Ordinary programs with time.sleep() get their "await" from simplePython.js.
    const source = awaitEverywhere(code.replace(/^asyncio\.run\(/gm, 'await asyncio.run('));
    const run = async () => this.python.runPythonAsync(source);
    run().then(
      () => { this.state = 'finished'; },
      (error) => { this.state = 'error'; this.error = explain(error); },
    );
  }

  /**
   * Run the program up to `time` (ms). Returns what the outputs did:
   * [{ time, pulses: 18 numbers in µs, led }], only when something changed.
   */
  async advanceTo(time) {
    const changes = [];
    this.limit = time;
    await letPythonRun();
    this.collect(changes);
    while (this.state === 'running' && this.wakeAt !== null && this.wakeAt <= time) {
      this.clock = Math.max(this.clock, this.wakeAt);
      this.wakeAt = null;
      if (this.motion) this.sensor.measure(this.motion.accel, this.motion.gyro);
      this.wakePython();
      await letPythonRun();
      this.collect(changes);
    }
    this.clock = Math.max(this.clock, time);
    return changes;
  }

  collect(changes) {
    const pulses = Array.from({ length: MOTORS }, (_, m) => {
      const { board, output } = outputOf(m);
      return this.chips[board].pulse(output);
    });
    const led = this.pins[LED_PIN];
    const now = `${pulses} ${led}`;
    if (now === this.lastSent) return;
    this.lastSent = now;
    changes.push({ time: this.clock, pulses, led });
  }
}

/** Python's error text, plus the line in the user's own program that it points to. */
function explain(error) {
  const text = String(error.message ?? error).trim().replaceAll('"<stdin>"', '"main.py"');
  const lines = [...text.matchAll(/"main\.py", line (\d+)/g)];
  return { text, line: lines.length ? Number(lines.at(-1)[1]) : null };
}
