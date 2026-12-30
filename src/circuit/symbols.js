// symbols.js — the drawing of every part, as in a professional circuit diagram.
//
// One drawing is used three times: on the cards while building, in the finished diagram,
// and in the KiCad file. So it is made of simple shapes, not of SVG text:
//   ['line', x, y, x, y, …]   ['box', x, y, wide, high]   ['circle', x, y, r]
//   ['solid', x, y, x, y, …]  a filled shape
//   ['arc', from x, y, through x, y, to x, y]
//   ['text', x, y, 'words', 'start' | 'middle' | 'end']
// 10 units is one step of the usual 2.54 mm grid. Pins are always on that grid.
// The middle is 0, 0; x goes right, y goes down.

const wires = (inner) => [['line', -30, 0, -inner, 0], ['line', inner, 0, 30, 0]];
const twoPins = (a, b) => ({ [a]: [-30, 0], [b]: [30, 0] });
const arrow = (x, y, dx, dy, size = 5) => {
  // A filled arrow head with its tip at x, y, pointing along dx, dy
  const far = Math.hypot(dx, dy);
  const [ux, uy] = [dx / far, dy / far];
  return ['solid', x, y, x - size * ux - size * 0.45 * uy, y - size * uy + size * 0.45 * ux,
    x - size * ux + size * 0.45 * uy, y - size * uy - size * 0.45 * ux];
};
const lightRays = (toPart) => [[-2, -12, 6, -20], [6, -12, 14, -20]].flatMap(([x1, y1, x2, y2]) => (toPart
  ? [['line', x2, y2, x1, y1], arrow(x1, y1, x1 - x2, y1 - y2)]
  : [['line', x1, y1, x2, y2], arrow(x2, y2, x2 - x1, y2 - y1)]));
const diodeBody = [['solid', -8, -8, -8, 8, 8, 0], ['line', 8, -8, 8, 8]];

const transistor = (npn) => ({
  pins: { C: [10, -30], B: [-30, 0], E: [10, 30] },
  draw: [
    ['circle', 2, 0, 17], ['line', -30, 0, -6, 0], ['line', -6, -10, -6, 10],
    ['line', -6, -4, 10, -13, 10, -30], ['line', -6, 4, 10, 13, 10, 30],
    npn ? arrow(8, 12, 16, 9, 7) : arrow(-3, 5.7, -16, -9, 7),
  ],
});

const fet = (n) => ({
  pins: { G: [-30, 10], D: [10, -30], S: [10, 30] },
  draw: [
    ['circle', 2, 0, 18], ['line', -30, 10, -9, 10, -9, -9],
    ['line', -5, -12, -5, -6], ['line', -5, -3, -5, 3], ['line', -5, 6, -5, 12],
    ['line', -5, -9, 10, -9, 10, -30], ['line', -5, 9, 10, 9, 10, 30], ['line', -5, 0, 10, 0, 10, 9],
    n ? arrow(-4, 0, -1, 0, 7) : arrow(5, 0, 1, 0, 7),
  ],
});

