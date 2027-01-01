// circuitView.js — the drawing board: parts as cards, wires between their pins.
//
// It only shows the circuit and reports what the fingers do; main.js decides what happens.
//   tap a pin, then another pin     connect them. Dragging from one to the other works too.
//   drag a wire to an empty place   asks which part should come there
//   drag a part                     move it
//   drag next to the parts          move the whole view; two fingers zoom

import { PARTS, COLORS, labelOf } from './parts.js';
import { sizeOf, toSvg, turned } from './symbols.js';
import { splitPin } from './nets.js';
import { showScreen } from './screenPicture.js';
import { shapeOf as measure } from './shape.js';

const SVG = 'http://www.w3.org/2000/svg';
const STEP = 10;         // parts stay on this grid
const REACH = 30;        // px: how far from a pin a finger may be
const STILL = 7;         // px: less movement than this is a tap
const EDGE = 9;          // space between a drawing and the edge of its card

const make = (tag, attributes = {}, inner = '') => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v);
  e.innerHTML = inner;
  return e;
};

/** The drawing of a part as it is turned, with where its pins are and where they point. */
const shapes = new Map();
export function shapeOf(part) {
  const key = `${part.type} ${part.turn ?? 0}`;
  if (!shapes.has(key)) {
    const symbol = turned(PARTS[part.type].symbol, part.turn ?? 0);
    shapes.set(key, { ...symbol, ...measure(symbol) });
  }
  return shapes.get(key);
}

/** A smooth line from one pin to another, leaving both in the direction they point. */
export function wirePath([x1, y1], [dx1, dy1], [x2, y2], [dx2, dy2]) {
  const far = Math.hypot(x2 - x1, y2 - y1);
  const pull = Math.min(90, Math.max(18, far * 0.42));
  return `M${x1} ${y1}C${x1 + dx1 * pull} ${y1 + dy1 * pull} ${x2 + dx2 * pull} ${y2 + dy2 * pull} ${x2} ${y2}`;
}

export class CircuitView {
  /**
   * on: { connect(a, b), drop(pin, x, y), choose(what), moved(), press(part, down), tapPart(part), arm(pin) }
   */
  constructor(svg, on) {
    this.svg = svg;
    this.on = on;
    this.zoom = 1.6;
    this.x = 0; // the place in the circuit that is in the middle of the view
    this.y = 0;
    this.cards = new Map();
    this.lines = new Map();
    this.chosen = null;
    this.armed = null;
    this.layer = make('g');
    this.wireLayer = make('g', { class: 'wires' });
    this.partLayer = make('g', { class: 'cards' });
    this.flowLayer = make('g', { class: 'flows' });
    this.draft = make('path', { class: 'draft' });
    this.layer.append(this.wireLayer, this.flowLayer, this.partLayer, this.draft);
    this.dots = make('defs', {}, `<pattern id="dots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="10" cy="10" r="0.9" fill="var(--line)" stroke="none"/></pattern>
      ${Object.entries({ ...Object.fromEntries(Object.entries(COLORS).map(([k, c]) => [k, c.color])), lamp: '#ffd98a' }).map(([name, color]) => `<radialGradient id="glow-${name}"><stop offset="0" stop-color="${color}" stop-opacity=".95"/><stop offset=".35" stop-color="${color}" stop-opacity=".5"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`).join('')}`);
    this.paper = make('rect', { x: -5000, y: -5000, width: 10000, height: 10000, fill: 'url(#dots)' });
    this.layer.prepend(this.paper);
    svg.append(this.dots, this.layer);
    this.listen();
    new ResizeObserver(() => this.place()).observe(svg);
  }

  // ---- Showing -------------------------------------------------------------------------------

  /** Show this circuit. nets: from findNets(), for the colours. */
  show(circuit, nets) {
    this.circuit = circuit;
    this.nets = nets;
    const present = new Set(circuit.parts.map((p) => p.id));
    for (const [id, card] of this.cards) if (!present.has(id)) { card.remove(); this.cards.delete(id); }
    const wired = new Set(circuit.wires.flatMap((w) => [w.a, w.b]));
    for (const part of circuit.parts) this.drawPart(part, wired);
    this.drawWires();
    this.mark();
  }

