// picoService.js — answers messages for ONE program run. worker.js uses it in the
// browser, tests/picoThread.js in the tests.
//
// WHY one Pico per worker: MicroPython keeps its bookkeeping in global variables, so
// two copies in the same place would damage each other.

import { Pico } from './pico.js';

const FLUSH_EVERY = 200; // ms. A loop that prints without a break must not flood the page
const MAX_LINES = 200;

export function picoService(post) {
  let loading; // a promise, because loading takes a moment
  let pico;
  let printed = [];
  let lastFlush = performance.now();

  const takePrinted = () => {
    const lines = printed;
    printed = [];
    lastFlush = performance.now();
    return lines;
  };
  const print = (line) => {
    printed.push(line);
    if (printed.length > MAX_LINES) printed.shift();
    if (performance.now() - lastFlush > FLUSH_EVERY) post({ type: 'printed', lines: takePrinted() });
  };

  return async (message) => {
    if (message.type === 'prepare') {
      const { libraries, wasmUrl } = message;
      loading = Pico.create({ libraries, wasmUrl, print });
      await loading;
    } else if (message.type === 'start') {
      pico = await loading;
      pico.plugInBoards(message.registers);
      post({ type: 'started' }); // first: a program that never waits keeps us busy from here on
      pico.start(message.code);
    } else if (message.type === 'advance') {
      for (const [pin, value] of Object.entries(message.pins)) pico.pins[pin] = value;
      const changes = await pico.advanceTo(message.time);
      post({
        type: 'advanced',
        changes,
        state: pico.state,
        error: pico.error,
        registers: pico.chips.map((chip) => chip.registers),
        lines: takePrinted(),
      });
    }
  };
}
