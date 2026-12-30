// boardSvg.js — the board as a picture: as it will look, or only its copper.

import { FOOTPRINTS } from './footprints.js';
import { RULES, bodyOf, holesOf } from './board.js';
import { INK, silkOf } from './silk.js';

const n = (v) => Number(v.toFixed(3));
const path = (l) => `M${l.reduce((s, v, i) => s + (i && i % 2 === 0 ? 'L' : '') + n(v) + ' ', '')}`;

/** look: 'finished' or 'copper'. moving: id of a part that is being dragged (its tracks are old). */
export function boardSvg(board, { look = 'finished', chosen = null, hits = new Set() } = {}) {
  const { width: w, height: h } = board;
  const copper = look === 'copper';
  const colors = copper
    ? { board: '#14181e', edge: '#7f8b9b', top: '#e0823d', bottom: '#5b9dff', pad: '#d9c9a3', print: '#66717f', hole: '#0c0e12' }
    : { board: '#17553b', edge: '#0e3a28', top: '#2b7a57', bottom: '#1d6447', pad: '#e3bd5f', print: '#f4f4ee', hole: '#1a1e24' };
  const tracks = [1, 0].map((layer) => {
    const widths = new Map();
    for (const t of board.tracks) if (t.layer === layer) widths.set(t.width, (widths.get(t.width) ?? '') + path(t.line));
    return `<g stroke="${layer ? colors.bottom : colors.top}"${copper ? ' opacity="0.9"' : ''}>${[...widths].map(([width, d]) => `<path stroke-width="${width}" d="${d}"/>`).join('')}</g>`;
  });
  const holes = board.places.flatMap((p) => holesOf(p));
  const rings = holes.map((o) => (o.square
    ? `<rect x="${n(o.x - o.wide / 2)}" y="${n(o.y - o.high / 2)}" width="${n(o.wide)}" height="${n(o.high)}"/>`
    : `<rect x="${n(o.x - o.wide / 2)}" y="${n(o.y - o.high / 2)}" width="${n(o.wide)}" height="${n(o.high)}" rx="${n(Math.min(o.wide, o.high) / 2)}"/>`)).join('');
  const drills = [...holes.map((o) => [o.x, o.y, o.drill]), ...board.vias.map((v) => [v.x, v.y, RULES.viaDrill])].map(([x, y, d]) => `<circle cx="${n(x)}" cy="${n(y)}" r="${d / 2}"/>`).join('');
  const silk = silkOf(board, board.title);
  const bodies = board.places.map((p) => {
    const [x1, y1, x2, y2] = bodyOf(p);
    const state = hits.has(p.id) ? 'hit' : p.id === chosen ? 'chosen' : '';
    return `<rect class="body ${state}" data-part="${p.id}" x="${n(x1)}" y="${n(y1)}" width="${n(x2 - x1)}" height="${n(y2 - y1)}" rx="0.6"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Circuit board, ${n(w)} by ${n(h)} mm">
<rect width="${w}" height="${h}" rx="${board.screws.length ? 1 : 0.3}" fill="${colors.board}" stroke="${colors.edge}" stroke-width="0.25"/>
${tracks.join('\n')}
<g fill="${colors.pad}">${rings}${board.vias.map((v) => `<circle cx="${n(v.x)}" cy="${n(v.y)}" r="${RULES.via / 2}"/>`).join('')}</g>
<path stroke="${colors.print}" stroke-width="${INK}" d="${silk.lines.map(path).join('')}"/>
<g fill="${colors.hole}">${drills}${board.screws.map(([x, y]) => `<circle cx="${n(x)}" cy="${n(y)}" r="${RULES.screw / 2}"/>`).join('')}</g>
<g class="bodies">${bodies}</g></svg>`;
}
export const partName = (place) => `${place.id} · ${place.label || FOOTPRINTS[place.foot].name}`;