/** A box with named pins. Each side is a list of names; null leaves a gap. */
export function box(title, { left = [], right = [], top = [], bottom = [], wide = 80 }, numbers = {}) {
  const rows = Math.max(left.length, right.length, 1);
  const high = rows * 20 + 20;
  const y0 = -Math.floor(high / 20) * 10;
  const pins = {};
  const draw = [['box', -wide / 2, y0, wide, high]];
  const add = (name, x, y, ix, iy, tx, ty, side) => {
    if (!name) return;
    pins[name] = [x, y];
    draw.push(['line', x, y, ix, iy], ['text', tx, ty, name.replace(/^~/, ''), side, 'pin']);
    const number = numbers[name];
    if (number) {
      if (x === ix) draw.push(['text', x + 3, (y + iy) / 2 + 2, String(number), 'start', 'number']);
      else draw.push(['text', (x + ix) / 2, y - 3, String(number), 'middle', 'number']);
    }
  };
  left.forEach((name, i) => add(name, -wide / 2 - 20, y0 + 20 * (i + 1), -wide / 2, y0 + 20 * (i + 1), -wide / 2 + 4, y0 + 20 * (i + 1) + 3, 'start'));
  right.forEach((name, i) => add(name, wide / 2 + 20, y0 + 20 * (i + 1), wide / 2, y0 + 20 * (i + 1), wide / 2 - 4, y0 + 20 * (i + 1) + 3, 'end'));
  const across = (list) => list.map((name, i) => [name, Math.round((i - (list.length - 1) / 2) * 2) * 10]);
  for (const [name, x] of across(top)) add(name, x, y0 - 20, x, y0, x, y0 + 10, 'middle');
  for (const [name, x] of across(bottom)) add(name, x, y0 + high + 20, x, y0 + high, x, y0 + high - 5, 'middle');
  draw.push(['text', 0, y0 + high / 2 + 4, title, 'middle', 'title']);
  return { pins, draw, tall: true };
}

