// board.js — a circuit board: where the parts are and what must be connected.
//
// All sizes in mm, y down, seen from the top. A board is
//   { width, height, places: [{ id, foot, x, y, turn, pins, … }], screws, tracks, vias }
// makeBoard() finds places for the parts, router.js draws the copper, check() measures it.

import { PARTS, labelOf, padsOf } from './parts.js';
import { FOOTPRINTS } from './footprints.js';
import { findNets } from './nets.js';

export const RULES = {
  gap: 0.2,        // between copper of different nets. Every board factory can do this.
  edge: 0.5,       // between copper and the edge
  signal: 0.4,     // width of a normal track
  power: 0.8,      // plus and ground: they carry more
  strong: 1.6,     // more than 1 A
  via: 0.8, viaDrill: 0.4, screw: 3.2,
};
export const STEP = 1.27; // parts are placed on this grid

const spin = ([x, y], turn) => [[x, y], [-y, x], [-x, -y], [y, -x]][((turn % 4) + 4) % 4].map((v) => v || 0);

/** The holes of a placed part: { x, y, number, net, ring, drill, square }. */
export function holesOf(place) {
  const foot = FOOTPRINTS[place.foot];
  return foot.holes.map(([number, hx, hy], i) => {
    const [x, y] = spin([hx, hy], place.turn);
    const oval = foot.tallRing ? spin([foot.ring, foot.tallRing], place.turn).map(Math.abs) : [foot.ring, foot.ring];
    return { x: place.x + x, y: place.y + y, number, net: place.nets[number] ?? null, drill: foot.drill, wide: oval[0], high: oval[1], ring: Math.max(...oval), square: Boolean(foot.square) && i === 0 };
  });
}

/** The space of a placed part: [left, top, right, bottom]. */
export function bodyOf({ foot, x, y, turn }) {
  const [x1, y1, x2, y2] = FOOTPRINTS[foot].body;
  const [a, b] = [spin([x1, y1], turn), spin([x2, y2], turn)];
  return [x + Math.min(a[0], b[0]), y + Math.min(a[1], b[1]), x + Math.max(a[0], b[0]), y + Math.max(a[1], b[1])];
}

/** The outline of a placed part, as shapes: line, circle and arc, turned and moved. */
export function outlineOf({ foot, x, y, turn }) {
  return FOOTPRINTS[foot].outline.map(([kind, ...n]) => {
    if (kind === 'circle') { const [a, b] = spin([n[0], n[1]], turn); return [kind, x + a, y + b, n[2]]; }
    return [kind, ...n.flatMap((_, i) => { if (i % 2) return []; const [a, b] = spin([n[i], n[i + 1]], turn); return [x + a, y + b]; })];
  });
}

/** What has to be on the board. amps: Map net → the largest current that was measured. */
export function listParts(circuit, amps = new Map()) {
  const nets = findNets(circuit);
  const parts = circuit.parts.filter((p) => p.type !== 'ground').map((part) => {
    const kind = PARTS[part.type];
    const own = {};
    kind.pins.forEach((pin, i) => {
      const net = nets.of.get(`${part.id}.${pin}`);
      // A net that goes nowhere needs no copper
      const useful = nets.list[net].pins.filter((p) => !p.startsWith('GND')).length > 1;
      for (const number of [padsOf(part)[i]].flat()) own[number] = useful ? net : null;
    });
    return { id: part.id, type: part.type, label: labelOf(part), foot: kind.foot, nets: own, from: [part.x, part.y] };
  });
  const plus = new Set();
  for (const p of circuit.parts) {
    if (p.type === 'battery' || p.type === 'supply') plus.add(nets.of.get(`${p.id}.+`));
    if (p.type === 'pico') for (const pin of ['3V3', 'VSYS', 'VBUS']) plus.add(nets.of.get(`${p.id}.${pin}`));
    if (p.type === 'regulator') plus.add(nets.of.get(`${p.id}.OUT`));
  }
  const width = (net) => ((amps.get(net) ?? 0) > 1 ? RULES.strong : net === nets.zero || plus.has(net) ? RULES.power : RULES.signal);
  return { parts, nets, widths: new Map(nets.list.map((_, n) => [n, width(n)])) };
}

