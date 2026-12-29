// liveGraph.js — one moving line that shows the last seconds of a value.
//
// WHY it keeps the PEAK of each moment: a current spike can be shorter than the gap
// between two points, and the spike is exactly what we want to see.

const SECONDS = 10;
const POINT_EVERY = 0.05; // s
const LINE = '#5b9dff';   // checked for contrast on the panel colour
const LIMIT = '#ff7a7a';
const GRID = '#2c333d';
const TEXT = '#9aa5b3';
const BRIGHT = '#eceff3';

export class LiveGraph {
  constructor(canvas, { unit, smallestTop }) {
    this.canvas = canvas;
    this.pen = canvas.getContext('2d');
    this.unit = unit;
    this.smallestTop = smallestTop; // the scale never gets finer than this
    this.clear();
    this.pointer = null;
    canvas.addEventListener('pointermove', (e) => { this.pointer = e.offsetX; });
    canvas.addEventListener('pointerdown', (e) => { this.pointer = e.offsetX; });
    canvas.addEventListener('pointerleave', () => { this.pointer = null; });
  }

  clear() {
    this.points = [];
    this.collecting = 0;
    this.sincePoint = 0;
  }

  add(value, dt) {
    this.collecting = Math.max(this.collecting, value);
    this.sincePoint += dt;
    if (this.sincePoint < POINT_EVERY) return;
    this.sincePoint = 0;
    this.points.push(this.collecting);
    this.collecting = 0;
    if (this.points.length > SECONDS / POINT_EVERY) this.points.shift();
  }

  /** limit: { value, label } draws a dashed line, when it fits on the scale. */
  draw(limit) {
    const { canvas, pen, points } = this;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width) return; // the tab with this graph is closed
    const sharp = Math.min(window.devicePixelRatio, 2);
    if (canvas.width !== Math.round(width * sharp)) canvas.width = Math.round(width * sharp);
    if (canvas.height !== Math.round(height * sharp)) canvas.height = Math.round(height * sharp);
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    pen.clearRect(0, 0, width, height);
    pen.font = '12px system-ui, sans-serif';

    const left = 30;
    const right = width - 8;
    const top = 10;
    const bottom = height - 20;
    const peak = Math.max(...points, 0);
    const scaleTop = [5, 10, 15, 20, 30, 40, 60].find((s) => s >= this.smallestTop && s >= peak * 1.05) ?? peak * 1.1;
    const y = (v) => bottom - (v / scaleTop) * (bottom - top);
    const last = SECONDS / POINT_EVERY - 1;
    const x = (i) => right - ((points.length - 1 - i) / last) * (right - left);

    pen.lineWidth = 1;
    pen.textBaseline = 'middle';
    pen.textAlign = 'right';
    for (const v of [0, scaleTop / 2, scaleTop]) {
      pen.strokeStyle = GRID;
      pen.beginPath();
      pen.moveTo(left, Math.round(y(v)) + 0.5);
      pen.lineTo(right, Math.round(y(v)) + 0.5);
      pen.stroke();
      pen.fillStyle = TEXT;
      pen.fillText(Number(v.toFixed(1)), left - 6, y(v));
    }
    pen.textBaseline = 'alphabetic';
    pen.fillText('now', right, height - 5);
    pen.textAlign = 'left';
    pen.fillText(`${SECONDS} s ago`, left, height - 5);

    if (limit && limit.value <= scaleTop) {
      pen.strokeStyle = LIMIT;
      pen.setLineDash([5, 4]);
      pen.beginPath();
      pen.moveTo(left, y(limit.value));
      pen.lineTo(right, y(limit.value));
      pen.stroke();
      pen.setLineDash([]);
      pen.fillStyle = TEXT;
      pen.fillText(limit.label, left + 4, y(limit.value) + (limit.value > scaleTop * 0.9 ? 14 : -5));
    }

    if (points.length < 2) return;
    pen.strokeStyle = LINE;
    pen.lineWidth = 2;
    pen.lineJoin = 'round';
    pen.beginPath();
    points.forEach((v, i) => (i ? pen.lineTo(x(i), y(v)) : pen.moveTo(x(i), y(v))));
    pen.stroke();
    if (this.pointer !== null) this.drawPointer(x, y, { left, right, top, bottom, last });
  }

  /** Touch or hover: a vertical line with the value at that moment. */
  drawPointer(x, y, { left, right, top, bottom, last }) {
    const { pen, points } = this;
    const fromRight = Math.round(((right - this.pointer) / (right - left)) * last);
    const i = Math.max(0, Math.min(points.length - 1, points.length - 1 - fromRight));
    const text = `${points[i].toFixed(1)} ${this.unit}`;
    pen.strokeStyle = TEXT;
    pen.lineWidth = 1;
    pen.beginPath();
    pen.moveTo(x(i), top);
    pen.lineTo(x(i), bottom);
    pen.stroke();
    pen.fillStyle = LINE;
    pen.beginPath();
    pen.arc(x(i), y(points[i]), 4, 0, 7);
    pen.fill();
    pen.font = '600 13px system-ui, sans-serif';
    const wide = pen.measureText(text).width + 12;
    const boxX = Math.min(right - wide, Math.max(left, x(i) + 8));
    pen.fillStyle = '#0e1114';
    pen.fillRect(boxX, top, wide, 22);
    pen.fillStyle = BRIGHT;
    pen.textBaseline = 'middle';
    pen.fillText(text, boxX + 6, top + 11);
  }
}
