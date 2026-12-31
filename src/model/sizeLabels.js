// sizeLabels.js — the sizes that stand on the model. Tap one to type a new size.
// They are normal buttons on top of the 3D picture, moved to the right spot before every
// picture. What they show comes from dimensions.js and tools.js.

import * as THREE from 'three';
import { numberField } from '../ui/numberField.js';

const HIGH = 48;       // px, also in style.css
const ASIDE = 16;      // px between the shape and a line beside it
const TOO_SHORT = 14;  // px: a line that points at you says nothing
const GLIDE = 140;     // ms
const GLIDE_FAR = 90;  // px. Further than this it fades in instead
const SVG = 'http://www.w3.org/2000/svg';
const text = (v) => String(Math.round(v * 100) / 100);
const el = (id) => document.getElementById(id);

export class SizeLabels {
  /**
   * onChange(size, value): someone types or taps − and +.
   * onDone(size): they are ready. Return false to keep the field open.
   */
  constructor(scene, handles, { onChange, onDone, snap }) {
    Object.assign(this, { scene, handles, onChange, onDone, snap });
    this.labels = [];
    this.editing = null;
    this.lines = document.createElementNS(SVG, 'svg');
    this.lines.setAttribute('aria-hidden', 'true');
    el('sizes').append(this.lines);
    scene.beforeDraw.push(() => this.place());
    scene.canvas.addEventListener('pointerdown', () => this.close());
    // The keyboard of a tablet covers half the screen: stay in the part you can see.
    for (const what of ['resize', 'scroll']) window.visualViewport?.addEventListener(what, () => this.placeEditor());
  }

  /**
   * sizes: see dimensions.js. A size with tap() does that, instead of opening a field.
   * others: { min, max } of parts you may want to tap next, so no label may cover them.
   */
  show(sizes, others = []) {
    this.close();
    this.others = others;
    while (this.labels.length > sizes.length) {
      const { button, line } = this.labels.pop();
      button.remove();
      line.remove();
    }
    sizes.forEach((size, n) => {
      this.labels[n] ??= this.makeLabel(n);
      const label = this.labels[n];
      if (label.size?.label !== size.label) Object.assign(label, { side: 0, spot: 0, was: null });
      label.size = size;
    });
    // What the labels must not cover.
    const stage = el('sizes').getBoundingClientRect();
    this.taken = [...document.querySelectorAll('.stage .hud div, .stage .corner-buttons, .stage #cube, .stage .on-picture')]
      .map((e) => e.getBoundingClientRect()).filter((r) => r.width)
      .map((r) => ({ left: r.left - stage.left, right: r.right - stage.left, top: r.top - stage.top, bottom: r.bottom - stage.top }));
    this.scene.redraw();
  }

  makeLabel(n) {
    const button = Object.assign(document.createElement('button'), { type: 'button', className: 'size' });
    const pill = document.createElement('span');
    button.append(pill);
    button.addEventListener('click', () => {
      const { size } = this.labels[n];
      if (size.tap) size.tap();
      else this.open(size);
    });
    const line = document.createElementNS(SVG, 'path');
    this.lines.append(line);
    el('sizes').append(button);
    return { button, pill, line };
  }

  // ---- Where they stand ---------------------------------------------------------------

