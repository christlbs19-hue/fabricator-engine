// measure.js — tries a magnet drive out on the side: the same machine once more, without a picture,
// so it can be compared with another version, or with a hundred other rhythms.
//
// Everything here is a generator: it does a little, yields how far it is (0 to 1), and goes on when
// asked. WHY: the page stays alive meanwhile, and stopping is easy.

import { otherKinds } from '../library/magnetics.js';
import { partOf } from '../library/catalogue.js';
import { MachineSim } from './machineSim.js';
import { crawlerOf, searchCrawl } from './crawl.js';
import { Rhythm } from './rhythm.js';

const SETTLE = [0.05, 0.6];  // s: at least and at most, until it repeats itself
const LOOK = 3;              // rounds that count
const BIT = 0.002;           // s between two yields
const POINTS = 60;           // of the curve of one round
const SEARCH = [5, 8, 12, 20, 30, 45, 70, 100, 150, 220, 320, 450]; // times per second
const SHARES = [0.3, 0.45, 0.6, 0.8];
const SAME = 0.97;           // so close to the best is as good as the best

/** What "best" can mean. score: more is better. */
export const GOALS = {
  far: { name: 'Longest way', about: 'How far it goes to and fro. Of all that go equally far, the fastest.', score: (m) => m.far },
  shake: { name: 'Strongest shaking', about: 'How hard the piece in the middle shakes everything else.', score: (m) => m.shake },
  spin: { name: 'Fastest turning', about: 'How fast it turns the shaft.', score: (m) => Math.abs(m.spin) },
  crawl: { name: 'Fastest crawling', about: 'How far it gets over the ground in a second. For a machine that stands free.', score: (m) => Math.abs(m.crawl ?? 0) },
  thrifty: { name: 'Least power', about: 'The longest way in a second for each watt.', score: (m) => (m.far * m.speed) / Math.max(1e-6, m.watts) },
};

/** The same machine with the other kind of piece in the middle: iron instead of a magnet, or back. Null: there is none. */
export function swapped(sim) {
  const slider = sim.magnets?.sliders.find((s) => s.thing && ['magnet', 'iron'].includes(s.thing.kind));
  const part = slider?.thing.piece.part;
  if (part?.magnet) {
    const { magnet } = part;
    return { ...sim.record, parts: sim.record.parts.map((p) => (p.id === part.id ? { ...p, magnet: { ...magnet, kind: magnet.kind === 'iron' ? 'magnet' : 'iron' } } : p)) };
  }
  const swap = part && otherKinds(partOf(part.real)).swap;
  if (!swap) return null;
  const parts = sim.record.parts.map((p) => (p.id === part.id ? { ...p, real: swap.id, name: partOf(swap.id).name } : p));
  return { ...sim.record, parts };
}

/** Settings for a private copy: no circuit and nothing else that belongs to the page. */
const copyOf = (settings, rhythm) => ({ ...structuredClone({ ...settings, circuit: null, links: {} }), rhythm: structuredClone(rhythm) });

/** Joints that only turn because something turns them. */
const turners = (sim) => sim.joints.filter((j) => j.joint.kind === 'turns' && !j.motor);

/**
 * Runs a machine that is there until it repeats itself, then looks at a few rounds. Returns
 *   far m, fast m/s, most and mean N on the piece in the middle, shake N, spin turns/s,
 * crawls: s that count for something that crawls. Its steps are never quite alike, so it needs more of them.
 *   crawl m/s over the ground if it stands free, or null,
 *   coils: [{ amps, watts, share of what it can take for long }], watts, hot: the largest share,
 *   curve: m, its place over one round
 */
