// realPanel.js — "Real parts" on the Model page: the list to choose from, the facts of a
// chosen part, and what you have to buy.

import { materialOf } from '../parts/materials.js';
import { findParts, findSized, GROUPS, hasPicture, looksLike, partOf, SIZED_CHOICES, sizedKind, SOURCES } from '../library/catalogue.js';
import { actuatorSpec, familyOf, keptSpecs, motorSpec, specOf } from '../library/own.js';
import { keepPart } from './storage.js';
import { factsOf, weightOf } from '../library/facts.js';
import { svgOf } from '../ui/icons.js';
import { findReady } from '../library/readyMade.js';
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
  /**
   * onPick(id): a part, or the kind of a sized part, was chosen. onClose(): the list goes away.
   * onMake(): make a motor. onKit(values): make an actuator, starting with these numbers. onChange(id): change this own one. say(text): a short message.
   * onKnow(recipes): these exist now. onForget(id): out of the list.
   */
  constructor({ onPick, onClose, onMake, onKit, onChange, onKnow, onForget, say }) {
    this.open = false;
    this.group = null;
    this.only = null; // ids of the only parts to show, or null for all
    Object.assign(this, { onPick, onMake, onKit, onChange, onKnow, onForget, say });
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
    const mine = this.showMine(text);
    el('library-none').hidden = found.length + mine > 0;
  }

  /** "My own": make one, use one, change it, keep it as a file. Gives how many there are. */
  showMine(text) {
    this.sure = null; // the own one whose bin was tapped once
    const place = el('library-mine');
    place.hidden = Boolean(this.only) || ![null, 'motors'].includes(this.group);
    if (place.hidden) return 0;
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    const all = keptSpecs();
    const fits = all.filter(({ id }) => { const { name, words: more } = partOf(id); return words.every((w) => `${name} ${more}`.toLowerCase().includes(w)); });
    const small = (icon, label, action) => {
      const button = make('button', { type: 'button', title: label, onclick: action });
      button.setAttribute('aria-label', label);
      button.innerHTML = svgOf(icon); // our own drawing
      return button;
    };
    const rows = fits.map(({ id, name }) => make('div', { className: 'mine' },
      make('button', { type: 'button', className: 'use', onclick: () => this.onPick(id) },
        partOf(id).picture ? make('img', { src: partOf(id).picture, alt: '', width: 40, height: 40 }) : hasPicture(partOf(id)) ? make('img', { src: pictureOf(looksLike(id)), alt: '', width: 40, height: 40 }) : make('i', { innerHTML: svgOf('servo') }), make('span', { textContent: name })),
      small('tune', `Change ${name}`, () => this.onChange(id)),
      small('save', `Save ${name} as a file`, () => saveOwn(id)),
      small('bin', `Delete ${name}`, () => {
        if (this.sure !== id) { this.sure = id; return this.say(`Tap the bin once more to delete “${name}”. Machines that use it keep it.`); }
        this.onForget(id);
        this.list();
        this.say(`“${name}” is out of the list.`);
      })));
    const new_ = make('button', { type: 'button', id: 'make-motor', onclick: () => this.onMake() });
    new_.innerHTML = `${svgOf('plus')}<span>Make a motor</span>`;
    const kit = make('button', { type: 'button', id: 'make-actuator', onclick: () => this.onKit({}) });
    kit.innerHTML = `${svgOf('gear')}<span>Make an actuator</span>`;
    const ready = findReady(text).map(({ id, name, kit: values }) => make('button', { type: 'button', onclick: () => this.onKit({ ...values, name }) },
      make('img', { src: `./library/${id}.webp`, alt: '', loading: 'lazy', width: 64, height: 64 }), make('span', { textContent: name })));
    const hint = make('p', { className: 'note', textContent: all.some((s) => s.parts) ? '' : 'You can also build an actuator out of parts: a motor, gears, a housing. Choose them and press “Save actuator”.', id: 'own-hint' });
    hint.hidden = !hint.textContent;
    const file = make('input', { type: 'file', accept: '.json,application/json', hidden: true, id: 'own-file' });
    file.addEventListener('change', () => this.openOwn(file.files[0]));
    const open = make('button', { type: 'button', onclick: () => file.click() });
    open.innerHTML = `${svgOf('open')}<span>Open a file</span>`;
    place.replaceChildren(make('h3', { textContent: 'My own' }), ...rows, make('div', { className: 'toolbar' }, kit, new_, open, file), hint,
      ...(ready.length ? [make('h3', { textContent: 'Ready-made actuators' }), make('div', { className: 'tiles' }, ...ready)] : []));
    return fits.length + ready.length;
  }

  async openOwn(file) {
    try {
      const data = JSON.parse(await file.text());
      if (data.fabricator !== 'part' || !Array.isArray(data.own) || !data.own.length) throw new Error('no');
      const specs = data.own.map((own) => (own.parts ? actuatorSpec(own) : motorSpec(own.name, own.form)));
      // An actuator names its motors by their id, which can be of an older version of this page
      await this.onKnow(specs.map((spec, i) => ({ ...spec, id: /^mine-[a-z0-9]{1,30}$/.test(data.own[i].id) ? data.own[i].id : spec.id })));
      const main = specOf(data.own.at(-1).id) ?? specs.at(-1);
      if (main.parts?.some((p) => p.real && !partOf(p.real))) throw new Error('unknown part');
      await keepPart(main);
      this.list();
      this.say(`“${main.name}” is in your list now.`);
    } catch { this.say('This is not a file of an own part.'); }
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
    const maker = card.mine && card.from === 'own' ? '' : card.from === 'own' ? '3D shape: drawn for this project.' : `3D model: ${card.by}, ${source.name}, ${source.licence}. Made lighter${card.from === 'adafruit' ? '' : ' and coloured'} here.`;
    el('real-unsure').textContent = [...(card.warnings ?? []), card.unsure, maker].filter(Boolean).join(' ');
    el('real-size').hidden = !sizedKind(id);
  }

  /** parts: [{ name, real, volume, magnet, min, max }] of the whole model. */
  showShopping(parts) {
    const real = parts.filter((p) => p.real).map((p) => partOf(p.real));
    const magnets = parts.filter((p) => p.magnet).map(magnetRow);
    el('shopping').hidden = !real.length && !magnets.length;
    if (!real.length && !magnets.length) return;
    const made = new Map(); // material → grams
    for (const p of parts) if (!p.real && !p.magnet) { const m = materialOf(p); made.set(m.name, (made.get(m.name) ?? 0) + p.volume * 1e-6 * m.density); }
    const own = [...made.values()].reduce((a, b) => a + b, 0);
    const rows = [...new Set(real)].map((card) => ({ card, count: real.filter((c) => c === card).length }))
      .sort((a, b) => a.card.name.localeCompare(b.card.name));
    const bought = rows.reduce((sum, { card, count }) => sum + count * weightOf(card), 0) + magnets.reduce((sum, m) => sum + m.weight, 0);
    el('shopping-list').replaceChildren(...rows.flatMap(({ card, count }) => [
      make('dt', { textContent: `${count} × ${card.name}${card.print ? ' (print it)' : ''}` }), make('dd', { textContent: grams(count * weightOf(card)) }),
    ]), ...magnets.flatMap((m) => [make('dt', { textContent: `1 × ${m.text}` }), make('dd', { textContent: grams(m.weight) })]));
    el('shopping-total').textContent = `Together ${grams(bought)}${own > 0.05 ? `, and your own parts, solid: ${[...made].map(([name, g]) => `${grams(g)} ${name}`).join(', ')}. All of it: ${grams(bought + own)}` : ''}.`;
    const cell = (v) => `"${String(v).replaceAll('"', '""')}"`;
    this.csv = [['Number', 'Part', 'Grams each', 'Shop number (Adafruit)', 'Note'], ...rows.map(({ card, count }) => [count, card.name, weightOf(card).toFixed(1), card.product ?? '', card.print ? 'print it' : '']), ...magnets.map((m) => [1, m.text, m.weight.toFixed(1), '', 'your own shape'])]
      .map((row) => row.map(cell).join(',')).join('\r\n');
  }
}

/** A shape of your own that is a magnet or iron: that has to be bought or made too. */
function magnetRow({ name, magnet, min, max, volume }) {
  const size = max.map((v, i) => Math.round(100 * (v - min[i])) / 100).join(' × ');
  return { text: `${magnet.kind === 'iron' ? 'Iron' : `Magnet N${magnet.grade}`}, ${size} mm (${name})`, weight: volume * 1e-6 * materialOf({ magnet }).density };
}

/** An own part as a file, for another device or somebody else. */
function saveOwn(id) {
  const spec = specOf(id);
  const file = `${spec.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'part'}.part.json`;
  saveFile(new Blob([JSON.stringify({ fabricator: 'part', version: 1, own: familyOf(spec) })], { type: 'application/json' }), file);
}