  drawPart(part, wired = new Set()) {
    const shape = shapeOf(part);
    const { size } = shape;
    const kind = PARTS[part.type];
    let card = this.cards.get(part.id);
    if (!card) {
      card = make('g', { class: 'card' });
      this.cards.set(part.id, card);
      this.partLayer.append(card);
    }
    const [w, h] = [size.right - size.left, size.bottom - size.top];
    const label = labelOf(part);
    // Where the name goes: to the right of a part whose wires go up and down, above a chip
    const upright = !kind.symbol.tall && Object.values(shape.ways).every(([dx]) => !dx);
    const [tx, ty, anchor] = kind.symbol.tall ? [size.left + 20, size.top + (Object.values(shape.ways).some(([, dy]) => dy < 0) ? 14 : -5), 'start']
      : upright ? [Math.max(20, part.type === 'led' ? 24 : 20), 2, 'start'] : [0, size.bottom + EDGE + 5, 'middle'];
    // Pins stick out of the card, so that a finger finds them
    const inner = { x: size.left + 11, y: size.top + 11, w: w - 22, h: h - 22 };
    const back = kind.symbol.tall || part.type === 'ground' ? '' : `<rect class="back" x="${Math.min(inner.x, -18)}" y="${Math.min(inner.y, -18)}" width="${Math.max(inner.w, 36)}" height="${Math.max(inner.h, 36)}" rx="8"/>`;
    const key = [part.type, part.turn, label, part.broken, [...wired].filter((p) => p.startsWith(`${part.id}.`)), JSON.stringify(part.values.color ?? ''), part.values.on, part.values.to].join('|');
    if (card.dataset.key !== key) {
      card.dataset.key = key;
      const glow = part.type === 'led' ? `<circle class="glow" r="34" fill="url(#glow-${part.values.color})" opacity="0"/>`
        : part.type === 'lamp' ? '<circle class="glow" r="44" fill="url(#glow-lamp)" opacity="0"/>' : '';
      const moving = part.type === 'motor' ? '<g class="spin"><path d="M0-22C6-16 6-8 0 0C-6-8-6-16 0-22M0 22C6 16 6 8 0 0C-6 8-6 16 0 22"/></g>'
        : part.type === 'screen' ? '<rect class="glass" x="-36" y="-34" width="104" height="54" rx="3"/><image x="-34" y="-32" width="100" height="50" preserveAspectRatio="none"/>'
        : part.type === 'servo' ? '<g class="horn"><path d="M0 0V-24"/><circle r="4"/></g>' : '';
      let drawing = toSvg(shape);
      if (part.type === 'digit') drawing += digitSvg();
      if (part.type === 'pico') drawing += '<circle class="board-led" cx="-28" cy="-128" r="3.5" opacity="0.15"/>';
      card.innerHTML = `${glow}${back}<g class="${kind.symbol.tall ? 'symbol chip' : 'symbol'}">${drawing}</g>${contactSvg(part)}${moving}
        ${Object.entries(shape.pins).map(([name, [x, y]]) => `<circle class="pin${wired.has(`${part.id}.${name}`) ? '' : ' loose'}" data-pin="${name}" cx="${x}" cy="${y}" r="4.2"/>`).join('')}
        ${part.type === 'ground' ? '' : `<text class="name" x="${tx}" y="${ty}" style="text-anchor:${anchor}">${part.id}${label && (!kind.symbol.tall || kind.named) ? ` · ${label}` : ''}</text>`}
        <text class="live" x="${tx}" y="${ty === size.top + 14 ? size.bottom - 4 : ty + 12}" style="text-anchor:${anchor}"></text>
        <g class="alarm" transform="translate(${Math.min(size.right, 26)} ${Math.max(size.top, -26)})" visibility="hidden"><circle r="8"/><path d="M0-4V1M0 4V4.2"/></g>`;
    }
    card.classList.toggle('broken', Boolean(part.broken));
    card.setAttribute('transform', `translate(${part.x} ${part.y})`);
  }

  /** Where a pin is, and which way it points. */
  pinPlace(pin) {
    const [id, name] = splitPin(pin);
    const part = this.circuit.parts.find((p) => p.id === id);
    const shape = shapeOf(part);
    const [x, y] = shape.pins[name];
    return { at: [part.x + x, part.y + y], way: shape.ways[name] };
  }

