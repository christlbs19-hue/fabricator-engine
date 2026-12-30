// router.js — draws the copper tracks of a board, on two sides.
//
// It searches the shortest way over a fine grid (A*, the same idea as a route planner). Other
// nets are walls. If a net finds no way, it may push others aside: those are then drawn again,
// and the crowded spots become more expensive, so that they look for another way.

import { RULES, dice, holesOf } from './board.js';

const FINE = 0.3175;      // mm. Tracks run on every second point; the ones in between are only checked.
const EXTRA = 0.02;       // mm of margin, because a line between two points passes a bit closer
const VIA_COST = 14;
const WAYS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

export function route(board, list, { tries = 260, seed = 7, progress } = {}) {
  const { nets, widths } = list;
  const [cols, rows] = [Math.floor(board.width / FINE) + 1, Math.floor(board.height / FINE) + 1];
  const layerSize = cols * rows;
  const pads = board.places.flatMap((p) => holesOf(p));
  const random = dice(seed);
  const history = new Float32Array(layerSize * 2); // how often a spot was fought over
  const done = new Map(); // net → { tracks, vias }
  const cell = (c, r, layer) => layer * layerSize + r * cols + c;

  /** Marks every grid point that is closer to a line than "reach". */
  function mark(map, layer, [x1, y1, x2, y2], reach, value) {
    const [c1, c2] = [Math.max(0, Math.ceil((Math.min(x1, x2) - reach) / FINE)), Math.min(cols - 1, Math.floor((Math.max(x1, x2) + reach) / FINE))];
    const [r1, r2] = [Math.max(0, Math.ceil((Math.min(y1, y2) - reach) / FINE)), Math.min(rows - 1, Math.floor((Math.max(y1, y2) + reach) / FINE))];
    const [dx, dy] = [x2 - x1, y2 - y1];
    const long = dx * dx + dy * dy;
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
      const [x, y] = [c * FINE, r * FINE];
      const t = long ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / long)) : 0;
      if (Math.hypot(x1 + t * dx - x, y1 + t * dy - y) < reach) map[cell(c, r, layer)] = value;
    }
  }

  const WALL = 255;
  /** 0 is free, WALL never, other numbers: "there is a track of net number …" (index in owners). */
  function mapFor(net, half) {
    const map = new Uint8Array(layerSize * 2);
    const owners = [null];
    for (const [other, { tracks, vias }] of done) {
      if (other === net) continue;
      owners.push(other);
      const id = owners.length - 1;
      for (const t of tracks) mark(map, t.layer, t.line, t.width / 2 + RULES.gap + half + EXTRA, id);
      for (const v of vias) for (const layer of [0, 1]) mark(map, layer, [v.x, v.y, v.x, v.y], RULES.via / 2 + RULES.gap + half + EXTRA, id);
    }
    // Walls come last, so they win
    for (const layer of [0, 1]) {
      for (const p of pads) {
        if (p.net === net && net !== null) continue;
        // The corners of a square ring stick out further than its sides
        const [ex, ey] = p.square ? [p.wide / 2, p.high / 2] : [Math.max(0, p.wide - p.high) / 2, Math.max(0, p.high - p.wide) / 2];
        const reach = (p.square ? 0 : Math.min(p.wide, p.high) / 2) + RULES.gap + half + EXTRA;
        if (p.square) {
          for (let k = -1; k <= 1; k += 0.25) mark(map, layer, [p.x - ex, p.y + k * ey, p.x + ex, p.y + k * ey], reach, WALL);
        } else mark(map, layer, [p.x - ex, p.y - ey, p.x + ex, p.y + ey], reach, WALL);
      }
      for (const [x, y] of board.screws) mark(map, layer, [x, y, x, y], RULES.screw / 2 + 0.3 + half, WALL);
      const border = RULES.edge + half;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const [x, y] = [c * FINE, r * FINE];
        if (x < border || y < border || x > board.width - border || y > board.height - border) map[cell(c, r, layer)] = WALL;
      }
    }
    return { map, owners };
  }

  /** The even grid points on a ring, close enough to its middle to start or end a track there. */
  function doorsOf(pad) {
    const doors = [];
    const reach = Math.min(pad.wide, pad.high) / 2;
    for (let r = Math.floor((pad.y - reach) / FINE); r <= Math.ceil((pad.y + reach) / FINE); r++) {
      for (let c = Math.floor((pad.x - reach) / FINE); c <= Math.ceil((pad.x + reach) / FINE); c++) {
        if (r % 2 || c % 2 || r < 0 || c < 0 || c >= cols || r >= rows) continue;
        const far = Math.hypot(c * FINE - pad.x, r * FINE - pad.y);
        if (far < reach * 0.75) doors.push({ c, r, far });
      }
    }
    return doors.sort((a, b) => a.far - b.far).slice(0, 4);
  }

  // One set of arrays for all searches; "stamp" says which search a value belongs to.
  const best = new Float32Array(layerSize * 2);
  const from = new Int32Array(layerSize * 2);
  const stamp = new Uint32Array(layerSize * 2);
  let search = 0;

  /** The cheapest way from any of the starts to any of the ends. push: may go through other nets. */
  function findWay(starts, ends, { map, viaMap, push }) {
    search++;
    const goals = new Set(ends.flatMap(({ c, r }) => [cell(c, r, 0), cell(c, r, 1)]));
    const [l, rr] = [Math.min(...ends.map((e) => e.c)), Math.max(...ends.map((e) => e.c))];
    const [t, b] = [Math.min(...ends.map((e) => e.r)), Math.max(...ends.map((e) => e.r))];
    const guess = (c, r) => {
      const dx = Math.max(l - c, 0, c - rr) / 2;
      const dy = Math.max(t - r, 0, r - b) / 2;
      return Math.max(dx, dy) + 0.414 * Math.min(dx, dy);
    };
    const heap = new Heap();
    const toll = (at) => { const m = map[at]; return m === 0 ? history[at] * 0.6 : m === WALL || !push ? Infinity : 6 + history[at] * 2; };
    for (const s of starts) for (const layer of s.layer === undefined ? [0, 1] : [s.layer]) {
      const at = cell(s.c, s.r, layer);
      best[at] = 0; from[at] = -1; stamp[at] = search;
      heap.add(guess(s.c, s.r), at);
    }
    while (heap.size) {
      const at = heap.take();
      const f = heap.key;
      const layer = at >= layerSize ? 1 : 0;
      const [r, c] = [Math.floor((at - layer * layerSize) / cols), (at - layer * layerSize) % cols];
      const g = best[at];
      if (f > g + guess(c, r) + 1e-3) continue; // an older, worse entry
      if (goals.has(at)) {
        const way = [];
        for (let k = at; k >= 0; k = from[k]) { const n = k >= layerSize ? 1 : 0; way.push([(k - n * layerSize) % cols, Math.floor((k - n * layerSize) / cols), n]); }
        return way.reverse();
      }
      const p = from[at];
      let came = null;
      if (p >= 0 && (p >= layerSize ? 1 : 0) === layer) { const k = p - layer * layerSize; came = [Math.sign(c - (k % cols)), Math.sign(r - Math.floor(k / cols))]; }
      const go = (next, price) => {
        if (stamp[next] === search && best[next] <= g + price + 1e-5) return;
        stamp[next] = search; best[next] = g + price; from[next] = at;
        heap.add(g + price + guess((next % layerSize) % cols, Math.floor((next % layerSize) / cols)), next);
      };
      for (const [dc, dr] of WAYS) {
        const [nc, nr] = [c + 2 * dc, r + 2 * dr];
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const next = cell(nc, nr, layer);
        const between = toll(cell(c + dc, r + dr, layer));
        const extra = toll(next) + between;
        if (extra === Infinity) continue;
        let price = dc && dr ? 1.414 : 1;
        // Top: mostly sideways, bottom: mostly up and down. Then the two sides seldom block each other.
        if (layer === 0 ? dr && !dc : dc && !dr) price *= 1.35;
        if (came && (came[0] !== dc || came[1] !== dr)) price += came[0] * dc + came[1] * dr > 0 ? 0.25 : 1.2;
        go(next, price + extra);
      }
      const other = cell(c, r, 1 - layer);
      const down = viaMap[at];
      const down2 = viaMap[other];
      if (![down, down2].includes(WALL) && (push || (!down && !down2)) && toll(other) < Infinity) go(other, VIA_COST + toll(other) + (down || down2 ? 10 : 0));
    }
    return null;
  }

  /** Connect all pads of a net. Returns null if there is no way. */
  function routeNet(net, push, wanted = widths.get(net)) {
    const own = pads.filter((p) => p.net === net);
    const { map, owners } = mapFor(net, wanted / 2);
    const { map: viaMap } = mapFor(net, RULES.via / 2);
    const tracks = [];
    const vias = [];
    const pushed = new Set();
    let tree = doorsOf(own[0]).map((d) => ({ ...d, pad: own[0] }));
    const left = own.slice(1);
    const add = (line, layer) => { if (line[0] !== line[2] || line[1] !== line[3]) tracks.push({ net, layer, width: wanted, line: line.map((v) => Number(v.toFixed(4))) }); };
    while (left.length) {
      // The nearest pad first
      let pick = 0;
      let near = Infinity;
      left.forEach((p, i) => { for (const s of tree) { const far = Math.hypot(s.c * FINE - p.x, s.r * FINE - p.y); if (far < near) { near = far; pick = i; } } });
      const [goal] = left.splice(pick, 1);
      const doors = doorsOf(goal);
      const way = findWay(tree, doors, { map, viaMap, push });
      if (!way) return null;
      for (let k = 0; k < way.length; k++) {
        const [c, r, layer] = way[k];
        const spots = [cell(c, r, layer)];
        if (k) {
          const [pc, pr, pl] = way[k - 1];
          if (pl !== layer) { vias.push({ net, x: Number((c * FINE).toFixed(4)), y: Number((r * FINE).toFixed(4)) }); for (const m of [viaMap[cell(c, r, 0)], viaMap[cell(c, r, 1)]]) if (m && m !== WALL) pushed.add(owners[m]); }
          else spots.push(cell((c + pc) / 2, (r + pr) / 2, layer));
        }
        for (const s of spots) if (map[s] && map[s] !== WALL) { pushed.add(owners[map[s]]); history[s] += 1; }
      }
      // From grid points to long straight lines, and into the middle of the rings
      const mm = way.map(([c, r, layer]) => [c * FINE, r * FINE, layer]);
      let start = mm[0];
      for (let k = 1; k < mm.length; k++) {
        const [a, b2, n] = [mm[k - 1], mm[k], mm[k + 1]];
        if (a[2] !== b2[2]) { start = b2; continue; }
        const same = n && n[2] === b2[2] && Math.abs((b2[0] - a[0]) * (n[1] - b2[1]) - (b2[1] - a[1]) * (n[0] - b2[0])) < 1e-9 && (b2[0] - a[0]) * (n[0] - b2[0]) + (b2[1] - a[1]) * (n[1] - b2[1]) > 0;
        if (!same) { add([start[0], start[1], b2[0], b2[1]], b2[2]); start = b2; }
      }
      const first = tree.find((s) => s.pad && s.c === way[0][0] && s.r === way[0][1]);
      if (first) add([first.pad.x, first.pad.y, mm[0][0], mm[0][1]], way[0][2]);
      add([mm.at(-1)[0], mm.at(-1)[1], goal.x, goal.y], way.at(-1)[2]);
      tree = tree.concat(way.map(([c, r, layer]) => ({ c, r, layer })), doors.map((d) => ({ ...d, pad: goal })));
    }
    return { tracks, vias, pushed };
  }

  const size = (net) => { const own = pads.filter((p) => p.net === net); const [xs, ys] = [own.map((p) => p.x), own.map((p) => p.y)]; return Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys); };
  const all = nets.list.map((_, n) => n).filter((n) => pads.filter((p) => p.net === n).length > 1);
  let queue = [...all].sort((a, b) => size(a) - size(b));
  const failed = new Set();
  const narrow = new Set();
  for (let k = 0; k < tries && queue.length; k++) {
    const net = queue.shift();
    done.delete(net);
    const width = narrow.has(net) ? RULES.signal : widths.get(net);
    const found = routeNet(net, false, width) ?? routeNet(net, true, width);
    if (!found) {
      // Even pushing doesn't help: a wide track doesn't fit between two legs. Then a thinner one.
      if (width > RULES.signal) { narrow.add(net); queue.unshift(net); } else failed.add(net);
      continue;
    }
    done.set(net, found);
    const again = [...found.pushed].filter((n) => !queue.includes(n));
    for (const other of again) done.delete(other);
    queue.push(...again);
    if (again.length > 1 && random() < 0.5) queue.reverse(); // another order may work better
    if (k % 5 === 0) progress?.(done.size / all.length);
  }
  for (const n of queue) failed.add(n);
  board.tracks = [...done.values()].flatMap((d) => d.tracks);
  board.vias = [...done.values()].flatMap((d) => d.vias);
  return { failed: [...failed], narrow: [...narrow] };
}

/** A list that always gives the smallest first. */
class Heap {
  constructor() { this.keys = []; this.values = []; this.key = 0; }
  get size() { return this.keys.length; }
  add(key, value) {
    const { keys, values } = this;
    let i = keys.length;
    keys.push(key); values.push(value);
    while (i) {
      const up = (i - 1) >> 1;
      if (keys[up] <= key) break;
      keys[i] = keys[up]; values[i] = values[up];
      i = up;
    }
    keys[i] = key; values[i] = value;
  }
  take() {
    const { keys, values } = this;
    const top = values[0];
    this.key = keys[0];
    const key = keys.pop();
    const value = values.pop();
    const n = keys.length;
    if (n) {
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= n) break;
        if (k + 1 < n && keys[k + 1] < keys[k]) k++;
        if (keys[k] >= key) break;
        keys[i] = keys[k]; values[i] = values[k];
        i = k;
      }
      keys[i] = key; values[i] = value;
    }
    return top;
  }
}
