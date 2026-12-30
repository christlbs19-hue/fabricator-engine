// kicadSchematic.js — the diagram as a KiCad file (.kicad_sch, KiCad 7 and newer).
// KiCad is the free, open-source program that many professionals use.

import { PARTS, labelOf, padsOf } from './parts.js';
import { FOOTPRINTS } from './footprints.js';

const MM = 0.254; // one drawing unit
const n = (v) => Number((v * MM).toFixed(4)).toString();
const q = (text) => `"${String(text).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')}"`;

/** Always the same number for the same thing, so saving twice gives the same file. */
export function idOf(text) {
  let hex = '';
  for (let k = 0; k < 4; k++) {
    let h = 0x811c9dc5 ^ (k * 0x9e3779b1);
    for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d) >>> 0;
    hex += ((h ^ (h >>> 12)) >>> 0).toString(16).padStart(8, '0');
  }
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const LINE = '(stroke (width 0) (type default))';
const effects = (size, justify = '') => `(effects (font (size ${size} ${size}))${justify ? ` (justify ${justify})` : ''})`;

/** One shape of a symbol. In symbols, KiCad counts y upwards. */
function shape([kind, ...v]) {
  const points = (list) => `(pts ${list.map((x, i) => (i % 2 ? '' : `(xy ${n(x)} ${n(-list[i + 1])})`)).filter(Boolean).join(' ')})`;
  if (kind === 'line') return `(polyline ${points(v)} ${LINE} (fill (type none)))`;
  if (kind === 'solid') return `(polyline ${points([...v, v[0], v[1]])} ${LINE} (fill (type outline)))`;
  if (kind === 'box') return `(rectangle (start ${n(v[0])} ${n(-v[1])}) (end ${n(v[0] + v[2])} ${n(-v[1] - v[3])}) ${LINE} (fill (type background)))`;
  if (kind === 'circle') return `(circle (center ${n(v[0])} ${n(-v[1])}) (radius ${n(v[2])}) ${LINE} (fill (type none)))`;
  if (kind === 'arc') return `(arc (start ${n(v[0])} ${n(-v[1])}) (mid ${n(v[2])} ${n(-v[3])}) (end ${n(v[4])} ${n(-v[5])}) ${LINE} (fill (type none)))`;
  const size = { pin: 1.27, number: 1, title: 1.8 }[v[4]] ?? 1.5;
  const side = { start: 'left', end: 'right' }[v[3]] ?? '';
  return `(text ${q(v[2])} (at ${n(v[0])} ${n(-v[1] + 3)} 0) ${effects(size, side)})`;
}

/** The kind of every pin, for KiCad's own checks. */
function pinType(part, pin) {
  const kind = PARTS[part.type];
  if (part.type === 'battery' || part.type === 'supply') return 'power_out';
  if (part.type === 'pico') return pin === '3V3' || (pin === 'VBUS' && part.values.power === 'usb') ? 'power_out' : 'passive';
  if (kind.gives?.includes(pin)) return 'power_out';
  if (part.type === 'regulator') return 'power_in';
  if (['VCC', 'VDD', 'GND', 'VM'].includes(pin) && kind.symbol.tall) return 'power_in';
  return 'passive';
}

function librarySymbol(name, part, { pins, draw }) {
  const pads = padsOf(part);
  const own = PARTS[part.type].pins;
  const legs = Object.entries(pins).flatMap(([pin, [x, y]]) => [pads[own.indexOf(pin)]].flat().map((number, i) =>
    `(pin ${i ? 'passive' : pinType(part, pin)} line (at ${n(x)} ${n(-y)} 0) (length 0) (name ${q(pin.replace('−', '-'))} ${effects(1.27)}) (number ${q(number)} ${effects(1.27)}))`));
  const base = name.split(':')[1];
  return `(symbol ${q(name)} (pin_numbers hide) (pin_names (offset 0) hide) (in_bom yes) (on_board yes)
  (property "Reference" ${q(PARTS[part.type].letter)} (at 0 5.08 0) ${effects(1.27)})
  (property "Value" ${q(base)} (at 0 -5.08 0) ${effects(1.27)})
  (property "Footprint" "" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))
  (property "Datasheet" "" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))
  (symbol ${q(`${base}_0_1`)} ${draw.map(shape).join('\n   ')})
  (symbol ${q(`${base}_1_1`)} ${legs.join('\n   ')}))`;
}

function powerSymbol(name, side) {
  const ground = name === 'GND';
  const lines = ground ? [['line', 0, 0, 0, 3], ['line', -8, 3, 8, 3], ['line', -5, 5.5, 5, 5.5], ['line', -2, 8, 2, 8]]
    : side ? [['line', 0, -5, 0, 5]] : [['line', 0, 0, 0, -5], ['line', -6, -5, 6, -5]];
  const id = `${name}${side < 0 ? '_left' : side > 0 ? '_right' : ''}`;
  return `(symbol ${q(`Fabricator:${id}`)} (power) (pin_names (offset 0) hide) (in_bom yes) (on_board yes)
  (property "Reference" "#PWR" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))
  (property "Value" ${q(name)} (at 0 2.54 0) ${effects(1.27)})
  (property "Footprint" "" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))
  (property "Datasheet" "" (at 0 0 0) (effects (font (size 1.27 1.27)) hide))
  (symbol ${q(`${id}_0_1`)} ${lines.map(shape).join(' ')})
  (symbol ${q(`${id}_1_1`)} (pin power_in line (at 0 0 0) (length 0) hide (name ${q(name)} ${effects(1.27)}) (number "1" ${effects(1.27)}))))`;
}

