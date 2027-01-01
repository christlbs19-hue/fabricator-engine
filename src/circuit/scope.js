// scope.js — a graph over time, like an oscilloscope: voltages of a circuit, or how a magnet moves.
//
// WHY it keeps the lowest and highest value of each column: the simulator takes many more steps
// than there are pixels, and a short spike must not disappear between two of them.

import { inkOf } from '../ui/theme.js';
import { write } from './values.js';

const COLUMNS = 300;
export const LINES = ['#5b9dff', '#e0823d', '#2fb58a', '#bd72d0'];

export class Scope {
  /** unit: of all lines. least: the picture is at least so high. */
  constructor(canvas, { unit = 'V', least = 1 } = {}) {
    Object.assign(this, { unit, least });
    this.canvas = canvas;
    this.pen = canvas.getContext('2d');
    this.probes = []; // pin names
    this.setWindow(4);
    this.pointer = null;
    const move = (e) => { this.pointer = e.offsetX; };
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerdown', move);
    canvas.addEventListener('pointerleave', () => { this.pointer = null; });
  }

  /** How many seconds of circuit time fit in the picture. */
  setWindow(seconds) { this.window = seconds; this.clear(); }

  clear() { this.data = this.probes.map(() => new Map()); this.latest = 0; }

  toggle(pin) {
    const i = this.probes.indexOf(pin);
    if (i >= 0) { this.probes.splice(i, 1); this.data.splice(i, 1); return; }
    if (this.probes.length === LINES.length) { this.probes.shift(); this.data.shift(); }
    this.probes.push(pin);
    this.data.push(new Map());
  }

  /** Add the voltages of this moment. */
  add(time, voltage) {
    const column = Math.floor((time / this.window) * COLUMNS);
    if (column < this.latest) this.clear(); // the circuit was started again
    this.probes.forEach((pin, i) => {
      const v = voltage(pin);
      const c = this.data[i].get(column);
      if (!c) {
        this.data[i].set(column, { low: v, high: v, last: v });
        this.data[i].delete(column - COLUMNS - 2);
      } else { c.low = Math.min(c.low, v); c.high = Math.max(c.high, v); c.last = v; }
    });
    // After a pause or a slow moment there can be old columns left over
    if (column - this.latest > 2) for (const d of this.data) for (const c of d.keys()) if (c < column - COLUMNS - 2) d.delete(c);
    this.latest = column;
  }

  draw() {
    const { canvas, pen } = this;
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (!w) return;
    const sharp = Math.min(window.devicePixelRatio, 2);
    if (canvas.width !== Math.round(w * sharp)) canvas.width = Math.round(w * sharp);
    if (canvas.height !== Math.round(h * sharp)) canvas.height = Math.round(h * sharp);
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    pen.clearRect(0, 0, w, h);
    const [left, right, top, bottom] = [56, w - 8, 10, h - 20];

    const all = this.data.flatMap((d) => [...d.values()]);
    const low = Math.min(0, ...all.map((c) => c.low));
    const high = Math.max(this.least, ...all.map((c) => c.high));
    const rough = (high - low) / 3;
    const ten = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 5, 10].map((s) => s * ten).find((s) => s >= rough * 0.999);
    const [from, to] = [Math.floor(low / step + 1e-6) * step, Math.ceil(high / step - 1e-6) * step];
    const y = (v) => bottom - ((v - from) / (to - from)) * (bottom - top);
    const x = (c) => right - ((this.latest - c) / COLUMNS) * (right - left);

    pen.font = '12px system-ui, sans-serif';
    pen.lineWidth = 1;
    pen.textBaseline = 'middle';
    for (let v = from; v <= to + step / 2; v += step) {
      pen.strokeStyle = inkOf('--line');
      pen.beginPath();
      pen.moveTo(left, Math.round(y(v)) + 0.5);
      pen.lineTo(right, Math.round(y(v)) + 0.5);
      pen.stroke();
      pen.fillStyle = inkOf('--muted');
      pen.textAlign = 'right';
      pen.fillText(write(Math.abs(v) < step / 100 ? 0 : v, this.unit, 3), left - 6, y(v));
    }
    pen.textBaseline = 'alphabetic';
    pen.fillText('now', right, h - 5);
    pen.textAlign = 'left';
    pen.fillText(`${write(this.window, 's')} ago`, left, h - 5);

    this.data.forEach((d, i) => {
      const columns = [...d.keys()].sort((a, b) => a - b).filter((c) => c >= this.latest - COLUMNS);
      pen.strokeStyle = LINES[i];
      pen.lineWidth = 2;
      pen.lineJoin = 'round';
      pen.beginPath();
      columns.forEach((c, k) => {
        const { low: l, high: top1, last } = d.get(c);
        if (!k) pen.moveTo(x(c), y(last));
        pen.lineTo(x(c), y(l));
        pen.lineTo(x(c), y(top1));
        pen.lineTo(x(c), y(last));
      });
      pen.stroke();
    });
    if (this.pointer !== null) this.drawPointer(x, y, { left, right, top, bottom });
  }

  /** Touch or hover: the values at that moment. */
  drawPointer(x, y, { left, right, top, bottom }) {
    const { pen } = this;
    const at = Math.round(this.latest - ((right - Math.max(left, Math.min(right, this.pointer))) / (right - left)) * COLUMNS);
    const found = this.data.map((d, i) => { let c = at; while (c > at - 40 && !d.has(c)) c--; return { i, value: d.get(c)?.last }; }).filter((f) => f.value !== undefined);
    if (!found.length) return;
    pen.strokeStyle = inkOf('--muted');
    pen.lineWidth = 1;
    pen.beginPath();
    pen.moveTo(x(at), top);
    pen.lineTo(x(at), bottom);
    pen.stroke();
    pen.font = '600 13px system-ui, sans-serif';
    const wide = 78;
    const boxX = x(at) + wide + 10 > right ? x(at) - wide - 8 : x(at) + 8;
    pen.fillStyle = inkOf('--sunken');
    pen.fillRect(boxX, top, wide, found.length * 18 + 6);
    pen.textBaseline = 'middle';
    found.forEach(({ i, value }, k) => {
      pen.fillStyle = LINES[i];
      pen.fillRect(boxX + 6, top + 10 + k * 18, 8, 3);
      pen.fillStyle = inkOf('--text');
      pen.fillText(write(value, this.unit), boxX + 20, top + 12 + k * 18);
    });
  }
}
