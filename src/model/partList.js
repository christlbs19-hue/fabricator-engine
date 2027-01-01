// partList.js — the list of all parts in the panel: find one, choose it, hide it.
//
// WHY: what lies inside something, or is hidden, can't be tapped on the picture.

import { cardOf, USUAL } from '../parts/materials.js';
import { themeNow } from '../ui/theme.js';
import { wholes } from './riders.js';

const SEARCH_FROM = 12; // fewer parts than this you can read through
const make = (tag, more = {}, ...children) => { const e = Object.assign(document.createElement(tag), more); e.append(...children); return e; };
const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-6.5 10-6.5S22 12 22 12s-4 6.5-10 6.5S2 12 2 12z"/><circle class="solid" cx="12" cy="12" r="2.6"/></svg>';
const SHUT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 10c2.5 4 6 6 10 6s7.5-2 10-6M6 15l-2 3M12 16v3.5M18 15l2 3"/></svg>';

/** The rows: a saved actuator is one, with its parts inside. parts: Map of id → { name, of } */
export function rowsOf(parts) {
  const rows = [];
  const groups = new Map();
  for (const [id, { name, of }] of parts) {
    if (!of) { rows.push({ name, ids: [id] }); continue; }
    if (!groups.has(of.copy)) { groups.set(of.copy, { name: of.name, ids: [], inside: [] }); rows.push(groups.get(of.copy)); }
    groups.get(of.copy).ids.push(id);
    groups.get(of.copy).inside.push({ name, ids: [id] });
  }
  return rows;
}

export class PartList {
  /** onChoose(id, more), onLookAt(ids), onHide(ids, hide). nameOf(of): what a saved actuator is called. */
  constructor(host, scene, { onChoose, onLookAt, onHide, nameOf }) {
    Object.assign(this, { scene, onChoose, onLookAt, onHide, nameOf, text: '', open: new Set(), shown: '' });
    this.search = make('input', { type: 'search', placeholder: 'Find a part…', autocomplete: 'off', hidden: true });
    this.search.setAttribute('aria-label', 'Find a part');
    this.search.addEventListener('input', () => { this.text = this.search.value.toLowerCase(); this.fill(); });
    this.search.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') this.search.blur(); });
    this.rows = make('div', { className: 'part-list' });
    this.none = make('p', { className: 'note', textContent: 'No parts yet. Start with a box, or draw something.' });
    host.append(this.search, this.rows, this.none);
  }

  /** chosen: ids. Called after everything, so it only builds anew if something is different. */
  show(chosen) {
    const { parts } = this.scene;
    const state = JSON.stringify([[...parts].map(([id, p]) => [id, p.name, p.material, p.of?.copy, this.scene.shows(id)]), chosen]);
    if (state === this.shown) return;
    Object.assign(this, { shown: state, chosen: new Set(chosen) });
    this.search.hidden = parts.size < SEARCH_FROM;
    if (this.search.hidden) this.text = this.search.value = '';
    this.fill();
  }

  fill() {
    const { parts } = this.scene;
    const rows = rowsOf(new Map([...parts].map(([id, p]) => [id, { name: p.name, of: p.of && { copy: p.of.copy, name: this.nameOf(p.of) } }])));
    const fits = (row) => row.name.toLowerCase().includes(this.text);
    this.rows.replaceChildren(...rows.flatMap((row) => {
      const inside = (row.inside ?? []).filter((r) => fits(row) || fits(r));
      if (!fits(row) && !inside.length) return [];
      const key = row.ids[0];
      const open = this.open.has(key) || Boolean(this.text && !fits(row));
      return [this.row(row, { open, key }), ...(open ? inside.map((r) => this.row(r, { deep: true })) : [])];
    }));
    this.none.hidden = parts.size > 0;
  }

  row({ name, ids, inside }, { open, key, deep = false }) {
    const { scene } = this;
    const [id] = ids;
    const { picture, material } = scene.parts.get(id);
    const seen = ids.some((i) => scene.shows(i));
    const ball = make('i', { className: 'swatch' });
    if (inside) ball.classList.add('group');
    else if (picture.real || picture.magnet) ball.classList.add('real');
    else {
      const card = cardOf(material ?? USUAL);
      ball.style.setProperty('--is', material ? card.color : themeNow().part);
      if (card.shine) ball.classList.add('shine');
    }
    const choose = make('button', { type: 'button', className: 'name', title: 'Twice: go there', onclick: (e) => this.onChoose(id, e.shiftKey || e.ctrlKey || e.metaKey), ondblclick: () => this.onLookAt(ids) },
      ball, make('span', { textContent: name }), ...(inside ? [make('small', { textContent: `${ids.length} parts` })] : []));
    choose.setAttribute('aria-pressed', String(ids.some((i) => this.chosen.has(i))));
    // Light it up on the picture, to know which one it is
    choose.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && seen) scene.showTouched({ part: id }, true); });
    choose.addEventListener('pointerleave', () => scene.showTouched(null));
    const eye = make('button', { type: 'button', className: 'eye', innerHTML: seen ? EYE : SHUT, onclick: () => this.onHide(deep ? ids : wholes(scene.parts, ids), seen) });
    eye.setAttribute('aria-label', `${seen ? 'Hide' : 'Show'} ${name}`);
    const line = make('div', { className: 'part-row' });
    line.classList.toggle('gone', !seen);
    line.classList.toggle('deep', deep);
    if (inside) {
      const more = make('button', { type: 'button', className: 'more', textContent: open ? '▾' : '▸', onclick: () => { if (open) this.open.delete(key); else this.open.add(key); this.fill(); } });
      more.setAttribute('aria-label', `Parts inside ${name}`);
      more.setAttribute('aria-expanded', String(open));
      line.append(more);
    }
    line.append(choose, eye);
    return line;
  }
}
