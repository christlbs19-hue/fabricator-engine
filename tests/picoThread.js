// picoThread.js — runs a Pico in its own thread for the tests, like the page's worker.
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

if (!isMainThread) {
  const { picoService } = await import('../src/electronics/picoService.js');
  const handle = picoService((message) => parentPort.postMessage(message));
  parentPort.on('message', handle);
}

export class PicoThread {
  static async start({ libraries, code, registers }) {
    const thread = new PicoThread();
    thread.worker = new Worker(new URL(import.meta.url));
    thread.printed = [];
    thread.worker.postMessage({ type: 'prepare', libraries });
    await thread.ask({ type: 'start', code, registers });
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

  async advanceTo(time, inputs = {}) {
    const { changes, state, error, registers } = await this.ask({ type: 'advance', time, inputs });
    Object.assign(this, { state, error, registers });
    return changes;
  }

  close() { return this.worker.terminate(); }
}
