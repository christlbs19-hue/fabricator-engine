// schematic.js — turns the circuit into a diagram as professionals draw it.
//
// Their rules, applied here:
//   - plus and ground are not drawn as long wires, but as small symbols at each place
//   - plus is up, ground is down, and signals go from left to right
//   - wires only have right angles, and a dot where three or more meet
// The places come from ELK (elkjs, Eclipse licence), a library that arranges diagrams.
// Everything ends up on the 2.54 mm grid, so other programs can work with it.

import { PARTS, BATTERIES, REGULATORS, labelOf } from './parts.js';
import { findNets, pinsOf, splitPin } from './nets.js';
import { sizeOf, turned } from './symbols.js';
import { shapeOf } from './shape.js';
import { write } from './values.js';

const GRID = 10;
const LETTER = 5.4; // about how wide one letter is
const snap = (v) => Math.round(v / GRID) * GRID;
const up = (v) => Math.ceil(v / GRID - 1e-6) * GRID;
const down = (v) => Math.floor(v / GRID + 1e-6) * GRID;

/** "9 V" → "+9V", "3.3 V" → "+3V3": how supply lines are named in diagrams. */
const supplyName = (volts) => `+${write(volts, 'V').replace(/^(\d+)\.(\d+) V$/, '$1V$2').replace(' ', '')}`;

/** Which nets are drawn as symbols: Map net number → name. */
export function powerNets(circuit, nets) {
  const names = new Map();
  if (nets.zero >= 0) names.set(nets.zero, 'GND');
  const add = (pin, volts) => {
    const net = nets.of.get(pin);
    if (net === undefined || names.has(net)) return;
    const wanted = supplyName(volts);
    let name = wanted;
    for (let n = 2; [...names.values()].includes(name); n++) name = `${wanted}_${n}`;
    names.set(net, name);
  };
  for (const { id, type, values } of circuit.parts) {
    const grounded = nets.of.get(`${id}.−`) === nets.zero;
    if (type === 'battery' && grounded) add(`${id}.+`, BATTERIES[values.kind].volts);
    if (type === 'supply' && grounded) add(`${id}.+`, values.volts);
  }
  for (const { id, type } of circuit.parts) {
    // Only if something is connected to it
    const used = (pin) => nets.list[nets.of.get(`${id}.${pin}`)].pins.length > 1;
    if (type !== 'pico' || nets.of.get(`${id}.GND`) !== nets.zero) continue;
    if (used('VBUS')) add(`${id}.VBUS`, 5);
    if (used('3V3')) add(`${id}.3V3`, 3.3);
  }
  for (const { id, type, values } of circuit.parts) {
    if (type === 'regulator') add(`${id}.OUT`, REGULATORS[values.kind].volts);
    if (type === 'converter') add(`${id}.OUT`, Number(values.volts));
  }
  return names;
}

/** Upside down, for PNP and P-MOSFET: their plus side belongs at the top. */
const flipped = ({ pins, draw }) => ({
  pins: Object.fromEntries(Object.entries(pins).map(([n, [x, y]]) => [n, [x, -y || 0]])),
  draw: draw.map(([kind, ...n]) => {
    if (kind === 'box') return [kind, n[0], -n[1] - n[3], n[2], n[3]];
    if (kind === 'circle') return [kind, n[0], -n[1], n[2]];
    if (kind === 'text') return [kind, n[0], -n[1] + 8, ...n.slice(2)];
    return [kind, ...n.map((v, i) => (i % 2 ? -v || 0 : v))];
  }),
});

