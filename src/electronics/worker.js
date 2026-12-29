// worker.js — runs the Pico outside the page, so a stuck program can't freeze it.
import { picoService } from './picoService.js';

const handle = picoService((message) => self.postMessage(message));
self.onmessage = (event) => handle(event.data).catch((error) => {
  self.postMessage({ type: 'crashed', text: String(error.message ?? error) });
});
