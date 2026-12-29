// stressWorker.js — runs the stress calculation in the background, so the page never freezes.
// First a rough answer, then a fine one. A newer shape cancels the fine one of an older shape.

import { analysePlate } from './analysePlate.js';
import { DETAIL } from './plateMesh.js';

let newest = null; // { id, size }
let busy = false;

self.onmessage = async ({ data }) => {
  newest = data;
  if (busy) return; // the loop below picks it up
  busy = true;
  let done = null;
  while (done !== newest) {
    const job = newest;
    // Waiting for a moment lets new messages in.
    const outdated = async () => {
      await new Promise((resolve) => setTimeout(resolve));
      return newest !== job;
    };
    try {
      self.postMessage({ id: job.id, fine: false, ...await analysePlate(job.size, DETAIL.rough) });
      const answer = await outdated() ? null : await analysePlate(job.size, DETAIL.fine, outdated);
      if (answer) self.postMessage({ id: job.id, fine: true, ...answer });
    } catch (error) {
      self.postMessage({ id: job.id, error: String(error.message ?? error) });
    }
    done = job;
  }
  busy = false;
};