/** Turn a part so that its plus side is up and its ground side is down. */
function orient(part, nets, power) {
  const { symbol, pins } = PARTS[part.type];
  if (part.type === 'pnp' || part.type === 'pmos') return { ...flipped(symbol), key: `${part.type}-flipped` };
  const role = (pin) => { const name = power.get(nets.of.get(`${part.id}.${pin}`)); return name === 'GND' ? 1 : name ? -1 : 0; };
  const at = (quarters) => ({ ...turned(symbol, quarters), quarters, key: `${part.type}-${quarters}` });
  if (part.type === 'potentiometer') {
    const lean = role('B') - role('A');
    return lean > 0 ? at(1) : lean < 0 ? at(3) : at(0);
  }
  const lying = pins.length === 2 && Object.values(symbol.pins).every(([, y]) => y === 0);
  if (!lying) return at(0);
  const lean = role(pins[1]) - role(pins[0]); // more than 0: the second pin goes down
  return lean > 0 ? at(1) : lean < 0 ? at(3) : at(0);
}

/** The little power symbols that belong to a part, and the short lines to them. */
function decorate(shape, part, nets, power) {
  const extra = { lines: [], flags: [], dots: [] };
  const open = [];
  const sides = { left: [], right: [], top: [], bottom: [] };
  for (const [pin, [x, y]] of Object.entries(shape.pins)) {
    const net = nets.of.get(`${part.id}.${pin}`);
    const [dx, dy] = shape.ways[pin];
    if (power.has(net)) sides[dx < 0 ? 'left' : dx > 0 ? 'right' : dy < 0 ? 'top' : 'bottom'].push({ x, y, name: power.get(net) });
    else if (nets.list[net].pins.length > 1) open.push(pin);
  }
  for (const [list, way] of [[sides.top, -1], [sides.bottom, 1]]) for (const { x, y, name } of list) {
    if (name === 'GND' ? way > 0 : way < 0) { extra.flags.push({ x, y, name }); continue; }
    // Ground at the top or plus at the bottom: go around the corner first
    extra.lines.push(Object.assign([x, y, x, y + way * 10, x + 20, y + way * 10], { net: name }));
    extra.flags.push({ x: x + 20, y: y + way * 10, name });
  }
  for (const [list, way] of [[sides.left, -1], [sides.right, 1]]) {
    // Neighbours with the same name share one symbol
    list.sort((a, b) => a.y - b.y);
    let group = [];
    const close = () => {
      if (!group.length) return;
      const { name } = group[0];
      const x = group[0].x + way * 10;
      const end = name === 'GND' ? group.at(-1) : group[0];
      for (const p of group) extra.lines.push(Object.assign([p.x, p.y, x, p.y], { net: name }));
      if (group.length > 1) extra.lines.push(Object.assign([x, group[0].y, x, group.at(-1).y], { net: name }));
      for (const p of group.slice(1, -1)) extra.dots.push([x, p.y]);
      if (group.length > 1 && name === 'GND') extra.dots.push([x, end.y]);
      if (name === 'GND') {
        extra.lines.push(Object.assign([x, end.y, x, end.y + 10], { net: name }));
        extra.flags.push({ x, y: end.y + 10, name });
      } else {
        // Sideways, or it would hit the pin above. Further out if a ground symbol hangs there.
        const taken = extra.flags.some((f) => f.name === 'GND' && f.x === x && f.y === end.y - 10);
        if (taken) extra.lines.push(Object.assign([x, end.y, x + way * 20, end.y], { net: name }));
        extra.flags.push({ x: taken ? x + way * 20 : x, y: end.y, name, way });
      }
      group = [];
    };
    for (const p of list) {
      const before = group.at(-1);
      // Only real neighbours: a pin in between must stay reachable
      if (before && (before.name !== p.name || p.y - before.y > 20)) close();
      group.push(p);
    }
    close();
  }
  return { ...extra, open };
}

