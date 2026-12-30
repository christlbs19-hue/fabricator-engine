// ownStress.js — the stress in your own parts while the machine moves.
//
// The slow sums are done once, in the background: the stress for 1 N in every direction at every
// place where a neighbour, the floor or your finger pushes (src/stress/loadedPart.js). With the
// forces of this moment it is then only adding up, for thousands of points, several times a second.
// The highest stress is watched much more often, at the few points where it can be.

import { seenFrom } from '../model/wrench.js';
import { MATERIALS } from '../parts/materials.js';

// Compared with CalculiX the highest stress can come out too low (see partResult.js).
const EXTRA = 1.18;
const SHOCK = 0.01;      // s: shorter knocks are smoothed out, the stiff model exaggerates them
const MOST_SPOTS = 14;   // for each part: places where something from outside pressed on it
const WATCHED = 48;      // points
const BLOCKS = [1500, 4000, 16000]; // for each part: at least, at most, and for all together

/** One number for six: von Mises. */
const mises = (xx, yy, zz, xy, yz, zx) => Math.sqrt(((xx - yy) ** 2 + (yy - zz) ** 2 + (zz - xx) ** 2) / 2 + 3 * (xy * xy + yz * yz + zx * zx));

export class OwnStress {
  /** post: sends to loadsWorker.js. Its answers go to take(). onSurface(piece, surface): there are triangles to colour. */
  constructor(post, onSurface = () => {}) {
    Object.assign(this, { post, onSurface, run: 0, record: null, known: new Map(), parts: [], turn: 0 });
  }

  /** A machine that was built (again). What is known about the same parts stays. */
  show(sim, forces) {
    this.sim = sim;
    const own = sim.assembled.pieces.filter((p) => p.mesh);
    if (sim.record !== this.record) {
      this.record = sim.record;
      this.run++;
      this.known = new Map(own.map((p) => [p.key, { asked: new Set(), loads: new Map(), surface: null, error: null }]));
      const count = Math.round(Math.min(BLOCKS[1], Math.max(BLOCKS[0], BLOCKS[2] / Math.max(1, own.length))));
      this.post({ run: this.run, count, parts: own.map((p) => ({ key: p.key, part: { vertices: p.part.vertices, triangles: p.part.triangles, volume: p.part.volume } })) });
    }
    this.parts = own.map((piece) => {
      const known = this.known.get(piece.key);
      const mine = { piece, part: piece.part, known, size: Math.max(...piece.box.max.map((v, i) => v - piece.box.min[i])), now: 0, most: 0, peak: 0, values: null, watched: [] };
      mine.limit = MATERIALS[sim.settings.materials?.[piece.part.id] ?? 'pla'].limit / 1e6;
      mine.links = forces.links.filter((l) => l.a === piece || l.b === piece).map((l) => {
        const id = [...l.at, l.area, l.points.length].map((v) => v.toFixed(2)).join();
        this.need(mine, id, { at: l.at, points: l.points, areas: l.areas });
        return { id, at: l.at, wrench: l.a === piece ? l.onA : l.onB };
      });
      if (known.surface) this.onSurface(piece, known.surface);
      return mine;
    });
    this.forces = forces;
  }

  need({ piece, known }, id, layer) {
    if (known.asked.has(id)) return;
    known.asked.add(id);
    this.post({ run: this.run, key: piece.key, id, layer });
  }

  /** An answer from the worker. */
  take({ run, key, id, surface, stress, near, error }) {
    if (run !== this.run) return;
    const known = this.known.get(key);
    const mine = this.parts.find((p) => p.piece.key === key);
    if (error) known.error = error;
    else if (surface) {
      known.surface = surface;
      known.near = new Uint8Array(surface.vertices.length / 3);
      if (mine) this.onSurface(mine.piece, surface);
    } else {
      known.loads.set(id, stress);
      // Right where something pushes, the stress has no real answer: read it a bit further away
      near.forEach((v, n) => { if (v) known.near[n] = 1; });
      known.first = null;
    }
  }

  /** Still busy? { done, all } in places. */
  get progress() {
    let [done, all] = [0, 0];
    for (const { known } of this.parts) if (!known.error) { all += known.asked.size + 1; done += known.loads.size + (known.surface ? 1 : 0); }
    return { done, all };
  }

  ready({ known, links }) { return Boolean(known.surface) && links.every((l) => known.loads.has(l.id)); }