  /** Before every picture. */
  place() {
    const { clientWidth: width, clientHeight: height } = this.scene.canvas;
    const arrows = this.handles.onScreen();
    const taken = [...(this.taken ?? []), ...(this.others ?? []).map((box) => this.around(box))];
    for (const { from, to } of arrows) {
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        const [x, y, r] = [from.x + t * (to.x - from.x), from.y + t * (to.y - from.y), t === 1 ? 20 : 8];
        taken.push({ left: x - r, right: x + r, top: y - r, bottom: y + r });
      }
    }
    for (const label of this.labels) {
      const { size, button, pill, line } = label;
      const words = `${size.prefix ?? ''}${text(size.value())}${size.unit === undefined ? ' mm' : size.unit}`;
      if (pill.textContent !== words) {
        pill.textContent = words;
        button.setAttribute('aria-label', `${size.label}: ${words}. Change`);
        label.wide = button.offsetWidth;
      }
      const spot = size.lines ? this.bestLine(label) : this.beyond(arrows[size.arrow]);
      line.setAttribute('d', spot?.path ?? '');
      const hidden = !spot || size === this.editing?.size || (size.tap && spot.long < TOO_SHORT);
      button.hidden = hidden;
      if (!spot) continue;
      const at = this.freeSpot(label, spot, taken, width, height);
      if (!at) {
        button.hidden = true;
        line.setAttribute('d', '');
        continue;
      }
      label.at = at;
      // Exactly on the dots of the screen: whole px would tremble next to the line, which moves smoothly.
      const [left, top] = this.gently(label, at, hidden).map((v) => Math.round(v * devicePixelRatio) / devicePixelRatio);
      button.style.transform = `translate(${left}px, ${top}px)`;
      if (!hidden) taken.push(at);
    }
    this.placeEditor();
  }

  /**
   * Where to draw a label that belongs at "at". When it chooses another place, a short way is a
   * glide, and after a long way it fades in. Otherwise the numbers seem to jump about.
   * While you only turn the model it stays exactly at its line.
   */
  gently(label, at, hidden) {
    const now = performance.now();
    const { was } = label;
    const place = `${label.side} ${label.spot}`;
    label.was = hidden ? null : { left: at.left, top: at.top, place };
    if (hidden || !was) label.glide = null;
    else if (was.place !== place) {
      const [dx, dy] = [was.left - at.left, was.top - at.top];
      label.glide = null;
      if (Math.hypot(dx, dy) < GLIDE_FAR) label.glide = { dx, dy, start: now };
      else label.pill.animate([{ opacity: 0 }, { opacity: 1 }], 220);
    }
    if (!label.glide) return [at.left, at.top];
    const left = 1 - (now - label.glide.start) / GLIDE;
    if (left <= 0) { label.glide = null; return [at.left, at.top]; }
    this.scene.redraw();
    return [at.left + label.glide.dx * left, at.top + label.glide.dy * left];
  }

  /** The part of the picture that a box covers. */
  around({ min, max }) {
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => this.scene.toScreen(min.map((v, i) => (n & (1 << i) ? max[i] : v))));
    const [x, y] = ['x', 'y'].map((k) => corners.map((p) => p[k]));
    return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) };
  }

  /** Just past the tip of an arrow. */
  beyond(arrow) {
    if (!arrow) return null;
    const [dx, dy] = [arrow.to.x - arrow.from.x, arrow.to.y - arrow.from.y];
    const far = Math.hypot(dx, dy) || 1;
    return { x: arrow.to.x + (46 * dx) / far, y: arrow.to.y + (40 * dy) / far, long: Infinity };
  }

  /** Of all places where the line could be, one at the outside of what you see. */
  bestLine(label) {
    const { scene } = this;
    const lines = label.size.lines().map(({ from, to, out }) => {
      const [a, b] = [from, to].map((p) => {
        const aside = out ? ASIDE * scene.mmPerPixel(p) : 0;
        return { corner: scene.toScreen(p), ...scene.toScreen(out ? p.map((v, i) => v + out[i] * aside) : p) };
      });
      return { a, b, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, long: Math.hypot(b.x - a.x, b.y - a.y), round: !out };
    });
    const middle = ['x', 'y'].map((k) => lines.reduce((sum, l) => sum + l[k], 0) / lines.length);
    const spread = Math.max(...lines.map((l) => Math.hypot(l.x - middle[0], l.y - middle[1])));
    const score = (l, n) => (l.round ? -l.a.distance - l.b.distance : Math.hypot(l.x - middle[0], l.y - middle[1]) + 0.4 * (l.y - middle[1]))
      + (n === label.side ? Math.max(20, 0.35 * spread) : 0); // don't jump between two that are about as good
    label.side = lines.reduce((best, l, n) => (score(l, n) > score(lines[best], best) ? n : best), 0);
    const line = lines[label.side];
    if (line.a.behind || line.b.behind) return null;
    return { ...line, path: drawLine(line) };
  }

  /** The nearest place around a spot where a label covers nothing important. Or null. */
  freeSpot(label, spot, taken, width, height) {
    const w = label.wide || 80;
    // Start inside the picture, also if the line or the arrow leaves it.
    const [startX, startY] = [Math.min(width, Math.max(0, spot.x)), Math.min(height, Math.max(0, spot.y))];
    const at = (n) => {
      const ring = Math.ceil(n / 8);
      const turn = (n * Math.PI) / 4;
      const x = startX + Math.cos(turn) * ring * 0.6 * w;
      const y = startY + Math.sin(turn) * ring * 40;
      const left = Math.min(width - w - 4, Math.max(4, x - w / 2));
      const top = Math.min(height - HIGH - 4, Math.max(4, y - HIGH / 2));
      return { left, top, right: left + w, bottom: top + HIGH };
    };
    const free = (a, room = 0) => taken.every((b) => a.right + room <= b.left || a.left - room >= b.right || a.bottom + room <= b.top || a.top - room >= b.bottom);
    // Stay in the place it has. Go back to the best one only when there is plenty of room,
    // or it would hop to and fro while you turn the model.
    if (label.spot && free(at(label.spot)) && !free(at(0), 16)) return at(label.spot);
    label.spot = 0;
    for (let n = 0; n <= 40; n++) {
      if (!free(at(n))) continue;
      label.spot = n;
      return at(n);
    }
    // A size you can do without rather hides than covers things. The others must stay.
    return label.size.tap ? null : at(0);
  }

  // ---- Typing a size -------------------------------------------------------------------------

  open(size) {
    this.close();
    const box = Object.assign(document.createElement('div'), { className: 'size-editor' });
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', size.label);
    const field = numberField({
      label: size.label, id: 'on model', unit: size.unit, min: size.min, step: this.snap, value: size.value(),
      onChange: (value) => this.onChange(size, value),
    });
    const ready = Object.assign(document.createElement('button'), { type: 'button', className: 'primary', textContent: '✓' });
    ready.setAttribute('aria-label', 'Ready');
    const done = async () => { if (field.ok && await this.onDone(size) !== false) this.close(); };
    ready.addEventListener('click', done);
    ready.addEventListener('mousedown', (e) => e.preventDefault()); // keep what is typed if it isn't finished
    const error = Object.assign(document.createElement('p'), { className: 'error', hidden: true });
    error.setAttribute('role', 'alert');
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.stopPropagation(); // the page would finish or cancel the whole tool
      if (e.key === 'Escape') this.close();
      else if (e.target === field.input) done();
    });
    field.input.after(ready);
    box.append(field.element, error);
    el('sizes').append(box);
    this.editing = { size, box, error, near: this.labels.find((l) => l.size === size) };
    this.place();
    field.input.focus({ preventScroll: true });
    this.scene.redraw();
  }

  close() {
    if (!this.editing) return;
    const { box } = this.editing;
    this.editing = null; // first: removing the field makes it lose focus, which comes back here
    box.remove();
    this.scene.redraw();
  }

  /** What is wrong with the size being typed. */
  fail(message) {
    if (!this.editing) return;
    this.editing.error.textContent = message ?? '';
    this.editing.error.hidden = !message;
    this.placeEditor();
  }

  placeEditor() {
    if (!this.editing) return;
    const { box, near } = this.editing;
    const stage = el('sizes').getBoundingClientRect();
    const { offsetTop = 0, height = innerHeight } = window.visualViewport ?? {};
    const lowest = Math.min(stage.height, offsetTop + height - stage.top) - box.offsetHeight - 6;
    const highest = Math.max(6, offsetTop - stage.top + 6);
    const at = near?.at ?? { left: 0, right: stage.width, top: 0 };
    const left = Math.min(stage.width - box.offsetWidth - 6, Math.max(6, (at.left + at.right - box.offsetWidth) / 2));
    box.style.transform = `translate(${Math.round(left)}px, ${Math.round(Math.max(highest, Math.min(lowest, at.top)))}px)`;
  }
}

/** The line, a small stroke across each end, and thin ones to the corners it measures. */
function drawLine({ a, b, long }) {
  if (!(long >= 2)) return ''; // too short, or a number that isn't typed yet
  const [nx, ny] = [(-(b.y - a.y) / long) * 5, ((b.x - a.x) / long) * 5];
  const go = (p, q) => `M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
  const end = (p) => go({ x: p.x - nx, y: p.y - ny }, { x: p.x + nx, y: p.y + ny }) + go(p.corner, p);
  return go(a, b) + end(a) + end(b);
}