/** Where the number (R1) and the value (470 Ω) are written. */
function texts(shape, part, body) {
  const label = labelOf(part);
  const kind = PARTS[part.type];
  if (part.type === 'pico') return [{ x: body.left - 2, y: body.top - 4, text: part.id, anchor: 'end' }];
  if (kind.symbol.tall) return [{ x: body.left, y: body.top - 4, text: part.id, anchor: 'start' }, ...(kind.named && label ? [{ x: body.left + 8 + part.id.length * LETTER, y: body.top - 4, text: label, anchor: 'start' }] : [])];
  if (part.type === 'relay') return [{ x: -30, y: body.top - 10, text: `${part.id}  ${label}`, anchor: 'start' }];
  if (part.type === 'potentiometer' && shape.ways.A[1]) {
    const x = shape.pins.W[0] > 0 ? -12 : 12;
    return [{ x, y: -1, text: part.id, anchor: x < 0 ? 'end' : 'start' }, { x, y: 10, text: label, anchor: x < 0 ? 'end' : 'start' }];
  }
  const beside = Object.values(shape.ways).some(([, dy]) => dy);
  if (beside) {
    const x = Math.max(body.right, 8) + (part.type === 'led' ? 2 : 4);
    return [{ x, y: -1, text: part.id, anchor: 'start' }, { x, y: 10, text: label, anchor: 'start' }];
  }
  return [{ x: 0, y: body.top - 5, text: part.id, anchor: 'middle' }, { x: 0, y: body.bottom + 12, text: label, anchor: 'middle' }];
}

/** The size of the drawing without its pins. */
function bodyOf(shape) {
  return sizeOf({ pins: { x: [0, 0] }, draw: shape.draw.filter(([kind, ...n]) => kind !== 'line' || !Object.values(shape.pins).some(([x, y]) => n[0] === x && n[1] === y || n.at(-2) === x && n.at(-1) === y)) });
}

/**
 * Returns { parts: [{ part, shape, x, y, texts }], lines: [[x, y, …]], dots, flags, width, height }.
 * lines, dots and flags are in sheet coordinates.
 */
export async function drawSchematic(circuit, elk) {
  const nets = findNets(circuit);
  const looped = (pins) => new Set(pins.map((p) => splitPin(p)[0])).size < pins.length; // twice to the same part
  // WHY several tries: ELK sometimes loses its way (places become "not a number") when a part is
  // connected to itself on many sides. Then such nets get a name at each pin instead of a line,
  // as professionals do in large diagrams.
  const plans = [{}, { method: 'BRANDES_KOEPF' }, { named: looped }, { method: 'BRANDES_KOEPF', named: looped }, { named: (pins) => pins.length > 3 }, { named: () => true }];
  let problem = null;
  for (const plan of plans) {
    try {
      const sheet = await arrange(circuit, elk, nets, plan);
      if (Number.isFinite(sheet.width + sheet.height) && readsRight(sheet)) return sheet;
    } catch (error) { problem = error; }
  }
  throw new Error('This diagram couldn’t be arranged.', { cause: problem });
}

/** Read the finished drawing like a person would, and compare that with the circuit. */
export function readsRight(sheet) {
  const words = (list) => list.map((pins) => pins.filter((p) => !p.startsWith('GND')).sort().join(' ')).filter(Boolean).sort().join('\n');
  return words(netsFromDrawing(sheet)) === words(sheet.nets.list.map((n) => n.pins));
}

