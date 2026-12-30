// partWorker.js — runs the strength test of an own part in the background, so the page stays
// smooth. First a rough answer, then a fine one. A newer question stops an older one.

import { analysePart, PART_DETAIL, StrengthError } from './analysePart.js';

let newest = null; // { id, part, held, pushed }, or { id } to stop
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
      for (const fine of job.part ? [false, true] : []) {
        const answer = await analysePart(job.part, job.held, job.pushed, fine ? PART_DETAIL.fine : PART_DETAIL.rough, outdated);
        if (!answer) break;
        self.postMessage({ id: job.id, fine, ...answer });
      }
    } catch (error) {
      if (!(error instanceof StrengthError)) console.error(error);
      self.postMessage({ id: job.id, error: error instanceof StrengthError ? error.message : `The calculation stopped: ${error.message ?? error}` });
    }
    done = job;
  }
  busy = false;
};
