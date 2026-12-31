// crawl.js — a machine that stands free, with a magnet that is pushed unevenly to and fro: how far it
// gets over the ground, and which pushes bring it furthest.
//
// WHY search: whether the ground lets go depends on the weight, the grip and the strength of the coils.
// The same pushes can even bring a heavier machine the other way.

import { CRAWL } from './rhythm.js';

const SPEEDS = [15, 20, 30, 40, 50, 60, 80, 110]; // times per second
const HARD = [0.1, 0.15, 0.2, 0.3, 0.4];          // part of a round
const SOFT = [0.2, 0.3, 0.4, 0.5, 0.6];           // of the full strength
const FINAL = 3;                                  // so many of the best are tried again, for longer
const FLAT = 0.5; // how level the way of the magnet must be

/** Where it stands on the ground, counted along the way of its magnet. Null: it can't crawl. m */
export function crawlerOf(sim) {
  const slider = sim.magnets?.sliders.find((s) => s.thing?.kind === 'magnet');
  if (!slider || sim.assembled.stand !== 'free' || Math.hypot(slider.axis[0], slider.axis[1]) < FLAT) return null;
  const { a, b, glides } = slider.joint;
  const body = sim.bodies.get(a === glides ? b : a);
  const size = Math.hypot(slider.axis[0], slider.axis[1]);
  const way = [slider.axis[0] / size, slider.axis[1] / size];
  // Where its front is now, if it has turned: the way of the magnet, as it lies in the body
  const front = () => {
    const m = sim.data.xmat;
    const [x, y] = [0, 1].map((i) => m[9 * body + 3 * i] * way[0] + m[9 * body + 3 * i + 1] * way[1]);
    const long = Math.hypot(x, y) || 1;
    return [x / long, y / long];
  };
  const spot = () => [sim.data.xpos[3 * body], sim.data.xpos[3 * body + 1]];
  let [last, far] = [spot(), 0];
  return {
    /** m since the last reset, forward or back as seen from the machine. */
    look() {
      const [now, ahead] = [spot(), front()];
      far += (now[0] - last[0]) * ahead[0] + (now[1] - last[1]) * ahead[1];
      last = now;
      return far;
    },
    reset() { [last, far] = [spot(), 0]; },
    /** Which coil lies at the end that it goes to. */
    towards(sign) { return sim.magnets.coils.reduce((best, c) => (sign * (c.turn - best.turn) > 0 ? c : best)); },
  };
}

/** Tries pushes on a machine and returns { rhythm, result, tried }. trying: see measure.js. */
export function* searchCrawl(sim, trying) {
  const { rhythm } = sim.settings;
  const tried = [];
  const worth = (t) => Math.abs(t.result.crawl) * (t.result.hot > 1.02 ? 0.001 : 1);
  const best = () => tried.reduce((a, b) => (worth(b) > worth(a) ? b : a));
  const all = SPEEDS.length + 2 * (HARD.length + SOFT.length) - 3 + 3 * FINAL;
  const had = new Set();
  let done = 0;
  const run = function* (crawls, counts) {
    const each = trying(sim, { crawls });
    let step = each.next();
    while (!step.done) { yield Math.min(0.99, (done + counts * step.value) / all); step = each.next(); }
    done += counts;
    return step.value;
  };
  const one = function* (more) {
    const next = { how: 'crawl', back: false, ...more };
    const key = [next.speed, next.share, next.soft].join();
    if (had.has(key)) return;
    had.add(key);
    Object.assign(rhythm, next);
    const result = yield* run(0.2, 1);
    if (result) tried.push({ rhythm: { ...next, volts: rhythm.volts }, result });
  };
  for (const speed of SPEEDS) yield* one({ ...CRAWL, speed });
  if (!tried.length) return null;
  const from = (more) => { const { speed, share, soft } = best().rhythm; return { speed, share, soft, ...more }; };
  for (let k = 0; k < 2; k++) {
    for (const soft of SOFT) yield* one(from({ soft }));
    for (const share of HARD) yield* one(from({ share }));
  }
  const finals = [...tried].sort((a, b) => worth(b) - worth(a)).slice(0, FINAL);
  for (const t of finals) {
    Object.assign(rhythm, t.rhythm);
    t.result = (yield* run(0.6, 3)) ?? t.result;
  }
  return { ...finals.reduce((a, b) => (worth(b) > worth(a) ? b : a)), tried };
}