async function arrange(circuit, elk, nets, { method = 'NETWORK_SIMPLEX', named }) {
  const real = circuit.parts.filter((p) => p.type !== 'ground');
  const power = powerNets(circuit, nets);
  if (named) nets.list.forEach(({ pins }, n) => { if (!power.has(n) && pins.length > 1 && named(pins)) power.set(n, `NET${n + 1}`); });
  const nodes = real.map((part) => {
    const plain = orient(part, nets, power);
    const shape = { ...plain, ...shapeOf(plain) };
    const extra = decorate(shape, part, nets, power);
    const words = texts(shape, part, bodyOf(shape));
    const xs = [shape.size.left, shape.size.right];
    const ys = [shape.size.top, shape.size.bottom];
    for (const line of extra.lines) line.forEach((v, i) => (i % 2 ? ys : xs).push(v));
    for (const f of extra.flags) {
      const wide = f.name.length * LETTER;
      const half = f.name === 'GND' ? 10 : Math.max(8, wide / 2);
      if (f.way) { xs.push(f.x + f.way * (wide + 6)); ys.push(f.y - 6, f.y + 6); continue; }
      xs.push(f.x - half, f.x + half);
      ys.push(f.y + (f.name === 'GND' ? 10 : -20));
    }
    for (const t of words) {
      const wide = t.text.length * LETTER;
      const from = { start: t.x, middle: t.x - wide / 2, end: t.x - wide }[t.anchor];
      xs.push(from, from + wide);
      ys.push(t.y - 9, t.y + 2);
    }
    // Pins must be on the edge of their box, or a wire could run through it
    const box = { left: down(Math.min(...xs)), right: up(Math.max(...xs)), top: down(Math.min(...ys)), bottom: up(Math.max(...ys)) };
    return { part, shape, extra, words, box };
  });

  // Parts that only touch plus and ground don't belong to a signal: they go in their own column.
  const alone = nodes.filter((n) => !n.extra.open.length);
  const joined = nodes.filter((n) => n.extra.open.length);
  const lines = [];
  const dots = [];

  let left = 0;
  let y = 0;
  for (const n of alone) {
    if (y > 260) { left = Math.max(...alone.filter((a) => a.x !== undefined).map((a) => a.x + a.box.right)) + 20; y = 0; }
    n.x = snap(left - n.box.left);
    n.y = snap(y - n.box.top);
    y += n.box.bottom - n.box.top + 20;
  }
  const start = alone.length ? up(Math.max(...alone.map((n) => n.x + n.box.right)) + 40) : 0;

  if (joined.length) {
    const graph = {
      id: 'root',
      layoutOptions: {
        'elk.algorithm': 'layered', 'elk.direction': 'RIGHT', 'elk.edgeRouting': 'ORTHOGONAL',
        'elk.spacing.nodeNode': '20', 'elk.layered.spacing.nodeNodeBetweenLayers': '40', 'elk.spacing.edgeEdge': '10', 'elk.spacing.edgeNode': '20',
        'elk.layered.spacing.edgeEdgeBetweenLayers': '10', 'elk.layered.spacing.edgeNodeBetweenLayers': '20', 'elk.spacing.componentComponent': '40',
        'elk.layered.nodePlacement.strategy': method, 'elk.layered.crossingMinimization.thoroughness': '30', 'elk.aspectRatio': '1.5', 'elk.padding': '[top=0,left=0,bottom=0,right=0]',
      },
      children: joined.map((n) => ({
        id: n.part.id, width: n.box.right - n.box.left, height: n.box.bottom - n.box.top,
        layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
        ports: n.extra.open.map((pin) => {
          const [dx, dy] = n.shape.ways[pin];
          const [px, py] = n.shape.pins[pin];
          // On the edge of the box; the last bit from there to the pin is drawn below
          return {
            id: `${n.part.id}.${pin}`, width: 0, height: 0,
            x: dx < 0 ? 0 : dx > 0 ? n.box.right - n.box.left : px - n.box.left, y: dy < 0 ? 0 : dy > 0 ? n.box.bottom - n.box.top : py - n.box.top,
            layoutOptions: { 'elk.port.side': dx < 0 ? 'WEST' : dx > 0 ? 'EAST' : dy < 0 ? 'NORTH' : 'SOUTH' },
          };
        }),
      })),
      edges: [],
    };
    const byPin = new Map(joined.flatMap((n) => n.extra.open.map((pin) => [`${n.part.id}.${pin}`, n])));
    const rank = (pin) => {
      // Signals start at outputs: pins on the right side of something, best of all of a chip
      const [, name] = splitPin(pin);
      const n = byPin.get(pin);
      const [dx, dy] = n.shape.ways[name];
      return (dx > 0 ? 0 : dy > 0 ? 2 : dy < 0 ? 3 : 4) + (PARTS[n.part.type].symbol.tall ? 0 : 1);
    };
    nets.list.forEach(({ pins }, net) => {
      if (power.has(net)) return;
      const own = pins.filter((p) => byPin.has(p)).sort((a, b) => rank(a) - rank(b));
      own.slice(1).forEach((to) => graph.edges.push({ id: `${own[0]}>${to}`, sources: [own[0]], targets: [to] }));
    });
    const placed = await elk.layout(graph);
    for (const child of placed.children) {
      const n = joined.find((j) => j.part.id === child.id);
      n.x = snap(child.x) + start - n.box.left;
      n.y = snap(child.y) - n.box.top;
    }
    for (const edge of placed.edges) for (const s of edge.sections) {
      const line = [s.startPoint, ...(s.bendPoints ?? []), s.endPoint].flatMap((p) => [snap(p.x) + start, snap(p.y)]);
      lines.push(Object.assign(line, { net: nets.of.get(edge.sources[0]) }));
    }
    // From the edge of the box to the pin itself
    for (const n of joined) for (const pin of n.extra.open) {
      const [dx, dy] = n.shape.ways[pin];
      const [px, py] = n.shape.pins[pin];
      const ex = dx < 0 ? n.box.left : dx > 0 ? n.box.right : px;
      const ey = dy < 0 ? n.box.top : dy > 0 ? n.box.bottom : py;
      if (ex !== px || ey !== py) lines.push(Object.assign([n.x + px, n.y + py, n.x + ex, n.y + ey], { net: nets.of.get(`${n.part.id}.${pin}`) }));
    }
  }

  const flags = [];
  for (const n of nodes) {
    n.extra.lines.forEach((l) => lines.push(Object.assign(l.map((v, i) => v + (i % 2 ? n.y : n.x)), { net: l.net })));
    n.extra.dots.forEach(([x, dy]) => dots.push([x + n.x, dy + n.y]));
    n.extra.flags.forEach((f) => flags.push({ ...f, x: f.x + n.x, y: f.y + n.y }));
  }
  const parts = nodes.map(({ part, shape, x, y: py, words }) => ({ part, shape, x, y: py, texts: words }));
  const clean = tidyLines(lines);
  dots.push(...junctions(clean, parts, flags));

  // Move everything so that it starts at 40, 40
  const xs = nodes.flatMap((n) => [n.x + n.box.left, n.x + n.box.right]);
  const ys = nodes.flatMap((n) => [n.y + n.box.top, n.y + n.box.bottom]);
  clean.forEach((l) => l.forEach((v, i) => (i % 2 ? ys : xs).push(v)));
  const [mx, my] = [40 - down(Math.min(0, ...xs)), 40 - down(Math.min(0, ...ys))];
  const move = (l) => Object.assign(l.map((v, i) => v + (i % 2 ? my : mx)), { net: l.net });
  const seen = new Set();
  return {
    circuit, nets, power,
    parts: parts.map((p) => ({ ...p, x: p.x + mx, y: p.y + my })),
    lines: clean.map(move),
    dots: dots.map(move).filter((d) => !seen.has(String(d)) && seen.add(String(d))),
    flags: flags.map((f) => ({ ...f, x: f.x + mx, y: f.y + my })),
    width: Math.max(0, ...xs) + mx + 40, height: Math.max(0, ...ys) + my + 40,
  };
}

