// worker.js — runs a Pico outside the page, so a program that hangs can't freeze it.
import { service } from './service.js';

const handle = service((message) => self.postMessage(message));
self.onmessage = (event) => handle(event.data).catch((error) => self.postMessage({ type: 'crashed', text: String(error.message ?? error) }));
