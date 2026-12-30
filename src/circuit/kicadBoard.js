// kicadBoard.js — the board as a KiCad file (.kicad_pcb, KiCad 7 and newer), to go on there.

import { FOOTPRINTS } from './footprints.js';
import { RULES } from './board.js';
import { INK, silkOf } from './silk.js';
import { idOf } from './kicadSchematic.js';

const OFF = 50; // mm: away from the corner of KiCad's sheet
const n = (v) => Number(v.toFixed(4)).toString();
const q = (text) => `"${String(text).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** names: Map net number → name, for the nets that have one (GND, +9V). */
export function kicadBoard(board, { nets }, names, title) {
  const nameOf = (net) => (names.has(net) ? names.get(net) : `Net-(${nets.list[net].pins[0].replace('−', '-').replace('.', '-')})`);
  const netText = (net) => (net === null ? '' : ` (net ${net + 1} ${q(nameOf(net))})`);
  const silk = silkOf(board, title);
  const out = [];
  const line = (x1, y1, x2, y2, layer, width, id) => `(gr_line (start ${n(x1 + OFF)} ${n(y1 + OFF)}) (end ${n(x2 + OFF)} ${n(y2 + OFF)}) (stroke (width ${width}) (type solid)) (layer ${q(layer)}) (tstamp ${idOf(id)}))`;

  for (const p of board.places) {
    const foot = FOOTPRINTS[p.foot];
    const angle = (360 - p.turn * 90) % 360; // KiCad turns the other way round
    const [x1, y1, x2, y2] = foot.body;
    const pads = foot.holes.map(([number, x, y], i) => {
      const wide = foot.ring;
      const high = foot.tallRing ?? foot.ring;
      const shape = foot.square && i === 0 ? 'rect' : wide === high ? 'circle' : 'oval';
      return `(pad ${q(number)} thru_hole ${shape} (at ${n(x)} ${n(y)} ${angle}) (size ${n(wide)} ${n(high)}) (drill ${n(foot.drill)}) (layers "*.Cu" "*.Mask")${netText(p.nets[number] ?? null)} (tstamp ${idOf(`${p.id} pad ${i}`)}))`;
    });
    out.push(`(footprint ${q(foot.kicad)} (layer "F.Cu") (tstamp ${idOf(`foot ${p.id}`)}) (at ${n(p.x + OFF)} ${n(p.y + OFF)}${angle ? ` ${angle}` : ''})
  (attr through_hole)
  (fp_text reference ${q(p.id)} (at 0 0 ${angle}) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15))) (tstamp ${idOf(`ref ${p.id}`)}))
  (fp_text value ${q(p.label || foot.name)} (at 0 0 ${angle}) (layer "F.Fab") hide (effects (font (size 1 1) (thickness 0.15))) (tstamp ${idOf(`val ${p.id}`)}))
  (fp_rect (start ${n(x1)} ${n(y1)}) (end ${n(x2)} ${n(y2)}) (stroke (width 0.05) (type solid)) (fill none) (layer "F.CrtYd") (tstamp ${idOf(`yard ${p.id}`)}))
  ${pads.join('\n  ')})`);
  }
  board.screws.forEach(([x, y], i) => out.push(`(footprint "MountingHole:MountingHole_3.2mm_M3" (layer "F.Cu") (tstamp ${idOf(`screw ${i}`)}) (at ${n(x + OFF)} ${n(y + OFF)})
  (attr exclude_from_pos_files exclude_from_bom)
  (fp_text reference "H${i + 1}" (at 0 0) (layer "F.Fab") (effects (font (size 1 1) (thickness 0.15))) (tstamp ${idOf(`screw ref ${i}`)}))
  (fp_text value "M3" (at 0 0) (layer "F.Fab") hide (effects (font (size 1 1) (thickness 0.15))) (tstamp ${idOf(`screw val ${i}`)}))
  (pad "" np_thru_hole circle (at 0 0) (size 3.2 3.2) (drill 3.2) (layers "*.Cu" "*.Mask") (tstamp ${idOf(`screw pad ${i}`)})))`));
  silk.lines.forEach((l, i) => { for (let k = 0; k + 3 < l.length; k += 2) out.push(line(...l.slice(k, k + 4), 'F.SilkS', INK, `silk ${i} ${k}`)); });
  const { width: w, height: h } = board;
  [[0, 0, w, 0], [w, 0, w, h], [w, h, 0, h], [0, h, 0, 0]].forEach((l, i) => out.push(line(...l, 'Edge.Cuts', 0.1, `edge ${i}`)));
  board.tracks.forEach((t, i) => out.push(`(segment (start ${n(t.line[0] + OFF)} ${n(t.line[1] + OFF)}) (end ${n(t.line[2] + OFF)} ${n(t.line[3] + OFF)}) (width ${t.width}) (layer ${q(t.layer ? 'B.Cu' : 'F.Cu')}) (net ${t.net + 1}) (tstamp ${idOf(`track ${i}`)}))`));
  board.vias.forEach((v, i) => out.push(`(via (at ${n(v.x + OFF)} ${n(v.y + OFF)}) (size ${RULES.via}) (drill ${RULES.viaDrill}) (layers "F.Cu" "B.Cu") (net ${v.net + 1}) (tstamp ${idOf(`via ${i}`)}))`));

  return `(kicad_pcb (version 20221018) (generator fabricator_engine)
(general (thickness 1.6))
(paper "A4")
(title_block (title ${q(title)}) (comment 1 "Made with Fabricator Engine"))
(layers (0 "F.Cu" signal) (31 "B.Cu" signal) (36 "B.SilkS" user "B.Silkscreen") (37 "F.SilkS" user "F.Silkscreen") (38 "B.Mask" user) (39 "F.Mask" user) (44 "Edge.Cuts" user) (46 "B.CrtYd" user "B.Courtyard") (47 "F.CrtYd" user "F.Courtyard") (48 "B.Fab" user) (49 "F.Fab" user))
(setup (pad_to_mask_clearance 0.05))
(net 0 "")
${nets.list.map((_, i) => `(net ${i + 1} ${q(nameOf(i))})`).join('\n')}
${out.join('\n')}
)
`;
}