/** Cut all lines into straight pieces, join the pieces that overlap, and drop doubles. */
function tidyLines(lines) {
  const rows = new Map(); // "h 120 net" → [[from, to]]
  for (const l of lines) for (let i = 0; i + 3 < l.length; i += 2) {
    const [x1, y1, x2, y2] = l.slice(i, i + 4);
    if (x1 === x2 && y1 === y2) continue;
    const flat = y1 === y2;
    const key = `${flat ? 'h' : 'v'} ${flat ? y1 : x1} ${l.net}`;
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(flat ? [Math.min(x1, x2), Math.max(x1, x2)] : [Math.min(y1, y2), Math.max(y1, y2)]);
  }
  const result = [];
  for (const [key, list] of rows) {
    const [way, place, net] = key.split(' ');
    const at = Number(place);
    list.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const [a, b] of list) {
      const last = merged.at(-1);
      if (last && a <= last[1]) last[1] = Math.max(last[1], b);
      else merged.push([a, b]);
    }
    for (const [a, b] of merged) result.push(Object.assign(way === 'h' ? [a, at, b, at] : [at, a, at, b], { net }));
  }
  return result;
}

/** A dot where three or more ends come together. */
function junctions(lines, parts, flags) {
  const ends = new Map();
  const add = (x, y) => ends.set(`${x},${y}`, (ends.get(`${x},${y}`) ?? 0) + 1);
  for (const [x1, y1, x2, y2] of lines) { add(x1, y1); add(x2, y2); }
  for (const { shape, x, y } of parts) for (const [px, py] of Object.values(shape.pins)) add(x + px, y + py);
  for (const { x, y } of flags) add(x, y);
  const dots = [];
  for (const [key, count] of ends) {
    const [x, y] = key.split(',').map(Number);
    // An end in the middle of another line counts as two
    const through = lines.filter(([x1, y1, x2, y2]) => (y1 === y2 ? y === y1 && x > x1 && x < x2 : x === x1 && y > y1 && y < y2)).length;
    if (count + through * 2 >= 3) dots.push([x, y]);
  }
  // Two lines of the same net that cross: also a dot, or it would look as if they only pass
  lines.forEach((l, i) => lines.slice(0, i).forEach((m) => {
    if (l.net !== m.net || (l[1] === l[3]) === (m[1] === m[3])) return;
    const [h, v] = l[1] === l[3] ? [l, m] : [m, l];
    if (v[0] > h[0] && v[0] < h[2] && h[1] > v[1] && h[1] < v[3]) dots.push([v[0], h[1]]);
  }));
  return dots;
}