export const SYMBOLS = {
  resistor: { pins: twoPins('1', '2'), draw: [...wires(17), ['box', -17, -6, 34, 12]] },
  potentiometer: {
    pins: { A: [-30, 0], W: [0, -30], B: [30, 0] },
    draw: [...wires(17), ['box', -17, -6, 34, 12], ['line', 0, -30, 0, -7], arrow(0, -6, 0, 1, 7)],
  },
  capacitor: { pins: twoPins('1', '2'), draw: [...wires(4), ['line', -4, -12, -4, 12], ['line', 4, -12, 4, 12]] },
  electrolytic: {
    pins: twoPins('+', '−'),
    draw: [...wires(4), ['line', -4, -12, -4, 12], ['arc', 9, -12, 4, 0, 9, 12], ['line', -17, -10, -9, -10], ['line', -13, -14, -13, -6]],
  },
  inductor: {
    pins: twoPins('1', '2'),
    draw: [...wires(20), ...[-20, -10, 0, 10].map((x) => ['arc', x, 0, x + 5, -6, x + 10, 0])],
  },
  diode: { pins: twoPins('+', '−'), draw: [...wires(8), ...diodeBody] },
  zener: { pins: twoPins('+', '−'), draw: [...wires(8), ['solid', -8, -8, -8, 8, 8, 0], ['line', 4, -11, 8, -8, 8, 8, 12, 11]] },
  schottky: { pins: twoPins('+', '−'), draw: [...wires(8), ['solid', -8, -8, -8, 8, 8, 0], ['line', 12, -5, 12, -8, 8, -8, 8, 8, 4, 8, 4, 5]] },
  led: { pins: twoPins('+', '−'), draw: [...wires(8), ...diodeBody, ...lightRays(false)] },
  battery: {
    pins: { '+': [0, -30], '−': [0, 30] },
    draw: [['line', 0, -30, 0, -8], ['line', -13, -8, 13, -8], ['line', -7, -3, 7, -3], ['line', -13, 3, 13, 3], ['line', -7, 8, 7, 8], ['line', 0, 8, 0, 30],
      ['line', 5, -17, 11, -17], ['line', 8, -20, 8, -14]],
  },
  supply: {
    pins: { '+': [0, -30], '−': [0, 30] },
    draw: [['circle', 0, 0, 15], ['line', 0, -30, 0, -15], ['line', 0, 15, 0, 30], ['line', -3, -7, 3, -7], ['line', 0, -10, 0, -4], ['line', -3, 7, 3, 7]],
  },
  signal: {
    pins: { '+': [0, -30], '−': [0, 30] },
    draw: [['circle', 0, 0, 15], ['line', 0, -30, 0, -15], ['line', 0, 15, 0, 30], ['arc', -8, 0, -4, -6, 0, 0], ['arc', 0, 0, 4, 6, 8, 0]],
  },
  ground: { pins: { '0V': [0, -20] }, draw: [['line', 0, -20, 0, 0], ['line', -10, 0, 10, 0], ['line', -6, 4, 6, 4], ['line', -2, 8, 2, 8]] },
  switch: { pins: twoPins('1', '2'), draw: [['line', -30, 0, -13, 0], ['line', 13, 0, 30, 0], ['circle', -11, 0, 2], ['circle', 11, 0, 2], ['line', -9.5, -1.5, 9, -12]] },
  button: { pins: twoPins('1', '2'), draw: [['line', -30, 0, -13, 0], ['line', 13, 0, 30, 0], ['circle', -11, 0, 2], ['circle', 11, 0, 2], ['line', -13, -8, 13, -8], ['line', 0, -8, 0, -16], ['line', -5, -16, 5, -16]] },
  changeover: {
    pins: { COM: [-30, 0], A: [30, -10], B: [30, 10] },
    draw: [['line', -30, 0, -13, 0], ['line', 13, -10, 30, -10], ['line', 13, 10, 30, 10], ['circle', -11, 0, 2], ['circle', 11, -10, 2], ['circle', 11, 10, 2], ['line', -9, -1, 9, -9]],
  },
  lightSensor: { pins: twoPins('1', '2'), draw: [...wires(17), ['box', -17, -6, 34, 12], ...lightRays(true).map(([kind, ...n]) => [kind, ...n.map((v, i) => (i % 2 ? v + 2 : v - 6))])] },
  heatSensor: { pins: twoPins('1', '2'), draw: [...wires(17), ['box', -17, -6, 34, 12], ['line', -14, 13, -8, 13, 12, -13], ['text', 16, 18, 'θ', 'middle']] },
  npn: transistor(true),
  pnp: transistor(false),
  nmos: fet(true),
  pmos: fet(false),
  motor: { pins: twoPins('1', '2'), draw: [...wires(15), ['circle', 0, 0, 15], ['text', 0, 5, 'M', 'middle', 'title']] },
  lamp: { pins: twoPins('1', '2'), draw: [...wires(13), ['circle', 0, 0, 13], ['line', -9, -9, 9, 9], ['line', -9, 9, 9, -9]] },
  buzzer: { pins: twoPins('+', '−'), draw: [['line', -30, 0, -8, 0, -8, 8], ['line', 30, 0, 8, 0, 8, 8], ['line', -14, 8, 14, 8], ['arc', -14, 8, 0, 20, 14, 8]] },
  speaker: { pins: twoPins('1', '2'), draw: [['line', -30, 0, -14, 0, -14, 6], ['line', 30, 0, 14, 0, 14, 6], ['box', -18, 6, 36, 8], ['line', -18, 6, -28, -10, 28, -10, 18, 6]] },
  relay: {
    pins: { C1: [-30, -20], C2: [-30, 20], COM: [30, 20], NC: [30, -20], NO: [30, 0] },
    draw: [['line', -30, -20, -20, -20, -20, -10], ['line', -30, 20, -20, 20, -20, 10], ['box', -27, -10, 14, 20], ['line', -27, 6, -13, -6],
      ['line', 30, -20, 14, -20], ['line', 30, 0, 14, 0], ['line', 30, 20, 8, 20, 8, 8], ['line', 8, 8, 15, -17], ['circle', 14, -20, 1.8], ['circle', 14, 0, 1.8], ['text', 18, -23, 'NC', 'start', 'number'], ['text', 18, -3, 'NO', 'start', 'number']],
  },
  voltmeter: { pins: twoPins('+', '−'), draw: [...wires(14), ['circle', 0, 0, 14], ['text', 0, 5, 'V', 'middle', 'title']] },
  ammeter: { pins: twoPins('+', '−'), draw: [...wires(14), ['circle', 0, 0, 14], ['text', 0, 5, 'A', 'middle', 'title']] },
};

