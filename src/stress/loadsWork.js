// loadsWork.js — works out the stress in the own parts of a machine, in the background (loadsWorker.js).
//
// In:  { run, parts: [{ key, part }], count }  a new machine. Everything before is forgotten.
//      { run, key, id, layer }                 a place where something pushes on a part (see loadedPart.js)
// Out: { run, key, surface }                   the triangles that get the colours
//      { run, key, id, stress, near }          the answer: for 1 N (and 1 N·mm) each way
//      { run, key, error }

import { LoadedPart } from './loadedPart.js';

/** send(message, list of buffers to hand over). Returns the function that takes the questions. */
export function loadsWork(send) {
  let run = null;
  let parts = new Map();
  const waiting = [];
  let busy = false;

  async function work() {
    busy = true;
    while (waiting.length) {
      const job = waiting.shift();
      const mine = parts.get(job.key);
      if (job.run !== run || !mine) continue;
      const old = async () => { await new Promise((resolve) => setTimeout(resolve)); return job.run !== run; };
      try {
        if (!job.layer) {
          mine.loaded = new LoadedPart(mine.part, mine.count);
          if (!await mine.loaded.prepare(old)) continue;
          send({ run, key: job.key, surface: mine.loaded.surface });
        } else if (mine.loaded) {
          const stress = await mine.loaded.loads(job.layer, old);
          if (!stress) continue;
          const near = mine.loaded.near(job.layer);
          send({ run, key: job.key, id: job.id, stress, near }, [near.buffer, ...stress.map((s) => s.buffer)]);
        }
      } catch (error) {
        console.error(error);
        send({ run: job.run, key: job.key, error: String(error.message ?? error) });
      }
    }
    busy = false;
  }

  return (data) => {
    if (data.parts) {
      run = data.run;
      parts = new Map(data.parts.map(({ key, part }) => [key, { part, count: data.count }]));
      waiting.length = 0;
      for (const key of parts.keys()) waiting.push({ run, key });
    } else waiting.push(data);
    if (!busy) work();
  };
}