/** The same "random" numbers every time, so the same circuit gives the same board. */
export function dice(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Find places for all parts: start from how you drew the circuit, then keep trying small changes.
 * A change that makes the connections shorter stays; at the beginning also some that don't
 * ("simulated annealing"), so it doesn't get stuck in the first idea. room: how spacious.
 */
export function makeBoard(list, { room = 1, seed = 1, screws = true } = {}) {
  const { parts, nets } = list;
  const random = dice(seed);
  const area = parts.reduce((sum, p) => { const [a, b, c, d] = FOOTPRINTS[p.foot].body; return sum + (c - a + 2) * (d - b + 2); }, 0);
  const holeRoom = screws ? 4 * 49 : 0;
  const longest = Math.max(...parts.map((p) => { const [a, b, c, d] = FOOTPRINTS[p.foot].body; return Math.max(c - a, d - b); }), 10);
  const grid = (v) => Math.round(v / STEP) * STEP;
  const height = grid(Math.max(20, longest + 4, Math.sqrt((area * 1.75 * room + holeRoom) / 1.35)));
  const width = grid(Math.max(25, (area * 1.75 * room + holeRoom) / height));
  const corners = screws ? [[3.5, 3.5], [width - 3.5, 3.5], [3.5, height - 3.5], [width - 3.5, height - 3.5]] : [];

  const xs = parts.map((p) => p.from[0]);
  const ys = parts.map((p) => p.from[1]);
  const scale = (v, all, size) => { const [a, b] = [Math.min(...all), Math.max(...all)]; return b > a ? 6 + ((v - a) / (b - a)) * (size - 12) : size / 2; };
  const places = parts.map((p) => {
    const [a, b, c, d] = FOOTPRINTS[p.foot].body;
    return { ...p, turn: 0, x: grid(scale(p.from[0], xs, width) - (a + c) / 2), y: grid(scale(p.from[1], ys, height) - (b + d) / 2) };
  });

  // Which parts belong to which net
  const members = nets.list.map(() => []);
  places.forEach((p, i) => { for (const [number, net] of Object.entries(p.nets)) if (net !== null) members[net].push([i, Number(number)]); });
  const holeAt = (p, number) => { const [, x, y] = FOOTPRINTS[p.foot].holes.find(([n]) => n === number); const [a, b] = spin([x, y], p.turn); return [p.x + a, p.y + b]; };
  const netLength = (m) => {
    if (m.length < 2) return 0;
    let [l, r, t, b] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [i, number] of m) { const [x, y] = holeAt(places[i], number); l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
    return r - l + b - t;
  };
  const GAP = 1; // mm between parts
  const overlap = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]) + GAP) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]) + GAP);
  const partCost = (i) => {
    const body = bodyOf(places[i]);
    let bad = 0;
    places.forEach((p, k) => { if (k !== i) bad += overlap(body, bodyOf(p)); });
    for (const [x, y] of corners) bad += overlap(body, [x - 3.4, y - 3.4, x + 3.4, y + 3.4]);
    const out = Math.max(0, 1 - body[0]) + Math.max(0, 1 - body[1]) + Math.max(0, body[2] - width + 1) + Math.max(0, body[3] - height + 1);
    // Things with wires to the outside belong at the edge. Screw terminals: with their opening to it.
    let toEdge = 0;
    if (FOOTPRINTS[places[i].foot].edge) {
      const sides = [height - body[3], body[0], body[1], width - body[2]]; // the opening after 0, 1, 2, 3 turns
      toEdge = Math.max(0, (places[i].foot === 'terminal2' ? sides[places[i].turn] : Math.min(...sides)) - 1) * 6;
    }
    return bad * 8 + out * 60 + toEdge;
  };
  const nearby = places.map((p) => [...new Set(Object.values(p.nets).filter((n) => n !== null))]);
  const cost = (list2) => list2.reduce((s, i) => s + partCost(i), 0) + [...new Set(list2.flatMap((i) => nearby[i]))].reduce((s, n) => s + netLength(members[n]) * (n === nets.zero ? 0.5 : 1), 0);

  const rounds = 5000 + places.length * 2200;
  let heat = 40;
  const cool = (0.05 / heat) ** (1 / rounds);
  for (let k = 0; k < rounds && places.length; k++, heat *= cool) {
    const i = Math.floor(random() * places.length);
    const p = places[i];
    const j = random() < 0.12 && places.length > 1 ? Math.floor(random() * places.length) : i;
    const touched = i === j ? [i] : [i, j];
    const before = cost(touched);
    const old = touched.map((t) => ({ x: places[t].x, y: places[t].y, turn: places[t].turn }));
    if (i !== j) { const q = places[j]; [p.x, q.x] = [q.x, p.x]; [p.y, q.y] = [q.y, p.y]; }
    else if (random() < 0.25) p.turn = (p.turn + 1 + Math.floor(random() * 3)) % 4;
    else {
      const far = Math.max(1, Math.round((heat / 40) * (width / STEP / 2)));
      p.x += Math.round((random() * 2 - 1) * far) * STEP;
      p.y += Math.round((random() * 2 - 1) * far) * STEP;
    }
    const change = cost(touched) - before;
    if (change > 0 && random() >= Math.exp(-change / heat)) touched.forEach((t, n) => Object.assign(places[t], old[n]));
  }
  return trim({ width, height, places, screws: corners, tracks: [], vias: [] });
}