  /** What pushes on a part now, with the answers that belong to it: [[stress for 1, how much], …]. */
  pushes(mine) {
    const { known, links, piece } = mine;
    const list = [];
    for (const { id, at, wrench } of links) {
      const w = seenFrom(at, wrench);
      known.loads.get(id)?.forEach((s, i) => { if (w[i]) list.push([s, w[i]]); });
    }
    for (const { at, f } of this.forces.spots.get(piece) ?? []) {
      const near = this.spotAt(mine, at);
      known.loads.get(near.id)?.forEach((s, i) => { if (f[i]) list.push([s, f[i]]); });
    }
    return list;
  }

  /** A place on the part where something from outside pushes: one we know, or a new one. */
  spotAt(mine, at) {
    let [best, far] = [null, Infinity];
    for (const s of mine.known.spots ??= []) { const d = Math.hypot(...s.at.map((v, i) => v - at[i])); if (d < far) [best, far] = [s, d]; }
    if (best && (far < Math.max(3, 0.06 * mine.size) || mine.known.spots.length >= MOST_SPOTS)) return best;
    const spot = { id: `spot ${at.map((v) => v.toFixed(1)).join()}`, at };
    mine.known.spots.push(spot);
    this.need(mine, spot.id, { at, points: [at], areas: [1] });
    return spot;
  }

  /** Often: only the points where it can be highest. dt in s. */
  sample(dt) {
    for (const mine of this.parts) {
      if (!this.ready(mine)) continue;
      const list = this.pushes(mine);
      let peak = 0;
      for (const n of this.watch(mine)) peak = Math.max(peak, stressAt(list, n));
      mine.peak = peak;
      mine.now += ((peak * EXTRA) / mine.limit - mine.now) * Math.min(1, dt / SHOCK);
      if (mine.now > mine.most) { mine.most = mine.now; mine.mostPeak = (mine.now * mine.limit) / EXTRA; }
    }
  }

  /** For every place and direction, the point that feels it most. And the worst ones of the pictures. */
  watch(mine) {
    const { known } = mine;
    if (!known.first) {
      const { near, loads } = known;
      known.first = [...new Set([...loads.values()].flat().map((s) => {
        let [best, at] = [-1, 0];
        for (let n = 0; n < near.length; n++) {
          if (near[n]) continue;
          const v = mises(s[6 * n], s[6 * n + 1], s[6 * n + 2], s[6 * n + 3], s[6 * n + 4], s[6 * n + 5]);
          if (v > best) [best, at] = [v, n];
        }
        return at;
      }))];
      mine.watched = [];
    }
    return mine.watched.length ? [...known.first, ...mine.watched] : known.first;
  }

  /** Less often: the whole picture of the next part. Returns { piece, values, peak } (shares of the limit) or null. */
  picture() {
    for (let i = 0; i < this.parts.length; i++) {
      const mine = this.parts[this.turn++ % this.parts.length];
      if (!this.ready(mine)) continue;
      const list = this.pushes(mine);
      const { near } = mine.known;
      const count = near.length;
      const values = mine.values ??= new Float32Array(count);
      const sum = this.sum?.length >= 6 * count ? this.sum : (this.sum = new Float32Array(6 * count));
      sum.fill(0, 0, 6 * count);
      for (const [s, times] of list) for (let k = 0; k < 6 * count; k++) sum[k] += s[k] * times;
      let [peak, at] = [0, -1];
      for (let n = 0, k = 0; n < count; n++, k += 6) {
        const v = mises(sum[k], sum[k + 1], sum[k + 2], sum[k + 3], sum[k + 4], sum[k + 5]);
        values[n] = v;
        if (v > peak && !near[n]) [peak, at] = [v, n];
      }
      if (at >= 0 && !this.watch(mine).includes(at)) mine.watched = [at, ...mine.watched].slice(0, WATCHED);
      for (let n = 0; n < count; n++) values[n] = Math.min(values[n], near[n] ? peak : Infinity) / mine.limit;
      mine.at = at;
      return { piece: mine.piece, values, peak: peak / mine.limit };
    }
    return null;
  }

  /** Forget the highest values. */
  again() { for (const p of this.parts) p.now = p.most = p.mostPeak = 0; }
}

function stressAt(list, n) {
  let [a, b, c, d, e, f] = [0, 0, 0, 0, 0, 0];
  const k = 6 * n;
  for (const [s, times] of list) {
    a += s[k] * times; b += s[k + 1] * times; c += s[k + 2] * times;
    d += s[k + 3] * times; e += s[k + 4] * times; f += s[k + 5] * times;
  }
  return mises(a, b, c, d, e, f);
}
