// runs.js — lets the programs of all Picos in a circuit run in step with the simulation.
// A Pico starts its program when it gets power, like a real one with a main.py.
//
// Two ways: tick() doesn't wait, so the picture never stops; the program runs a little ahead.
// goOn() waits for the answers, a few ms at a time: then a program feels at once what it did.

import { attachedTo } from './bus.js';

const AHEAD = 0.04;       // s that a program runs ahead, at real speed
const STUCK_AFTER = 1500; // ms without an answer
const MOST_LINES = 200;

export class PicoRuns {
  /**
   * changed(id): there are new messages or another state for this Pico.
   * makeWorker(): a new worker that has been told to prepare; see runner.js.
   */
  constructor(changed, makeWorker) {
    Object.assign(this, { changed, makeWorker });
    this.runs = new Map(); // part id → run
  }

  /** { state, error, lines } of a Pico. */
  of(id) { return this.runs.get(id) ?? { state: 'off', lines: [] }; }

  /**
   * Let all programs go on to the time "until" (s) and wait for them. A program that is stuck in a
   * loop isn't waited for: the world goes on without it.
   */
  async goOn(sim, until) {
    this.tick(sim, until);
    const busy = [...this.runs.values()].filter((r) => r.waiting && r.worker && r.started && r.state !== 'stuck');
    if (busy.length) await Promise.all(busy.map((run) => new Promise((answered) => {
      const patience = setTimeout(() => { run.state = 'stuck'; this.changed(run.id); answered(); }, STUCK_AFTER);
      run.answered = () => { clearTimeout(patience); answered(); };
    })));
  }

  /** Call once per picture, before the simulation goes on. speed: 1 is real time. */
  tick(sim, until = null) {
    const now = sim.solver?.time ?? 0;
    const here = new Set();
    for (const { part, device } of sim.active ?? []) {
      if (part.type !== 'pico' || part.broken) continue;
      here.add(part.id);
      const run = this.runs.get(part.id);
      if (run && run.device !== device) this.stop(part.id);
      if (!device.on) { if (this.runs.get(part.id)?.worker) this.stop(part.id, 'off'); continue; }
      const mine = this.runs.get(part.id);
      if (!mine || mine.state === 'off') this.start(sim, part, device, now, until !== null);
      else this.ask(sim, mine, now, until);
    }
    for (const id of this.runs.keys()) if (!here.has(id)) { this.stop(id); this.changed(id); }
  }

  start(sim, part, device, now, exact) {
    const run = { id: part.id, sim, exact, part, device, began: now, last: now, code: part.values.code, state: 'starting', lines: [], waiting: true, started: false, asked: performance.now() };
    device.clear();
    run.worker = this.makeWorker((message) => this.receive(run, message));
    run.worker.postMessage({ type: 'start', code: run.code, inputs: inputsOf(sim, part, device) });
    this.runs.set(part.id, run);
    this.changed(part.id);
  }

  /** Run what is in the editor now, from the beginning. */
  restart(id) { const run = this.runs.get(id); if (run) { this.end(run); run.device.clear(); this.runs.delete(id); } }

  /** Stopping a worker always works, even in the middle of an endless loop. */
  end(run) { run.worker?.terminate(); run.worker = null; run.answered?.(); }
  stop(id, state) {
    const run = this.runs.get(id);
    if (!run) return;
    this.end(run);
    if (state) { run.state = state; this.changed(id); } else this.runs.delete(id);
  }
  /** The Stop button: the pins let go, and it stays like that. */
  halt(id) { const run = this.runs.get(id); if (run) { this.stop(id, 'stopped'); run.device.clear(); } }
  stopAll() { for (const id of [...this.runs.keys()]) this.stop(id); }

  ask(sim, run, now, until) {
    const { speed } = sim;
    run.sim = sim;
    if (!run.worker) return;
    if (run.waiting) {
      if (run.started && run.state === 'running' && performance.now() - run.asked > STUCK_AFTER) { run.state = 'stuck'; this.changed(run.id); }
      return;
    }
    const ahead = Math.min(0.15 * speed, Math.max(AHEAD * speed, 2.5 * (now - run.last)));
    run.last = now;
    run.waiting = true;
    run.asked = performance.now();
    run.worker.postMessage({ type: 'advance', time: (until === null ? now - run.began + ahead : until - run.began) * 1000, inputs: { ...inputsOf(sim, run.part, run.device), time: (now - run.began) * 1000 } });
  }

  receive(run, message) {
    if (this.runs.get(run.id) !== run || !run.worker) return; // late mail from a stopped one
    const before = run.state;
    if (message.lines?.length) run.lines = [...run.lines, ...message.lines].slice(-MOST_LINES);
    // When we wait for programs, switching on takes no time: it begins when it is ready.
    if (message.type === 'started' && run.exact) run.began = run.last = run.sim.solver.time;
    if (message.type === 'started') { run.started = true; run.waiting = false; run.state = 'running'; }
    if (message.type === 'crashed') { this.end(run); run.state = 'error'; run.error = { text: message.text, line: null }; }
    if (message.type === 'advanced') {
      run.waiting = false;
      for (const change of message.changes) {
        const to = change.device ? run.sim?.devices.get(change.device) : run.device; // another chip, or a pin of the Pico
        to?.queue?.push({ ...change, at: run.began + change.time / 1000 });
      }
      run.state = message.state;
      if (message.state === 'error') { run.error = message.error; this.end(run); }
      else if (message.idle) this.end(run); // nothing will happen any more; the pins stay as they are
    }
    if (message.type === 'advanced' || message.type === 'crashed') run.answered?.();
    if (run.state !== before || message.lines?.length) this.changed(run.id);
  }
}

const inputsOf = (sim, part, device) => ({ levels: [...device.levels], adc: { ...device.adc }, bus: attachedTo(sim, part) });
