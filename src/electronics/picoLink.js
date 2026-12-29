// picoLink.js — the page's side of the connection to the Pico's worker.

import wasmUrl from '@micropython/micropython-webassembly-pyscript/micropython.wasm?url';

// The program runs slightly ahead of the robot, so its orders arrive in time. On a slow
// device each picture takes longer, so it has to run further ahead.
const LEAST_AHEAD = 0.04; // s
const MOST_AHEAD = 0.15;  // s
const STUCK_AFTER = 1500; // ms without an answer

export class PicoLink {
  /** on: { print(lines), status(name, error), changes(list) } — times are in robot seconds. */
  constructor(libraries, on) {
    this.libraries = libraries;
    this.on = on;
    this.worker = null;
    this.registers = undefined; // the servo boards keep their memory between programs
    this.spare = this.prepareWorker();
  }

  // WHY a spare: loading MicroPython takes a moment. With one ready, Run starts at once.
  prepareWorker() {
    const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onerror = () => { worker.broken = true; };
    worker.onmessage = ({ data }) => { worker.broken ||= data.type === 'crashed'; };
    worker.postMessage({
      type: 'prepare',
      libraries: this.libraries,
      wasmUrl: new URL(wasmUrl, document.baseURI).href,
    });
    return worker;
  }

  run(code, robotTime) {
    this.stop();
    this.began = robotTime;
    this.waiting = true;
    this.askedAt = performance.now();
    this.lastTick = robotTime;
    this.ahead = LEAST_AHEAD;
    this.stuck = false;
    this.started = false;
    if (this.spare.broken) this.spare = this.prepareWorker(); // e.g. it was offline: try again
    const worker = this.spare;
    this.worker = worker;
    this.spare = this.prepareWorker();
    worker.onmessage = ({ data }) => {
      if (worker === this.worker) this.receive(data); // ignore late mail from a stopped one
    };
    worker.onerror = () => this.fail('The virtual Pico could not start. Check your connection and try again.');
    worker.postMessage({ type: 'start', code, registers: this.registers });
    this.on.status('starting');
  }

  /** Stopping a worker always works, even in the middle of an endless loop. */
  stop() {
    this.worker?.terminate();
    this.worker = null;
  }

  /** Like unplugging the servo boards: they forget everything. */
  powerOff() {
    this.stop();
    this.registers = undefined;
  }

  fail(text) {
    this.stop();
    this.on.status('error', { text, line: null });
  }

  /** Call once per frame: lets the program run up to just after the robot's time. */
  tick(robotTime, inputs) {
    if (!this.worker) return;
    const now = performance.now();
    const needed = 2.5 * (robotTime - this.lastTick);
    this.lastTick = robotTime;
    this.ahead = Math.min(MOST_AHEAD, Math.max(LEAST_AHEAD, needed, this.ahead * 0.98));
    if (!this.waiting) {
      this.waiting = true;
      this.askedAt = now;
      this.worker.postMessage({ type: 'advance', time: (robotTime - this.began + this.ahead) * 1000, inputs });
    } else if (this.started && !this.stuck && now - this.askedAt > STUCK_AFTER) {
      this.stuck = true;
      this.on.status('stuck');
    }
  }

  receive(message) {
    if (message.lines?.length) this.on.print(message.lines);
    if (message.type === 'crashed') return this.fail(message.text);
    if (message.type === 'printed') return;
    this.waiting = false;
    if (message.type === 'started') {
      this.started = true;
      this.on.status('running');
      return;
    }
    if (this.stuck) {
      this.stuck = false;
      this.on.status('running');
    }
    this.registers = message.registers;
    this.on.changes(message.changes.map((c) => ({ ...c, time: this.began + c.time / 1000 })));
    if (message.state !== 'running') {
      this.stop();
      this.on.status(message.state, message.error);
    }
  }
}