/** Read the nets back from the drawing: what a person would conclude from it. For the tests. */
export function netsFromDrawing({ parts, lines, dots, flags }) {
  const groups = new Map();
  const root = (k) => { while (groups.get(k) !== k) k = groups.get(k); return k; };
  const node = (k) => { if (!groups.has(k)) groups.set(k, k); return root(k); };
  const join = (a, b) => groups.set(node(a), node(b));
  const spots = [
    ...parts.flatMap(({ part, shape, x, y }) => Object.entries(shape.pins).map(([pin, [px, py]]) => ({ name: `${part.id}.${pin}`, x: x + px, y: y + py }))),
    ...flags.map((f) => ({ name: `=${f.name}`, x: f.x, y: f.y })),
  ];
  const on = ([x1, y1, x2, y2], x, y) => (y1 === y2 ? y === y1 && x >= x1 && x <= x2 : x === x1 && y >= y1 && y <= y2);
  const isEnd = ([x1, y1, x2, y2], x, y) => (x === x1 && y === y1) || (x === x2 && y === y2);
  const dotted = new Set(dots.map(String));
  lines.forEach((l, i) => {
    node(`l${i}`);
    for (const s of spots) if (on(l, s.x, s.y)) join(`l${i}`, s.name);
    lines.slice(0, i).forEach((m, k) => {
      const crossing = l[1] === l[3] ? [m[0], l[1]] : [l[0], m[1]];
      if (!on(l, ...crossing) || !on(m, ...crossing)) return;
      // Lines that only cross are not connected; a corner or a dot connects.
      if (dotted.has(String(crossing)) || (isEnd(l, ...crossing) && isEnd(m, ...crossing))) join(`l${i}`, `l${k}`);
    });
  });
  for (const a of spots) for (const b of spots) if (a !== b && a.x === b.x && a.y === b.y) join(a.name, b.name);
  for (const s of spots) node(s.name);
  const result = new Map();
  for (const p of parts) for (const pin of pinsOf(p.part)) {
    const r = root(pin);
    if (!result.has(r)) result.set(r, []);
    result.get(r).push(pin);
  }
  return [...result.values()];
}