const cover = (a, b, gap = 0) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > gap && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > gap;

/** Cut off empty edges, and say if something doesn't fit. */
export function trim(board) {
  const { places } = board;
  const screws = board.screws.length > 0;
  const bodies = places.map(bodyOf);
  let [l, t] = [0, 1].map((k) => Math.floor((Math.min(...bodies.map((b) => b[k])) - 1) / STEP) * STEP);
  let [r, b] = [2, 3].map((k) => Math.ceil((Math.max(...bodies.map((o) => o[k])) + 1) / STEP) * STEP);
  const corners = () => (screws ? [[l + 3.5, t + 3.5], [r - 3.5, t + 3.5], [l + 3.5, b - 3.5], [r - 3.5, b - 3.5]] : []);
  const hits = () => corners().reduce((s, [x, y]) => s + bodies.filter((o) => cover(o, [x - 3.2, y - 3.2, x + 3.2, y + 3.2])).length, 0);
  // Room for the screws: grow one side at a time, always the one that helps most
  for (let k = 0; k < 16 && (hits() || r - l < 20 || b - t < 15); k++) {
    const tries = [() => { l -= STEP; }, () => { t -= STEP; }, () => { r += STEP; }, () => { b += STEP; }];
    const scores = tries.map((grow) => { const old = [l, t, r, b]; let far = 0; while (far < 8 && hits() >= 1 && far++ < 8) grow(); const s = hits() * 100 + far; [l, t, r, b] = old; return s; });
    tries[r - l < 20 ? 2 : b - t < 15 ? 3 : scores.indexOf(Math.min(...scores))]();
  }
  const [width, height] = [r - l, b - t].map((v) => Number(v.toFixed(2)));
  const places2 = places.map((p) => ({ ...p, x: Number((p.x - l).toFixed(4)), y: Number((p.y - t).toFixed(4)) }));
  const crowded = hits() > 0 || bodies.some((o, i) => bodies.slice(0, i).some((q) => cover(o, q, -0.3)));
  return { ...board, width, height, places: places2, screws: corners().map(([x, y]) => [x - l, y - t]), crowded };
}

// ---- Checking --------------------------------------------------------------------------------

const segmentToPoint = ([x1, y1, x2, y2], x, y) => {
  const [dx, dy] = [x2 - x1, y2 - y1];
  const long = dx * dx + dy * dy;
  const t = long ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / long)) : 0;
  return Math.hypot(x1 + t * dx - x, y1 + t * dy - y);
};
const segmentToSegment = (a, b) => {
  const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const [p, q, r, s] = [[a[0], a[1]], [a[2], a[3]], [b[0], b[1]], [b[2], b[3]]];
  if (side(p, q, r) * side(p, q, s) < 0 && side(r, s, p) * side(r, s, q) < 0) return 0;
  return Math.min(segmentToPoint(b, ...p), segmentToPoint(b, ...q), segmentToPoint(a, ...r), segmentToPoint(a, ...s));
};