  drawWires() {
    const { wires, parts } = this.circuit;
    const plus = new Set(parts.filter((p) => ['battery', 'supply'].includes(p.type)).map((p) => this.nets.of.get(`${p.id}.+`)));
    const seen = new Set();
    for (const wire of wires) {
      const key = `${wire.a}>${wire.b}`;
      seen.add(key);
      let line = this.lines.get(key);
      if (!line) {
        line = { body: make('path'), flow: make('path', { class: 'flow' }), offset: 0 };
        this.lines.set(key, line);
        this.wireLayer.append(line.body);
        this.flowLayer.append(line.flow);
      }
      line.wire = wire;
      const [a, b] = [this.pinPlace(wire.a), this.pinPlace(wire.b)];
      const path = wirePath(a.at, a.way, b.at, b.way);
      line.body.setAttribute('d', path);
      line.flow.setAttribute('d', path);
      const net = this.nets.of.get(wire.a);
      line.kind = net === this.nets.zero ? 'zero' : plus.has(net) ? 'plus' : 'signal';
      line.body.setAttribute('class', `wire ${line.kind}${this.chosen?.wire === wire ? ' chosen' : ''}`);
    }
    for (const [key, line] of this.lines) if (!seen.has(key)) { line.body.remove(); line.flow.remove(); this.lines.delete(key); }
  }

  /** Mark what is chosen, and the pin that waits for a second one. */
  mark() {
    for (const [id, card] of this.cards) {
      card.classList.toggle('chosen', this.chosen?.part?.id === id);
      for (const dot of card.querySelectorAll('.pin')) dot.classList.toggle('armed', this.armed === `${id}.${dot.dataset.pin}`);
    }
    this.svg.classList.toggle('connecting', Boolean(this.armed));
    for (const line of this.lines.values()) line.body.classList.toggle('chosen', this.chosen?.wire === line.wire);
  }

  /** The live side: dots along the wires, light, movement and numbers. seconds: real time. */
  animate(sim, seconds) {
    const flows = sim.wireCurrents();
    for (const line of this.lines.values()) {
      const amps = flows.get(line.wire) ?? 0;
      const size = Math.abs(amps);
      // Ten times the current: a fixed amount faster. Otherwise you would only see the largest.
      const speed = size < 2e-6 ? 0 : Math.sign(amps) * Math.min(90, 9 * Math.log10(size / 1e-6) ** 1.35);
      line.offset = (line.offset - speed * seconds) % 16;
      line.flow.style.strokeDashoffset = line.offset;
      line.flow.style.opacity = speed ? 1 : 0;
    }
    for (const part of this.circuit.parts) {
      const m = sim.reading(part);
      const card = this.cards.get(part.id);
      if (!m || !card) continue;
      const problem = sim.problem(part);
      card.querySelector('.alarm').setAttribute('visibility', problem ? 'visible' : 'hidden');
      card.classList.toggle('careful', problem?.state === 'careful');
      if (part.type === 'led') card.querySelector('.glow').setAttribute('opacity', part.broken ? 0 : brightness(m.amps('+')).toFixed(2));
      if (part.type === 'lamp') card.querySelector('.glow').setAttribute('opacity', part.broken ? 0 : Math.min(1, m.watts / 0.6).toFixed(2));
      if (part.type === 'digit') for (const s of card.querySelectorAll('[data-segment]')) s.style.opacity = 0.12 + 0.88 * (part.broken ? 0 : brightness(m.amps(s.dataset.segment)));
      if (part.type === 'pico') card.querySelector('.board-led').setAttribute('opacity', (0.15 + 0.85 * (m.device?.led ?? 0)).toFixed(2));
      if (part.type === 'buzzer') card.classList.toggle('beeping', m.volts('+', '−') > 2.5);
      if (part.type === 'motor') {
        // As fast as it looks good: a real 6000 turns per minute would be a blur
        const turns = m.device?.speed?.now ?? 0;
        part.angle = ((part.angle ?? 0) + Math.sign(turns) * Math.min(900, Math.abs(turns) * 1.2) * seconds) % 360;
        card.querySelector('.spin').setAttribute('transform', `rotate(${part.angle.toFixed(1)})`);
      }
      if (part.type === 'screen') showScreen(card, m.device?.shown);
      if (part.type === 'servo') card.querySelector('.horn').setAttribute('transform', `translate(18 0) rotate(${(m.device?.angle ?? 0).toFixed(1)})`);
      const text = PARTS[part.type].show?.(m) ?? '';
      const live = card.querySelector('.live');
      if (live.textContent !== text) live.textContent = text;
    }
  }

