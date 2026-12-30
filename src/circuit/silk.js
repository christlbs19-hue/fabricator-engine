// silk.js — what is printed on the board: outlines, names and plus signs.

import { FOOTPRINTS } from './footprints.js';
import { PARTS, padsOf } from './parts.js';
import { bodyOf, holesOf, outlineOf } from './board.js';
import { textLines, textWidth } from './strokeFont.js';

const SIZE = 1.2;  // mm, height of the letters. Smaller ones become unreadable at most factories.
export const INK = 0.15;

/** The point on a circle through three points, for arcs: { x, y, r }. */
export function circleOf([x1, y1, x2, y2, x3, y3]) {
  const d = 2 * (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2));
  const [a, b, c] = [x1 * x1 + y1 * y1, x2 * x2 + y2 * y2, x3 * x3 + y3 * y3];
  const x = (a * (y2 - y3) + b * (y3 - y1) + c * (y1 - y2)) / d;
  const y = (a * (x3 - x2) + b * (x1 - x3) + c * (x2 - x1)) / d;
  return { x, y, r: Math.hypot(x1 - x, y1 - y) };
}

/** Everything as lines: [[x, y, x, y, …], …], cut away where a hole or the edge is. */
export function silkOf(board, title = '') {
  const holes = board.places.flatMap(holesOf);
  const rough = [];
  for (const place of board.places) for (const [kind, ...n] of outlineOf(place)) {
    if (kind === 'line') rough.push(n);
    else {
      const { x, y, r } = kind === 'circle' ? { x: n[0], y: n[1], r: n[2] } : circleOf(n);
      let [from, to] = [0, 2 * Math.PI];
      if (kind === 'arc') {
        const angle = (i) => Math.atan2(n[i + 1] - y, n[i] - x);
        const turn = (v) => ((v % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        from = angle(0);
        to = turn(angle(4) - from);
        if (turn(angle(2) - from) > to) to -= 2 * Math.PI; // the other way around
        to += from;
      }
      const steps = Math.max(6, Math.ceil(Math.abs(to - from) * r * 2));
      rough.push(Array.from({ length: steps + 1 }, (_, i) => { const a = from + ((to - from) * i) / steps; return [x + r * Math.cos(a), y + r * Math.sin(a)]; }).flat());
    }
  }

  // Names: next to the part, where nothing is in the way
  const taken = [...holes.map((h) => [h.x - h.wide / 2 - 0.2, h.y - h.high / 2 - 0.2, h.x + h.wide / 2 + 0.2, h.y + h.high / 2 + 0.2]), ...board.screws.map(([x, y]) => [x - 2, y - 2, x + 2, y + 2])];
  const bodies = board.places.map(bodyOf);
  const area = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const names = [];
  const write = (text, spots, own, worst = 100) => {
    const [w, h] = [textWidth(text, SIZE) + 0.3, SIZE + 0.3];
    let best = null;
    spots.forEach(([x, y], order) => {
      const box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      const outside = box[0] < 0.4 || box[1] < 0.4 || box[2] > board.width - 0.4 || box[3] > board.height - 0.4;
      const score = taken.reduce((s, t) => s + area(box, t) * 10, 0) + bodies.reduce((s, b, i) => s + (i === own ? 0 : area(box, b) * 2), 0) + (outside ? 100 : 0) + order * 1e-4;
      if (!best || score < best.score) best = { x, y, box, score };
    });
    if (!best || best.score >= worst) return;
    taken.push(best.box);
    names.push({ text, x: best.x, y: best.y, size: SIZE });
  };
  // Plus signs first: they matter most
  board.places.forEach((p, i) => {
    const kind = PARTS[p.type];
    if (!kind.pins.includes('+') || ['can', 'led', 'diode'].includes(p.foot)) return; // their outline shows it already
    const number = [padsOf(p)[kind.pins.indexOf('+')]].flat()[0];
    const { x, y } = holesOf(p).find((h) => h.number === number);
    write('+', [[x - 1.9, y - 1.4], [x, y - 2.1], [x - 2.1, y], [x + 2.1, y], [x, y + 2.1], [x - 1.7, y + 1.5]], i);
  });
  board.places.forEach((p, i) => {
    const [l, t, r, b] = bodies[i];
    const [cx, cy] = [(l + r) / 2, (t + b) / 2];
    const w = textWidth(p.id, SIZE) / 2 + 0.4;
    const inside = FOOTPRINTS[p.foot].tall < 4 || p.foot === 'relay' || p.foot === 'pico';
    const around = [[cx, t - 0.8], [cx, b + 0.8], [l - w, cy], [r + w, cy], [l + w, t - 0.8], [r - w, t - 0.8], [l + w, b + 0.8], [r - w, b + 0.8]];
    write(p.id, inside ? [[cx, cy], ...around] : [...around, [cx, cy]], i);
  });
  if (title) {
    const half = textWidth(title, SIZE) / 2 + 0.6;
    const spots = [];
    for (const y of [board.height - 1.5, 1.5, board.height / 2]) for (let x = half; x <= board.width - half; x += 1) spots.push([x, y]);
    spots.sort((p, q) => Math.abs(p[0] - board.width / 2) - Math.abs(q[0] - board.width / 2));
    write(title, spots, -1, 0.05); // no free place: then no title
  }

  const lines = [...rough, ...names.flatMap(({ text, x, y, size }) => textLines(text, x, y, size))];
  const free = (x, y) => x > 0.2 && y > 0.2 && x < board.width - 0.2 && y < board.height - 0.2
    && holes.every((h) => Math.abs(x - h.x) > h.wide / 2 + 0.2 || Math.abs(y - h.y) > h.high / 2 + 0.2)
    && board.screws.every(([sx, sy]) => Math.hypot(x - sx, y - sy) > 1.95);
  return { names, lines: lines.flatMap((l) => cut(l, free)) };
}

/** Walk along a line in small steps and keep only the free pieces. */
function cut(line, free) {
  const pieces = [];
  let now = null;
  const add = (x, y) => { if (!now) { now = [x, y]; pieces.push(now); } else now.push(x, y); };
  for (let i = 0; i + 3 < line.length; i += 2) {
    const [x1, y1, x2, y2] = line.slice(i, i + 4);
    const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 0.1));
    let last = null;
    for (let k = 0; k <= steps; k++) {
      const [x, y] = [x1 + ((x2 - x1) * k) / steps, y1 + ((y2 - y1) * k) / steps];
      if (free(x, y)) { if (!now) add(x, y); last = [x, y]; } else { if (now && last) add(...last); now = null; last = null; }
    }
    if (now && last) add(...last);
  }
  return pieces.filter((p) => p.length >= 4 && Math.hypot(p[0] - p.at(-2), p[1] - p.at(-1)) + (p.length > 4 ? 1 : 0) > 0.12);
}