/** Every piece of copper: { net, layers, line: [x1, y1, x2, y2], half, name }. A hole is a line without length. */
export function copperOf(board) {
  return [
    ...board.places.flatMap((p) => holesOf(p).map((h) => {
      // Long rings are lines; square ones are measured by their corners, in "square"
      const [ex, ey] = [Math.max(0, h.wide - h.high) / 2, Math.max(0, h.high - h.wide) / 2];
      return { net: h.net, layers: [0, 1], line: [h.x - ex, h.y - ey, h.x + ex, h.y + ey], half: Math.min(h.wide, h.high) / 2, square: h.square, wide: h.wide, high: h.high, drill: h.drill, name: `${p.id} hole ${h.number}`, pad: `${p.id}.${h.number}`, x: h.x, y: h.y };
    })),
    ...board.tracks.map((t) => ({ net: t.net, layers: [t.layer], line: t.line, half: t.width / 2, name: 'track' })),
    ...board.vias.map((v) => ({ net: v.net, layers: [0, 1], line: [v.x, v.y, v.x, v.y], half: RULES.via / 2, drill: RULES.viaDrill, name: 'via', x: v.x, y: v.y })),
  ];
}

/** How far a line is from a square, both without their widths. */
function toSquare({ x, y, wide, high }, line) {
  const [l, t, r, b] = [x - wide / 2, y - high / 2, x + wide / 2, y + high / 2];
  const inside = (px, py) => px >= l && px <= r && py >= t && py <= b;
  if (inside(line[0], line[1]) || inside(line[2], line[3])) return 0;
  return Math.min(...[[l, t, r, t], [r, t, r, b], [r, b, l, b], [l, b, l, t]].map((s) => segmentToSegment(s, line)));
}
export function gapBetween(a, b) {
  if (a.square && b.square) return Math.min(...[[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]].map(([x1, y1, x2, y2]) => toSquare(b, [a.x + (x1 * a.wide) / 2, a.y + (y1 * a.high) / 2, a.x + (x2 * a.wide) / 2, a.y + (y2 * a.high) / 2])));
  if (a.square) return toSquare(a, b.line) - b.half;
  if (b.square) return toSquare(b, a.line) - a.half;
  return segmentToSegment(a.line, b.line) - a.half - b.half;
}

/** Measure everything again, without trusting the router. Returns { problems: [text], open: [[pad, pad]] }. */
export function check(board, { nets }) {
  const copper = copperOf(board);
  const problems = [];
  const group = copper.map((_, i) => i);
  const root = (i) => { while (group[i] !== i) i = group[i]; return i; };
  for (let i = 0; i < copper.length; i++) {
    const a = copper[i];
    for (let k = i + 1; k < copper.length; k++) {
      const b = copper[k];
      if (!a.layers.some((l) => b.layers.includes(l))) continue;
      const gap = gapBetween(a, b);
      if (a.net !== null && a.net === b.net) { if (gap < 1e-6) group[root(i)] = root(k); continue; }
      if (gap < RULES.gap - 1e-3) problems.push(`${a.name} and ${b.name} are too close: ${Math.max(0, gap).toFixed(2)} mm`);
    }
    const reach = a.half + RULES.edge - 1e-3;
    const [x1, y1, x2, y2] = a.line;
    if (Math.min(x1, x2) < reach || Math.min(y1, y2) < reach || Math.max(x1, x2) > board.width - reach || Math.max(y1, y2) > board.height - reach) problems.push(`${a.name} is too close to the edge`);
    for (const [x, y] of board.screws) if (segmentToPoint(a.line, x, y) < RULES.screw / 2 + a.half + 0.25) problems.push(`${a.name} is too close to a screw hole`);
  }
  // Parts must not sit on top of each other
  board.places.forEach((p, i) => board.places.slice(0, i).forEach((o) => {
    const [a, b] = [bodyOf(p), bodyOf(o)];
    if (Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0.01 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.01) problems.push(`${o.id} and ${p.id} overlap`);
  }));
  const open = [];
  nets.list.forEach((_, net) => {
    const pads = copper.map((c, i) => ({ c, i })).filter(({ c }) => c.net === net && c.pad);
    for (const { c, i } of pads.slice(1)) if (root(i) !== root(pads[0].i)) open.push([pads[0].c.pad, c.pad]);
  });
  return { problems, open };
}
