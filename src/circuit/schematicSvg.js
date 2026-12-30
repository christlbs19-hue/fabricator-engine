// schematicSvg.js — the finished diagram as a picture (SVG), with a frame and a title.

import { toSvg } from './symbols.js';

const safe = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const LOOK = `
  .sheet-line { stroke: #1f6f8b; stroke-width: 1.5; fill: none; stroke-linecap: round; }
  .sheet-dot { fill: #1f6f8b; }
  .sheet-part { stroke: #26282c; stroke-width: 1.5; fill: none; stroke-linecap: round; stroke-linejoin: round; }
  .sheet-part .solid { fill: #26282c; stroke: none; }
  .sheet-part rect { fill: #fffdf3; }
  .sheet-part text, .sheet-text { fill: #26282c; stroke: none; font: 9px system-ui, sans-serif; }
  .sheet-part text.title { font-weight: 600; font-size: 11px; }
  .sheet-part text.pin { font-size: 7.5px; }
  .sheet-part text.number { font-size: 6px; fill: #6b6f76; }
  .sheet-value { fill: #5b4a1e; }
  .sheet-flag { stroke: #9b2c2c; stroke-width: 1.5; fill: none; }
  .sheet-flag text { fill: #9b2c2c; stroke: none; font: 600 8.5px system-ui, sans-serif; }
  .sheet-frame { stroke: #9a9892; stroke-width: 1; fill: none; }`;

export function schematicSvg(sheet, { date = '' } = {}) {
  const width = Math.max(sheet.width, 420);
  const height = sheet.height + 60;
  const parts = sheet.parts.map(({ shape, x, y, texts, part }) => `<g data-part="${part.id}" transform="translate(${x} ${y})"><g class="sheet-part">${toSvg(shape)}</g>${texts.map((t, i) => `<text class="sheet-text${i ? ' sheet-value' : ''}" x="${t.x}" y="${t.y}" text-anchor="${t.anchor}">${safe(t.text)}</text>`).join('')}</g>`);
  const lines = sheet.lines.map(([x1, y1, x2, y2]) => `M${x1} ${y1}L${x2} ${y2}`).join('');
  const flags = sheet.flags.map(({ x, y, name, way }) => (way
    ? `<path d="M${x} ${y - 5}v10"/><text x="${x + way * 4}" y="${y + 3}" text-anchor="${way < 0 ? 'end' : 'start'}">${name}</text>`
    : name === 'GND'
    ? `<path d="M${x} ${y}v3M${x - 8} ${y + 3}h16M${x - 5} ${y + 5.5}h10M${x - 2} ${y + 8}h4"/>`
    : `<path d="M${x} ${y}v-5M${x - 6} ${y - 5}h12"/><text x="${x}" y="${y - 9}" text-anchor="middle">${name}</text>`)).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><style>${LOOK}</style>
<rect width="${width}" height="${height}" fill="#fffefa"/>
<rect class="sheet-frame" x="12" y="12" width="${width - 24}" height="${height - 24}"/>
<path class="sheet-line" d="${lines}"/>${sheet.dots.map(([x, y]) => `<circle class="sheet-dot" cx="${x}" cy="${y}" r="2.6"/>`).join('')}
<g class="sheet-flag">${flags}</g>${parts.join('')}
<path class="sheet-frame" d="M${width - 262} ${height - 12}v-36h250"/>
<text class="sheet-text" style="font-weight:600;font-size:11px" x="${width - 252}" y="${height - 32}">${safe(sheet.circuit.name)}</text>
<text class="sheet-text" style="fill:#6b6f76" x="${width - 252}" y="${height - 19}">Fabricator Engine${date ? ` · ${safe(date)}` : ''} · ${sheet.parts.length} parts</text></svg>`;
}
