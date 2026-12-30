// picoCircuitThread.js — runs a circuit's Pico in its own thread for the tests, like the page's worker.
import { readFileSync, readdirSync } from 'node:fs';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { attachedTo } from '../src/circuit/pico/bus.js';
import { Simulation } from '../src/circuit/simulation.js';

if (!isMainThread) {
  const { service } = await import('../src/circuit/pico/service.js');
  parentPort.on('message', service((message) => parentPort.postMessage(message)));
}

const file = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const names = readdirSync(new URL('../src/electronics/python/', import.meta.url)).filter((n) => n.endsWith('.py') && n !== 'robot.py');
export const LIBRARIES = { ...Object.fromEntries(names.map((n) => [n, file(`electronics/python/${n}`)])), 'machine.py': file('circuit/pico/machine.py') };
export const NO_INPUTS = { levels: new Array(29).fill(0), adc: {} };

export class PicoThread {
  constructor() { this.worker = new Worker(new URL(import.meta.url)); this.printed = []; this.state = 'ready'; }

  static async start(code, inputs = NO_INPUTS) {
    const thread = new PicoThread();
    thread.worker.postMessage({ type: 'prepare', libraries: LIBRARIES });
    await thread.ask({ type: 'start', code, inputs });
    return thread;
  }

  ask(message) {
    return new Promise((resolve, reject) => {
      const listen = (reply) => {
        this.printed.push(...(reply.lines ?? []));
        if (reply.type === 'printed') return;
        this.worker.off('message', listen);
        this.worker.off('error', reject);
        resolve(reply);
      };
      this.worker.on('message', listen);
      this.worker.once('error', reject);
      this.worker.postMessage(message);
    });
  }

  /** Run up to "time" (ms). Returns what the pins did. */
  async advance(time, inputs = NO_INPUTS) {
    const { changes, state, error, idle } = await this.ask({ type: 'advance', time, inputs });
    Object.assign(this, { state, error, idle });
    return changes;
  }

  close() { return this.worker.terminate(); }
}

/** For PicoRuns, in place of the browser's workers. */
export function makeWorker(receive) {
  const worker = new Worker(new URL(import.meta.url));
  worker.on('message', receive);
  worker.on('error', (error) => receive({ type: 'crashed', text: error.message }));
  worker.postMessage({ type: 'prepare', libraries: LIBRARIES });
  return worker;
}

/** Runs only a program, for "ms". inputs(time) → what is on the pins. */
export async function runPico(code, ms, { inputs = () => NO_INPUTS, step = 20 } = {}) {
  const pico = await PicoThread.start(code, inputs(0));
  const changes = [];
  try {
    for (let t = step; t <= ms && pico.state !== 'error'; t += step) changes.push(...await pico.advance(t, inputs(t)));
  } finally { await pico.close(); }
  return { changes, printed: pico.printed, state: pico.state, error: pico.error };
}

/** Runs a circuit with one Pico in it, both together like runner.js does. each(time, sim) after every 20 ms. */
export async function runTogether(circuit, seconds, each) {
  const sim = new Simulation();
  sim.build(circuit);
  sim.solver.runTo(0.01);
  const { part, device } = sim.active.find((a) => a.part.type === 'pico');
  const inputs = () => ({ levels: [...device.levels], adc: { ...device.adc }, bus: attachedTo(sim, part) });
  const pico = await PicoThread.start(circuit.parts.find((p) => p.type === 'pico').values.code, inputs());
  const began = sim.solver.time;
  try {
    while (sim.solver.time < seconds) {
      const changes = await pico.advance((sim.solver.time - began + 0.04) * 1000, { ...inputs(), time: (sim.solver.time - began) * 1000 });
      for (const c of changes) (c.device ? sim.devices.get(c.device) : device).queue.push({ ...c, at: began + c.time / 1000 });
      sim.advance(0.02, { millis: Infinity });
      each?.(sim.solver.time, sim, pico);
    }
  } finally { await pico.close(); }
  return { sim, device, pico };
}