  // ---- Where things are ----------------------------------------------------------------------

  place() {
    const { clientWidth: w, clientHeight: h } = this.svg;
    this.layer.setAttribute('transform', `translate(${w / 2 - this.x * this.zoom} ${h / 2 - this.y * this.zoom}) scale(${this.zoom})`);
  }

  toCircuit(px, py) {
    const { clientWidth: w, clientHeight: h } = this.svg;
    return [(px - w / 2) / this.zoom + this.x, (py - h / 2) / this.zoom + this.y];
  }

  inView(x, y) {
    const { clientWidth: w, clientHeight: h } = this.svg;
    return Math.abs(x - this.x) * this.zoom < w / 2 - 60 && Math.abs(y - this.y) * this.zoom < h / 2 - 60;
  }

  /** Show everything. */
  fit() {
    const { parts } = this.circuit;
    const { clientWidth: w, clientHeight: h } = this.svg;
    if (!parts.length || !w) { this.x = 0; this.y = 0; this.zoom = 1.6; return this.place(); }
    const boxes = parts.map((p) => ({ p, s: shapeOf(p).size }));
    const wires = this.circuit.wires.length ? this.wireLayer.getBBox() : null; // they bow outwards
    const [wx, wy] = wires ? [[wires.x, wires.x + wires.width], [wires.y, wires.y + wires.height]] : [[], []];
    const name = ({ p, s }) => (PARTS[p.type].symbol.tall || s.right - s.left > s.bottom - s.top ? 12 : 62); // beside upright parts
    const left = Math.min(...boxes.map(({ p, s }) => p.x + s.left - 12), ...wx);
    const right = Math.max(...boxes.map((b) => b.p.x + b.s.right + name(b)), ...wx);
    const top = Math.min(...boxes.map(({ p, s }) => p.y + s.top - 12), ...wy) - 4;
    const bottom = Math.max(...boxes.map(({ p, s }) => p.y + s.bottom + 26), ...wy) + 4;
    // The bars at the top and bottom of the picture take some space
    const free = h - 116;
    this.zoom = Math.min(2.2, Math.max(0.35, Math.min(w / (right - left), free / (bottom - top))));
    this.x = (left + right) / 2;
    this.y = (top + bottom) / 2 - 2 / this.zoom;
    this.place();
  }

  /** A free place near the middle of the view (or near "from"), for a new part. */
  freePlace(type, from) {
    const size = sizeOf(PARTS[type].symbol);
    const [cx, cy] = from ?? [this.x, this.y];
    const clear = (x, y) => this.circuit.parts.every((p) => {
      const s = shapeOf(p).size;
      return x + size.right + 25 < p.x + s.left || x + size.left - 25 > p.x + s.right || y + size.bottom + 32 < p.y + s.top || y + size.top - 32 > p.y + s.bottom;
    });
    const snap = (v) => Math.round(v / STEP) * STEP;
    for (let r = 0; r < 60; r++) {
      for (let k = 0; k < Math.max(1, r * 6); k++) {
        const angle = (k / Math.max(1, r * 6)) * 2 * Math.PI;
        const [x, y] = [snap(cx + r * 20 * Math.cos(angle)), snap(cy + r * 20 * Math.sin(angle))];
        if (clear(x, y)) return [x, y];
      }
    }
    return [snap(cx), snap(cy)];
  }

  // ---- Fingers -------------------------------------------------------------------------------

  /** The pin nearest to this spot, if it is close enough. */
  pinNear(px, py, except) {
    let best = null;
    let near = REACH;
    const [x, y] = this.toCircuit(px, py);
    for (const part of this.circuit.parts) {
      const { pins, size } = shapeOf(part);
      if (x < part.x + size.left - 60 || x > part.x + size.right + 60 || y < part.y + size.top - 60 || y > part.y + size.bottom + 60) continue;
      for (const [name, [dx, dy]] of Object.entries(pins)) {
        const id = `${part.id}.${name}`;
        if (id === except) continue;
        const far = Math.hypot(part.x + dx - x, part.y + dy - y) * this.zoom;
        if (far < near) { near = far; best = id; }
      }
    }
    return best;
  }

