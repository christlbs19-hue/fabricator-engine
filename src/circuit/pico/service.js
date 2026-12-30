// service.js — answers messages for one run of one program. worker.js uses it in the browser,
// tests/picoCircuitThread.js in the tests. One Pico for each worker: see electronics/picoService.js.

import { VirtualPico } from './virtualPico.js';

const FLUSH_EVERY = 200; // ms. A loop that prints without a break must not flood the page
const MAX_LINES = 200;

export function service(post) {
  let loading;
  let pico;
  let printed = [];
  let lastFlush = performance.now();
  const take = () => { const lines = printed; printed = []; lastFlush = performance.now(); return lines; };
  const print = (line) => {
    printed.push(line);
    if (printed.length > MAX_LINES) printed.shift();
    if (performance.now() - lastFlush > FLUSH_EVERY) post({ type: 'printed', lines: take() });
  };
  return async (message) => {
    if (message.type === 'prepare') {
      loading = VirtualPico.create({ ...message, print });
      await loading;
    } else if (message.type === 'start') {
      pico = await loading;
      pico.setInputs(message.inputs);
      post({ type: 'started' }); // first: a program that never waits keeps us busy from here on
      pico.start(message.code);
    } else if (message.type === 'advance') {
      pico.setInputs(message.inputs);
      const changes = await pico.advanceTo(message.time);
      post({ type: 'advanced', changes, state: pico.state, idle: pico.idle, error: pico.error, lines: take() });
    }
  };
}