export function* trying(sim, { crawls = 0.6 } = {}) {
  sim.reset();
  const { magnets } = sim;
  const { speed, how } = magnets.rhythm.settings;
  const slider = magnets.sliders.find((s) => s.thing);
  const round = how === 'hand' ? 0.1 : 1 / speed;
  const place = () => (slider ? sim.data.qpos[slider.at] : 0);
  const spins = turners(sim);
  const crawler = how === 'hand' ? null : crawlerOf(sim);
  const settle = SETTLE[1] + (magnets.circle && how === 'circle' ? Math.min(3, speed / magnets.rhythm.start.gains) : 0); // it has to get going first
  const whole = settle + LOOK * round;
  const go = function* (seconds, look) {
    const end = sim.time + seconds;
    while (sim.time < end - 1e-7) {
      sim.advance(Math.min(BIT, end - sim.time), look);
      if (sim.lost) return;
      yield Math.min(0.99, sim.time / whole);
    }
  };
  // Until two rounds after each other are alike
  let before = null;
  while (sim.time < settle || sim.time < 2 * round) {
    let [low, high] = [Infinity, -Infinity];
    yield* go(Math.max(round, 0.01), () => { const x = place(); low = Math.min(low, x); high = Math.max(high, x); });
    if (sim.lost) return null;
    const alike = before && Math.abs(high - low - before[1] + before[0]) < 0.02 * (high - low) + 1e-6 && Math.abs(high - before[1]) < 0.02 * (high - low) + 1e-6;
    before = [low, high];
    if (alike && sim.time > SETTLE[0] && !spins.length) break;
  }
  const rounds = Math.max(LOOK, Math.ceil((crawler && how === 'crawl' ? crawls : 0.02) / round)) * (spins.length ? 3 : 1);
  const long = rounds * round;
  const begin = sim.time;
  crawler?.reset();
  const angles = spins.map((j) => sim.data.qpos[j.at]);
  const heat = magnets.coils.map(() => 0);
  const [curve, times] = [Array(POINTS).fill(0), Array(POINTS).fill(0)];
  let [far, fast, most, mean, low, high, n] = [0, 0, 0, 0, Infinity, -Infinity, 1];
  yield* go(long, (dt) => {
    const t = sim.time - begin;
    if (n < rounds && t > n * round + 1e-9) { far += high - low; [low, high] = [Infinity, -Infinity]; n += 1; }
    const x = place();
    low = Math.min(low, x);
    high = Math.max(high, x);
    const k = Math.min(POINTS - 1, Math.floor(((t / round) % 1) * POINTS));
    curve[k] += x;
    times[k] += 1;
    magnets.coils.forEach((c, i) => { heat[i] += c.coil.heat * dt; });
    if (!slider) return;
    fast = Math.max(fast, Math.abs(sim.data.qvel[slider.dof]));
    const force = Math.abs(slider.thing.force.reduce((s, f, i) => s + f * slider.axis[i], 0));
    most = Math.max(most, force);
    mean += (force * dt) / long;
  });
  if (sim.lost) return null;
  far = (far + (high > low ? high - low : 0)) / n;
  const coils = magnets.coils.map(({ coil }, i) => {
    const watts = heat[i] / long;
    return { amps: Math.sqrt(watts / coil.ohms), watts, share: watts / (coil.spec.mostAmps ** 2 * coil.ohms) };
  });
  const mass = slider ? sim.model.body_mass[slider.thing.body] : 0;
  const spin = spins.reduce((best, j, i) => { const s = (sim.data.qpos[j.at] - angles[i]) / 2 / Math.PI / long; return Math.abs(s) > Math.abs(best) ? s : best; }, 0);
  const way = slider ? Math.sign(slider.axis.find((v) => Math.abs(v) > 0.5) ?? 1) : 1;
  let last = 0;
  return {
    speed: how === 'hand' ? 0 : speed, far, fast, most, mean, spin, crawl: crawler ? crawler.look() / long : null, coils,
    // As much as if it went smoothly to and fro; the knocks at its ends come on top
    shake: mass * (2 * Math.PI * (how === 'hand' ? 0 : speed)) ** 2 * (far / 2),
    watts: coils.reduce((s, c) => s + c.watts, 0), hot: Math.max(...coils.map((c) => c.share)),
    curve: curve.map((sum, i) => { if (times[i]) last = sum / times[i]; return last * way; }),
  };
}