  partAt(px, py) {
    const [x, y] = this.toCircuit(px, py);
    const inside = (p) => {
      const { size } = shapeOf(p);
      const room = 4;
      return x > p.x + size.left - room && x < p.x + size.right + room && y > p.y + Math.min(size.top, -18) && y < p.y + Math.max(size.bottom, 18) + 18;
    };
    return this.circuit.parts.findLast(inside) ?? null;
  }

  wireNear(px, py) {
    const [x, y] = this.toCircuit(px, py);
    let best = null;
    let near = 16 / this.zoom;
    for (const line of this.lines.values()) {
      const long = line.body.getTotalLength();
      for (let s = 0; s <= long; s += Math.max(3, long / 60)) {
        const p = line.body.getPointAtLength(s);
        const far = Math.hypot(p.x - x, p.y - y);
        if (far < near) { near = far; best = line.wire; }
      }
    }
    return best;
  }

  arm(pin) {
    this.armed = pin;
    this.draft.setAttribute('d', '');
    this.mark();
    this.on.arm(pin);
  }

  listen() {
    const { svg } = this;
    const fingers = new Map();
    let act = null; // what the first finger is doing
    const spot = (e) => { const r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

    svg.addEventListener('pointerdown', (e) => {
      svg.setPointerCapture(e.pointerId);
      const at = spot(e);
      fingers.set(e.pointerId, at);
      if (fingers.size === 2) { this.cancel(act); act = { kind: 'pinch' }; return; }
      if (fingers.size > 2) return;
      const pin = this.pinNear(...at);
      const part = this.partAt(...at);
      // On the part itself, away from its pins, you mean the part
      const [x, y] = this.toCircuit(...at);
      const onPin = pin && (!part || (() => { const { at: [a, b] } = this.pinPlace(pin); return Math.hypot(a - x, b - y) < 12 || Math.hypot(part.x - x, part.y - y) > 16; })());
      act = { from: at, moved: false };
      if (onPin) Object.assign(act, { kind: 'wire', pin });
      else if (part) {
        Object.assign(act, { kind: 'part', part, x: part.x, y: part.y });
        if (part.type === 'button') { act.pressed = true; this.on.press(part, true); }
      } else act.kind = 'view';
      Object.assign(act, { viewX: this.x, viewY: this.y });
    });

    svg.addEventListener('pointermove', (e) => {
      if (!fingers.has(e.pointerId)) return;
      const at = spot(e);
      if (act?.kind === 'pinch' && fingers.size >= 2) {
        const [a, b] = [...fingers.values()];
        fingers.set(e.pointerId, at);
        const [c, d] = [...fingers.values()];
        const middle = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        const size = (p, q) => Math.max(20, Math.hypot(p[0] - q[0], p[1] - q[1]));
        this.zoomAt(middle(a, b), size(c, d) / size(a, b), middle(c, d));
        return;
      }
      fingers.set(e.pointerId, at);
      if (!act?.from) return;
      const [dx, dy] = [at[0] - act.from[0], at[1] - act.from[1]];
      if (!act.moved && Math.hypot(dx, dy) < STILL) return;
      act.moved = true;
      if (act.kind === 'view') {
        this.x = act.viewX - dx / this.zoom;
        this.y = act.viewY - dy / this.zoom;
        this.place();
      } else if (act.kind === 'part') {
        const snap = (v) => Math.round(v / STEP) * STEP;
        act.part.x = snap(act.x + dx / this.zoom);
        act.part.y = snap(act.y + dy / this.zoom);
        this.cards.get(act.part.id).setAttribute('transform', `translate(${act.part.x} ${act.part.y})`);
        this.drawWires();
      } else if (act.kind === 'wire') {
        const target = this.pinNear(...at, act.pin);
        const from = this.pinPlace(act.pin);
        const to = target ? this.pinPlace(target) : { at: this.toCircuit(...at), way: [0, 0] };
        this.draft.setAttribute('d', wirePath(from.at, from.way, to.at, to.way));
        if (this.armed !== act.pin) { this.armed = act.pin; this.mark(); }
        this.over(target);
      }
    });

    const end = (e) => {
      if (!fingers.delete(e.pointerId)) return;
      const did = act;
      if (fingers.size) return;
      act = null;
      if (!did?.kind || did.kind === 'pinch') return;
      const at = spot(e);
      if (did.pressed) this.on.press(did.part, false);
      if (e.type === 'pointercancel') return this.cancel(did);
      this.over(null);
      if (did.kind === 'part') {
        if (did.moved) this.on.moved();
        else if (this.armed) this.arm(null);
        else this.on.tapPart(did.part);
      } else if (did.kind === 'wire' && did.moved) {
        this.draft.setAttribute('d', '');
        const target = this.pinNear(...at, did.pin);
        const wire = target ? null : this.wireNear(...at);
        this.arm(null);
        if (target) this.on.connect(did.pin, target);
        else if (wire && ![wire.a, wire.b].includes(did.pin)) this.on.connect(did.pin, wire.a);
        else if (Math.hypot(at[0] - did.from[0], at[1] - did.from[1]) > 40) this.on.drop(did.pin, ...this.toCircuit(...at));
      } else if (did.kind === 'wire') {
        if (!this.armed) this.arm(did.pin);
        else if (this.armed === did.pin) this.arm(null);
        else { const first = this.armed; this.arm(null); this.on.connect(first, did.pin); }
      } else if (did.kind === 'view' && !did.moved) {
        const wire = this.wireNear(...at);
        const first = this.armed;
        if (first) this.arm(null);
        if (first && wire) this.on.connect(first, wire.a);
        else if (!first) this.on.choose(wire ? { wire } : null);
      }
    };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);

    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoomAt(spot(e), 1.0015 ** -e.deltaY);
    }, { passive: false });
  }

  /** A second finger came down: undo what the first one was doing. */
  cancel(act) {
    if (!act) return;
    if (act.pressed) this.on.press(act.part, false);
    if (act.kind === 'part' && act.moved) { act.part.x = act.x; act.part.y = act.y; this.show(this.circuit, this.nets); }
    if (act.kind === 'wire') { this.draft.setAttribute('d', ''); this.over(null); if (act.moved) this.arm(null); }
  }

  over(pin) {
    if (this.target === pin) return;
    this.target = pin;
    for (const [id, card] of this.cards) for (const dot of card.querySelectorAll('.pin')) dot.classList.toggle('target', pin === `${id}.${dot.dataset.pin}`);
  }

  /** Zoom around a spot on the screen, which may move to "to" at the same time. */
  zoomAt(at, times, to = at) {
    const [x, y] = this.toCircuit(...at);
    this.zoom = Math.min(5, Math.max(0.3, this.zoom * times));
    const { clientWidth: w, clientHeight: h } = this.svg;
    this.x = x - (to[0] - w / 2) / this.zoom;
    this.y = y - (to[1] - h / 2) / this.zoom;
    this.place();
  }
}