/** Turn a drawing by quarter turns to the right. Texts move along but stay upright. */
export function turned({ pins, draw }, quarters) {
  const q = ((quarters % 4) + 4) % 4;
  const spin = (x, y) => [[x, y], [-y, x], [-x, -y], [y, -x]][q].map((v) => v || 0);
  const points = (list) => list.flatMap((_, i) => (i % 2 ? [] : spin(list[i], list[i + 1])));
  return {
    pins: Object.fromEntries(Object.entries(pins).map(([name, [x, y]]) => [name, spin(x, y)])),
    draw: draw.map(([kind, ...rest]) => {
      if (kind === 'circle') return [kind, ...spin(rest[0], rest[1]), rest[2]];
      if (kind === 'text') {
        // Letters stand on their line; turn around their middle instead
        const [x, y] = spin(rest[0], rest[1] - 4);
        return [kind, x, y + 4, ...rest.slice(2)];
      }
      if (kind === 'box') {
        const [a, b] = [spin(rest[0], rest[1]), spin(rest[0] + rest[2], rest[1] + rest[3])];
        return [kind, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
      }
      return [kind, ...points(rest)];
    }),
  };
}

/** The space a drawing takes: { left, top, right, bottom }. */
export function sizeOf({ pins, draw }) {
  const xs = [];
  const ys = [];
  for (const [x, y] of Object.values(pins)) { xs.push(x); ys.push(y); }
  for (const [kind, ...n] of draw) {
    if (kind === 'text') continue;
    if (kind === 'box') { xs.push(n[0], n[0] + n[2]); ys.push(n[1], n[1] + n[3]); }
    else if (kind === 'circle') { xs.push(n[0] - n[2], n[0] + n[2]); ys.push(n[1] - n[2], n[1] + n[2]); }
    else n.forEach((v, i) => (i % 2 ? ys : xs).push(v));
  }
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

/** An arc through three points as an SVG path. */
function arcPath([x1, y1, xm, ym, x2, y2]) {
  const d = 2 * (x1 * (ym - y2) + xm * (y2 - y1) + x2 * (y1 - ym));
  const [a, b, c] = [x1 * x1 + y1 * y1, xm * xm + ym * ym, x2 * x2 + y2 * y2];
  const cx = (a * (ym - y2) + b * (y2 - y1) + c * (y1 - ym)) / d;
  const cy = (a * (x2 - xm) + b * (x1 - x2) + c * (xm - x1)) / d;
  const r = Math.hypot(x1 - cx, y1 - cy);
  const side = (xm - x1) * (y2 - y1) - (ym - y1) * (x2 - x1);
  // More than half a circle if the middle point is farther from the straight line than the centre
  const centreSide = (cx - x1) * (y2 - y1) - (cy - y1) * (x2 - x1);
  const large = Math.sign(side) === Math.sign(centreSide) && Math.abs(centreSide) > 1e-9 ? 1 : 0;
  return `M${x1} ${y1}A${r} ${r} 0 ${large} ${side > 0 ? 0 : 1} ${x2} ${y2}`;
}

const safe = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The drawing as SVG text. Colours and line widths come from the classes. */
export function toSvg({ draw }) {
  return draw.map(([kind, ...n]) => {
    if (kind === 'line') return `<path d="M${n.map((v, i) => (i % 2 ? `${v}` : `${i ? 'L' : ''}${v} `)).join('')}"/>`;
    if (kind === 'solid') return `<path class="solid" d="M${n.map((v, i) => (i % 2 ? `${v}` : `${i ? 'L' : ''}${v} `)).join('')}Z"/>`;
    if (kind === 'box') return `<rect x="${n[0]}" y="${n[1]}" width="${n[2]}" height="${n[3]}" rx="1"/>`;
    if (kind === 'circle') return `<circle cx="${n[0]}" cy="${n[1]}" r="${n[2]}"/>`;
    if (kind === 'arc') return `<path d="${arcPath(n)}"/>`;
    return `<text x="${n[0]}" y="${n[1]}" text-anchor="${n[3]}" class="${n[4] ?? 'title'}">${safe(n[2])}</text>`;
  }).join('');
}
