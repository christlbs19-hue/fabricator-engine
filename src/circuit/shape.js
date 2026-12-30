// shape.js — how large a drawing is, and to which side each of its pins points.
import { sizeOf } from './symbols.js';

export function shapeOf(symbol) {
  const size = sizeOf(symbol);
  const ways = {};
  for (const [name, [x, y]] of Object.entries(symbol.pins)) {
    // A pin points to the side of the drawing it is on. At a corner: the side where it is alone.
    const gaps = [[x - size.left, -1, 0], [size.right - x, 1, 0], [y - size.top, 0, -1], [size.bottom - y, 0, 1]];
    const line = symbol.draw.find(([kind, ...n]) => kind === 'line' && ((n[0] === x && n[1] === y) || (n.at(-2) === x && n.at(-1) === y)));
    if (line) {
      // Better: the way its own line leaves the drawing
      const n = line.slice(1);
      const [ix, iy] = n[0] === x && n[1] === y ? [n[2], n[3]] : [n.at(-4), n.at(-3)];
      ways[name] = [Math.sign(x - ix) || 0, x === ix ? Math.sign(y - iy) || 0 : 0];
    } else ways[name] = gaps.sort((a, b) => a[0] - b[0])[0].slice(1);
  }
  return { size, ways };
}
