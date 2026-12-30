// runner.js — lets the programs of all Picos in the circuit run in step with the simulation.
// A Pico starts its program when it gets power, like a real one with a main.py.

import wasmUrl from '@micropython/micropython-webassembly-pyscript/micropython.wasm?url';
import setup from '../../electronics/python/_setup.py?raw';
import machine from './machine.py?raw';
import simple from '../../electronics/python/_simple.py?raw';

const LIBRARIES = { '_setup.py': setup, 'machine.py': machine, '_simple.py': simple };
const AHEAD = 0.04;       // s that a program runs ahead, at real speed
const STUCK_AFTER = 1500; // ms without an answer
const MOST_LINES = 200;

export class PicoRunner {
  /** changed(id): there are new messages or another state for this Pico. */
  constructor(changed) {
    this.changed = changed;
    this.runs = new Map(); // part id → run
  }

  /** { state, error, lines } of a Pico. */
  of(id) { return this.runs.get(id) ?? { state: 'off', lines: [] }; }

  /** Call once per picture, before the simulation goes on. speed: 1 is real time. */
  tick(sim) {
    const now = sim.solver?.time ?? 0;
    const here = new Set();
    for (const { part, device } of sim.active ?? []) {
      if (part.type !== 'pico' || part.broken) continue;
      here.add(part.id);
      const run = this.runs.get(part.id);
      if (run && run.device !== device) this.stop(part.id);
      if (!device.on) { if (this.runs.get(part.id)?.worker) this.stop(part.id, 'off'); continue; }
      const mine = this.runs.get(part.id);
      if (!mine || mine.state === 'off') this.start(part, device, now);
      else this.ask(mine, now, sim.speed);
    }
    for (const id of this.runs.keys()) if (!here.has(id)) { this.stop(id); this.changed(id); }
  }

  start(part, device, now) {
    const run = { id: part.id, device, began: now, last: now, code: part.values.code, state: 'starting', lines: [], waiting: true, started: false, asked: performance.now() };
    device.clear();
    run.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    run.worker.onmessage = ({ data }) => this.receive(run, data);
    run.worker.onerror = () => this.receive(run, { type: 'crashed', text: 'The virtual Pico could not start. Check your connection and press Run.' });
    run.worker.postMessage({ type: 'prepare', libraries: LIBRARIES, wasmUrl: new URL(wasmUrl, document.baseURI).href });
    run.worker.postMessage({ type: 'start', code: run.code, inputs: inputsOf(device) });
    this.runs.set(part.id, run);
    this.changed(part.id);
  }

  /** Run what is in the editor now, from the beginning. */
  restart(id) { const run = this.runs.get(id); if (run) { this.end(run); run.device.clear(); this.runs.delete(id); } }

  /** Stopping a worker always works, even in the middle of an endless loop. */
  end(run) { run.worker?.terminate(); run.worker = null; }
  stop(id, state) {
    const run = this.runs.get(id);
    if (!run) return;
    this.end(run);
    if (state) { run.state = state; this.changed(id); } else this.runs.delete(id);
  }
  /** The Stop button: the pins let go, and it stays like that. */
  halt(id) { const run = this.runs.get(id); if (run) { this.stop(id, 'stopped'); run.device.clear(); } }
  stopAll() { for (const id of [...this.runs.keys()]) this.stop(id); }

  ask(run, now, speed) {
    if (!run.worker) return;
    if (run.waiting) {
      if (run.started && run.state === 'running' && performance.now() - run.asked > STUCK_AFTER) { run.state = 'stuck'; this.changed(run.id); }
      return;
    }
    const ahead = Math.min(0.15 * speed, Math.max(AHEAD * speed, 2.5 * (now - run.last)));
    run.last = now;
    run.waiting = true;
    run.asked = performance.now();
    run.worker.postMessage({ type: 'advance', time: (now - run.began + ahead) * 1000, inputs: { ...inputsOf(run.device), time: (now - run.began) * 1000 } });
  }

  receive(run, message) {
    if (this.runs.get(run.id) !== run || !run.worker) return; // late mail from a stopped one
    const before = run.state;
    if (message.lines?.length) run.lines = [...run.lines, ...message.lines].slice(-MOST_LINES);
    if (message.type === 'started') { run.started = true; run.waiting = false; run.state = 'running'; }
    if (message.type === 'crashed') { this.end(run); run.state = 'error'; run.error = { text: message.text, line: null }; }
    if (message.type === 'advanced') {
      run.waiting = false;
      for (const change of message.changes) run.device.queue.push({ ...change, at: run.began + change.time / 1000 });
      run.state = message.state;
      if (message.state === 'error') { run.error = message.error; this.end(run); }
      else if (message.idle) this.end(run); // nothing will happen any more; the pins stay as they are
    }
    if (run.state !== before || message.lines?.length) this.changed(run.id);
  }
}

const inputsOf = (device) => ({ levels: [...device.levels], adc: { ...device.adc } });