/** One version: { kind, coils, rhythm, result }. twin: this record has the other middle piece, see swapped(). */
export function* measuring(mujoco, record, settings, rhythm, twin = false) {
  const sim = new MachineSim(mujoco, record, copyOf(settings, { ...settings.rhythm, ...rhythm }));
  try {
    const slider = sim.magnets.sliders.find((s) => s.thing);
    const kind = slider?.thing.kind ?? null;
    const used = sim.settings.rhythm;
    if (twin) used.how = Rhythm.fresh(sim.magnets).how; // iron takes turns, a magnet is pulled and pushed
    const specs = sim.magnets.coils.map((c) => c.coil.spec);
    const result = yield* trying(sim);
    return result && { kind, coils: `${specs.length} × ${specs[0].turns} turns${specs[0].core ? ', iron core' : ''}`, rhythm: { how: used.how, speed: used.speed, share: used.share, volts: used.volts, ...(used.how === 'crawl' && { soft: used.soft, back: Boolean(used.back) }) }, result };
  } finally { sim.delete(); }
}

/** Tries many rhythms and returns { rhythm, result, tried }. goal: a key of GOALS. */
export function* searching(mujoco, record, settings, goal) {
  const start = settings.rhythm;
  const sim = new MachineSim(mujoco, record, copyOf(settings, start));
  const { score } = GOALS[goal];
  if (goal === 'crawl') { try { return yield* searchCrawl(sim, trying); } finally { sim.delete(); } }
  const tried = [];
  const worth = (t) => (t.result.hot > 1.02 ? 0.001 : 1) * score(t.result); // too hot only if nothing else works
  const best = () => {
    const top = Math.max(...tried.map(worth));
    const good = tried.filter((t) => worth(t) >= SAME * top);
    if (goal !== 'far') return good.reduce((a, b) => (worth(b) > worth(a) ? b : a));
    const fastest = Math.max(...good.map((t) => t.rhythm.speed));
    return good.filter((t) => t.rhythm.speed === fastest).reduce((a, b) => (b.rhythm.share < a.rhythm.share ? b : a)); // and it stays cooler
  };
  const { rhythm } = sim.settings;
  if (rhythm.how === 'hand') rhythm.how = Rhythm.fresh(sim.magnets).how;
  const own = sim.magnets.sliders.find((s) => s.swings)?.swings ?? 0;
  const speeds = [...SEARCH, ...(own > 1 ? [tidy(own)] : [])];
  const all = speeds.length + 4 + SHARES.length;
  try {
    const one = function* (speed, share) {
      Object.assign(rhythm, { speed, share });
      const each = trying(sim);
      let step = each.next();
      while (!step.done) { yield (tried.length + step.value) / all; step = each.next(); }
      if (step.value) tried.push({ rhythm: { how: rhythm.how, speed, share, volts: rhythm.volts }, result: step.value });
    };
    for (const speed of speeds) yield* one(speed, start.share);
    if (!tried.length) return null;
    // Between its neighbours there may be a better one
    for (let k = 0; k < 2; k++) {
      const { speed } = best().rhythm;
      const sorted = tried.map((t) => t.rhythm.speed).sort((a, b) => a - b);
      const i = sorted.indexOf(speed);
      for (const next of [sorted[i - 1], sorted[i + 1]]) if (next) yield* one(tidy(Math.sqrt(next * speed)), start.share);
    }
    const { speed } = best().rhythm;
    for (const share of SHARES) if (share !== start.share) yield* one(speed, share);
    return { ...best(), tried };
  } finally { sim.delete(); }
}

const tidy = (v) => Number(v.toPrecision(2));
