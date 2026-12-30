// runner.js — the browser's side of runs.js: each Pico gets a worker, with MicroPython in it.

import wasmUrl from '@micropython/micropython-webassembly-pyscript/micropython.wasm?url';
import { FILES } from './libraries.js';
import machine from './machine.py?raw';
import { PicoRuns } from './runs.js';

const LIBRARIES = { ...FILES, 'machine.py': machine };

function makeWorker(receive) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => receive(data);
  worker.onerror = () => receive({ type: 'crashed', text: 'The virtual Pico could not start. Check your connection and press Run.' });
  worker.postMessage({ type: 'prepare', libraries: LIBRARIES, wasmUrl: new URL(wasmUrl, document.baseURI).href });
  return worker;
}

export class PicoRunner extends PicoRuns {
  constructor(changed) { super(changed, makeWorker); }
}