const shifted = (s, by) => {
  const move = (o) => ({ ...o, x: o.x + by, y: o.y + by });
  const all = (l) => l.map((v) => v + by);
  return { ...s, parts: s.parts.map(move), flags: s.flags.map(move), lines: s.lines.map(all), dots: s.dots.map(all), width: s.width + 2 * by, height: s.height + 2 * by };
};

/** KiCad connects wires only at their ends, so cut them at every dot, pin and symbol. */
function piecesOf({ lines, dots, flags, parts }) {
  const spots = [...dots, ...flags.map((f) => [f.x, f.y]), ...parts.flatMap(({ shape: { pins }, x, y }) => Object.values(pins).map(([px, py]) => [x + px, y + py]))];
  return lines.flatMap(([x1, y1, x2, y2]) => {
    const flat = y1 === y2;
    const on = spots.filter(([x, y]) => (flat ? y === y1 && x > x1 && x < x2 : x === x1 && y > y1 && y < y2)).map(([x, y]) => (flat ? x : y));
    const cuts = [flat ? x1 : y1, ...new Set(on.sort((a, b) => a - b)), flat ? x2 : y2];
    return cuts.slice(1).map((c, i) => (flat ? [cuts[i], y1, c, y1] : [x1, cuts[i], x1, c]));
  });
}

/** sheet: from drawSchematic(). */
export function kicadSchematic(drawing) {
  const sheet = shifted(drawing, 80); // away from KiCad's own frame
  const root = idOf(`sheet ${sheet.circuit.name}`);
  const project = q('');
  const library = new Map();
  const body = [];
  const place = (id, x, y, uuid, properties, pins, reference) => body.push(`(symbol (lib_id ${q(id)}) (at ${n(x)} ${n(y)} 0) (unit 1) (in_bom yes) (on_board yes) (dnp no) (uuid ${uuid})
  ${properties.join('\n  ')}
  ${pins.map((p) => `(pin ${q(p)} (uuid ${idOf(`${uuid} ${p}`)}))`).join(' ')}
  (instances (project ${project} (path "/${root}" (reference ${q(reference)}) (unit 1)))))`);
  const property = (name, value, x, y, side, hide) => `(property ${q(name)} ${q(value)} (at ${n(x)} ${n(y)} 0) (effects (font (size 1.27 1.27))${side ? ` (justify ${side})` : ''}${hide ? ' hide' : ''}))`;

  for (const { part, shape: drawn, x, y, texts } of sheet.parts) {
    const id = `Fabricator:${drawn.key}${part.type === 'regulator' ? `-${part.values.kind}` : ''}`;
    if (!library.has(id)) library.set(id, librarySymbol(id, part, drawn));
    const [ref, value = { x: 0, y: 0, anchor: 'middle', hide: true }] = texts;
    const side = (t) => ({ start: 'left', end: 'right' }[t.anchor] ?? '');
    place(id, x, y, idOf(`part ${part.id}`), [
      property('Reference', part.id, x + ref.x, y + ref.y - 3, side(ref)),
      property('Value', labelOf(part) || PARTS[part.type].name, x + value.x, y + value.y - 3, side(value), value.hide || !labelOf(part)),
      property('Footprint', FOOTPRINTS[PARTS[part.type].foot].kicad, x, y, '', true),
      property('Datasheet', '', x, y, '', true),
    ], padsOf(part).flat(), part.id);
  }
  sheet.flags.forEach(({ x, y, name, way = 0 }, i) => {
    const id = `Fabricator:${name}${way < 0 ? '_left' : way > 0 ? '_right' : ''}`;
    if (!library.has(id)) library.set(id, powerSymbol(name, way));
    const reference = `#PWR${String(i + 1).padStart(2, '0')}`;
    place(id, x, y, idOf(`power ${i}`), [
      property('Reference', reference, x, y, '', true),
      property('Value', name, x + way * 6, way ? y : y + (name === 'GND' ? 14 : -10), way < 0 ? 'right' : way > 0 ? 'left' : ''),
      property('Footprint', '', x, y, '', true), property('Datasheet', '', x, y, '', true),
    ], ['1'], reference);
  });
  const wires = piecesOf(sheet).map(([x1, y1, x2, y2], i) => `(wire (pts (xy ${n(x1)} ${n(y1)}) (xy ${n(x2)} ${n(y2)})) ${LINE} (uuid ${idOf(`wire ${i}`)}))`);
  const dots = sheet.dots.map(([x, y], i) => `(junction (at ${n(x)} ${n(y)}) (diameter 0) (color 0 0 0 0) (uuid ${idOf(`dot ${i}`)}))`);
  // Pins that are left open on purpose get a cross, so KiCad doesn't report them
  const loose = sheet.parts.flatMap(({ part, shape: { pins }, x, y }) => Object.entries(pins)
    .filter(([pin]) => sheet.nets.list[sheet.nets.of.get(`${part.id}.${pin}`)].pins.length === 1)
    .map(([pin, [px, py]]) => `(no_connect (at ${n(x + px)} ${n(y + py)}) (uuid ${idOf(`open ${part.id} ${pin}`)}))`));
  const [wide, high] = [sheet.width * MM, sheet.height * MM];
  const paper = [['A4', 297, 210], ['A3', 420, 297], ['A2', 594, 420], ['A1', 841, 594]].find(([, w, h]) => wide <= w - 10 && high <= h - 45)?.[0] ?? 'A0';
  return `(kicad_sch (version 20230121) (generator fabricator_engine)
(uuid ${root})
(paper "${paper}")
(title_block (title ${q(sheet.circuit.name)}) (comment 1 "Made with Fabricator Engine"))
(lib_symbols
${[...library.values()].join('\n')}
)
${[...dots, ...loose, ...wires, ...body].join('\n')}
(sheet_instances (path "/" (page "1")))
)
`;
}