/** The eye sees a weak LED quite well, so brightness doesn't grow evenly with the current. */
const brightness = (amps) => Math.min(1, Math.max(0, amps / 0.015)) ** 0.5;

/** A closed switch is drawn closed: over the open one, so the symbol itself stays the standard. */
function contactSvg(part) {
  const at = `rotate(${(part.turn ?? 0) * 90})`;
  if ((part.type === 'switch' || part.type === 'button') && part.values.on) {
    return `<g class="closed" transform="${at}"><path class="hide" d="M-9.5-1.5L9-12M-13-8H13M0-8V-16M-5-16H5"/><path d="M-9 0H9"/></g>`;
  }
  if (part.type === 'changeover' && part.values.to === 'B') return `<g class="closed" transform="${at}"><path class="hide" d="M-9-1L9-9"/><path d="M-9 1L9 9"/></g>`;
  return '';
}

function digitSvg() {
  const [l, r, t, m, b] = [-4, 22, -34, -6, 22];
  const lines = { a: [l, t, r, t], b: [r, t, r, m], c: [r, m, r, b], d: [l, b, r, b], e: [l, m, l, b], f: [l, t, l, m], g: [l, m, r, m] };
  const shrink = ([x1, y1, x2, y2]) => { const [dx, dy] = [Math.sign(x2 - x1) * 3, Math.sign(y2 - y1) * 3]; return `M${x1 + dx} ${y1 + dy}L${x2 - dx} ${y2 - dy}`; };
  return `<g class="segments">${Object.entries(lines).map(([s, line]) => `<path data-segment="${s}" d="${shrink(line)}"/>`).join('')}<path data-segment="dot" d="M31 22V22.1"/></g>`;
}
