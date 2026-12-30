// loadsWorker.js — runs loadsWork.js in the background, so the page stays smooth.

import { loadsWork } from './loadsWork.js';

const take = loadsWork((message, buffers = []) => self.postMessage(message, buffers));
self.onmessage = ({ data }) => take(data);
