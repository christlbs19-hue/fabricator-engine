// realPanel.js — "Real parts" on the Model page: the list to choose from, the facts of a
// chosen part, and what you have to buy.

import { MATERIALS } from '../parts/materials.js';
import { findParts, findSized, GROUPS, partOf, SIZED_CHOICES, sizedKind, SOURCES } from '../library/catalogue.js';
import { factsOf, weightOf } from '../library/facts.js';
import { saveFile } from '../ui/saveFile.js';

const el = (id) => document.getElementById(id);
const make = (tag, more, ...children) => {
  const element = Object.assign(document.createElement(tag), more);
  element.append(...children);
  return element;
};
const pictureOf = (id) => `./library/${sizedKind(id)?.kind ?? id}.webp`;
const grams = (g) => (g >= 1000 ? `${(g / 1000).toFixed(2)} kg` : `${g < 10 ? g.toFixed(1) : g.toFixed(0)} g`);

export class RealPanel {
  /** onPick(id): a part, or the kind of a sized part, was chosen. onClose(): the list goes away. */
  constructor({ onPick, onClose }) {
    this.open = false;
    this.group = null;
    this.only = null; // ids of the only parts to show, or null for all
    this.onPick = onPick;
    el('library-close').addEventListener('click', () => { this.show(false); onClose(); });
    el('library-text').addEventListener('input', () => this.list());
    el('library-text').addEventListener('keydown', (e) => {
      e.stopPropagation(); // the page has its own meaning for Enter and Escape
      if (e.key === 'Escape') el('library-close').click();
    });
    el('library-groups').append(...[[null, 'All'], ...Object.entries(GROUPS)].map(([group, name]) => {
      const button = make('button', { type: 'button', textContent: name, onclick: () => { this.group = group; this.list(); } });
      button.dataset.group = group ?? '';
      return button;
    }));
    el('shopping-save').addEventListener('click', () => saveFile(new Blob([this.csv], { type: 'text/csv' }), 'parts-to-buy.csv'));
  }

  /** only: { title, ids } to offer just these. */
  show(open, only = null) {
    this.open = open;
    this.only = only;
    el('library-title').textContent = only?.title ?? 'Real parts';
    el('library-text').hidden = el('library-groups').hidden = Boolean(only);
    el('library').hidden = !open;
    if (!open) return;
    el('library-text').value = '';
    this.list();
  }

  list() {
    for (const button of el('library-groups').children) button.setAttribute('aria-pressed', String(button.dataset.group === (this.group ?? '')));
    const text = el('library-text').value;
    const item = (id, name) => {
      const button = make('button', { type: 'button', onclick: () => this.onPick(id) },
        make('img', { src: pictureOf(id), alt: '', loading: 'lazy', width: 64, height: 64 }), make('span', { textContent: name }));
      return button;
    };
    const found = this.only ? this.only.ids.map((id) => item(id, partOf(id).name)) : [
      ...findSized(text, this.group).map((kind) => item(kind, SIZED_CHOICES[kind].name)),
      ...findParts(text, this.group).map((p) => item(p.id, p.name)),
    ];
    el('library-list').replaceChildren(...found);
    el('library-none').hidden = found.length > 0;
  }

  /** The facts of the one real part that is chosen, or null. */
  showInfo(id) {
    el('real-info').hidden = !id;
    if (!id) return;
    const card = partOf(id);
    el('real-name').textContent = card.name;
    el('real-about').textContent = card.about;
    el('real-facts').replaceChildren(...factsOf(card).flatMap(([name, value]) => [make('dt', { textContent: name }), make('dd', { textContent: value })]));
    const source = SOURCES[card.from];
    const maker = card.from === 'own' ? '3D shape: drawn for this project.' : `3D model: ${card.by}, ${source.name}, ${source.licence}. Made lighter${card.from === 'adafruit' ? '' : ' and coloured'} here.`;
    el('real-unsure').textContent = [card.unsure, maker].filter(Boolean).join(' ');
    el('real-size').hidden = !sizedKind(id);
  }

  /** parts: [{ real, volume }] of the whole model. */
  showShopping(parts) {
    const real = parts.filter((p) => p.real).map((p) => partOf(p.real));
    el('shopping').hidden = !real.length;
    if (!real.length) return;
    const own = parts.filter((p) => !p.real).reduce((sum, p) => sum + p.volume, 0) * 1e-6 * MATERIALS.pla.density;
    const rows = [...new Set(real)].map((card) => ({ card, count: real.filter((c) => c === card).length }))
      .sort((a, b) => a.card.name.localeCompare(b.card.name));
    const bought = rows.reduce((sum, { card, count }) => sum + count * weightOf(card), 0);
    el('shopping-list').replaceChildren(...rows.flatMap(({ card, count }) => [
      make('dt', { textContent: `${count} × ${card.name}${card.print ? ' (print it)' : ''}` }), make('dd', { textContent: grams(count * weightOf(card)) }),
    ]));
    el('shopping-total').textContent = `Together ${grams(bought)}${own > 0.05 ? `, and ${grams(own)} of your own parts in PLA, printed solid: ${grams(bought + own)}` : ''}.`;
    const cell = (v) => `"${String(v).replaceAll('"', '""')}"`;
    this.csv = [['Number', 'Part', 'Grams each', 'Shop number (Adafruit)', 'Note'], ...rows.map(({ card, count }) => [count, card.name, weightOf(card).toFixed(1), card.product ?? '', card.print ? 'print it' : ''])]
      .map((row) => row.map(cell).join(',')).join('\r\n');
  }
}
