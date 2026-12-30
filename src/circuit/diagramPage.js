// diagramPage.js — the Diagram view: the circuit as professionals draw it, always up to date.

import { saveFile } from '../ui/saveFile.js';
import { Paper } from './paper.js';
import { drawSchematic } from './schematic.js';
import { schematicSvg } from './schematicSvg.js';
import { kicadSchematic } from './kicadSchematic.js';
import { advice, shoppingList, toCsv } from './partsList.js';
import { PARTS, labelOf } from './parts.js';
import { toSpice } from './spice.js';

const el = (id) => document.getElementById(id);
let elk = null;
/** The library that arranges diagrams is large, so it comes only when it is needed. */
export async function arranger() {
  elk ??= import('elkjs/lib/elk.bundled.js').then(({ default: ELK }) => new ELK());
  try { return await elk; } catch (error) { elk = null; throw new Error('The arranging part couldn’t load. Check the internet connection and try again.', { cause: error }); }
}

/** page: { circuit(), fileName(), flash(text), choose(partId) } */
export function setupDiagram(page) {
  let sheet = null;
  let shown = '';
  const paper = new Paper(el('sheet'), {
    tap(x, y) {
      const hit = sheet?.parts.map((p) => ({ p, far: Math.hypot(p.x + (p.shape.size.left + p.shape.size.right) / 2 - x, p.y + (p.shape.size.top + p.shape.size.bottom) / 2 - y), size: Math.max(25, (p.shape.size.right - p.shape.size.left) / 2) })).filter(({ far, size }) => far < size).sort((a, b) => a.far - b.far)[0];
      if (hit) page.flash([hit.p.part.id, PARTS[hit.p.part.type].name, labelOf(hit.p.part)].filter(Boolean).join(' · '));
    },
  });

  async function show() {
    const circuit = page.circuit();
    const key = JSON.stringify([circuit.name, circuit.parts.map(({ id, type, values }) => [id, type, values]), circuit.wires]);
    if (key === shown) return;
    const first = !shown || sheet?.circuit !== circuit;
    showLists(circuit);
    if (!circuit.parts.some((p) => p.type !== 'ground')) { sheet = null; shown = key; paper.show('<p></p>', 100, 100); page.flash('Nothing to draw yet. Add parts under “Build”.'); return; }
    page.flash('Drawing…', true);
    try {
      sheet = await drawSchematic(circuit, await arranger());
      paper.show(schematicSvg(sheet, { date: new Date().toLocaleDateString() }), Math.max(sheet.width, 420), sheet.height + 60);
      if (first) paper.fit();
      shown = key;
      page.flash('');
    } catch (error) { page.flash(error.message, true); }
  }

  const picture = () => schematicSvg(sheet, { date: new Date().toLocaleDateString() });
  const save = (id, name, make) => el(id).addEventListener('click', async () => {
    if (!sheet) { page.flash('There is nothing to save yet.'); return; }
    try { saveFile(new Blob([await make()]), `${page.fileName()}${name}`); } catch (error) { page.flash(error.message, true); }
  });
  save('save-svg', '-diagram.svg', picture);
  save('save-png', '-diagram.png', () => toPng(picture(), Math.max(sheet.width, 420), sheet.height + 60));
  save('save-kicad-sch', '.kicad_sch', () => kicadSchematic(sheet));
  save('save-spice', '.cir', () => toSpice(page.circuit()).text);
  save('save-list', '-parts.csv', () => toCsv(page.circuit()));
  el('fit-sheet').addEventListener('click', () => paper.fit());
  return { show, reset() { shown = ''; } };
}

/** The shopping list and the advice, under both Diagram and Board. */
export function showLists(circuit) {
  const rows = shoppingList(circuit);
  el('bill').replaceChildren(...rows.map((r) => {
    const tr = document.createElement('tr');
    for (const text of [`${r.count}×`, [r.name, r.value].filter(Boolean).join(', '), r.ids.join(', ')]) tr.append(Object.assign(document.createElement('td'), { textContent: text }));
    return tr;
  }));
  const tips = advice(circuit);
  el('tips').replaceChildren(...tips.map(({ text }) => Object.assign(document.createElement('li'), { textContent: text })));
  el('tips-title').textContent = tips.length ? 'Before you build it' : 'Nothing to improve: this looks good.';
}

function toPng(svg, width, height) {
  return new Promise((resolve, reject) => {
    const scale = Math.min(3, 4000 / Math.max(width, height));
    const image = new Image();
    image.onload = () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(width * scale), height: Math.round(height * scale) });
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(image.src);
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture couldn’t be made. Try the SVG file.'))), 'image/png');
    };
    image.onerror = () => reject(new Error('The picture couldn’t be made. Try the SVG file.'));
    image.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  });
}
