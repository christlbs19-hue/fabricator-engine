// materialPicker.js — the library of materials: search, sort, compare, choose. On the Model and the Machine page.
//
// A tap on a material counts at once: the part changes its colour and weight, and Undo brings the old one back.

import { cardOf, cleanMaterial, GROUPS, LIMITS, MATERIALS, numbersOf } from '../parts/materials.js';
import { floorOf, gripOf, bounceOf } from '../parts/touch.js';
import { weightText } from '../model/range.js';
import { numberField } from './numberField.js';

const MINE = 'fabricator-materials';
const SORTS = [['group', 'By kind'], ['light', 'Lightest'], ['strong', 'Strongest'], ['tough', 'Strong for its weight'], ['stiff', 'Stiffest'], ['soft', 'Softest'], ['grip', 'Most grip'], ['slide', 'Slides best'], ['bounce', 'Bounciest'], ['hot', 'Takes most heat']];
const ORDER = { light: (m) => m.density, strong: (m) => -m.limit, tough: (m) => -m.limit / m.density, stiff: (m) => -m.stiffness, soft: (m) => m.stiffness, grip: (m) => -m.grip, slide: (m) => m.grip, bounce: (m) => -m.bounce, hot: (m) => -m.hot };

const make = (tag, more = {}, ...children) => { const e = Object.assign(document.createElement(tag), more); e.append(...children); return e; };
const short = (v) => (v >= 100 ? Math.round(v).toLocaleString('en') : String(Number(v.toPrecision(2))));
const mpa = (v) => `${short(v / 1e6)} MPa`;
const stiffText = (v) => (v >= 1e9 ? `${short(v / 1e9)} GPa` : mpa(v));
const WOOD = floorOf('wood');
const percent = (v) => `${Math.round(100 * v)}%`;
/** What this sorting is about, for the small line of each row. */
const SAYS = {
  light: (m) => `${short(m.density / 1000)} g/cm³`, strong: (m) => `takes ${mpa(m.limit)}`, tough: (m) => `takes ${mpa(m.limit)} at ${short(m.density / 1000)} g/cm³`, stiff: (m) => stiffText(m.stiffness), soft: (m) => stiffText(m.stiffness),
  grip: (m) => `grip on wood about ${gripOf(m, WOOD).toFixed(2)}`, slide: (m) => `grip on wood about ${gripOf(m, WOOD).toFixed(2)}`, bounce: (m) => `on a hard floor about ${percent(m.bounce ** 2)} of the height`, hot: (m) => `up to ${m.hot} °C`,
};
const WORDS = { iron: 'magnetic magnet pulls iron', conducts: 'conducts electricity electric', clear: 'clear transparent see through', shine: 'metal' };

/** Your own materials, newest first. */
export function keptMaterials() {
  try { return JSON.parse(localStorage.getItem(MINE) ?? '[]').map(cleanMaterial).filter((m) => m && typeof m === 'object'); } catch { return []; }
}
const keep = (list) => { try { localStorage.setItem(MINE, JSON.stringify(list.slice(0, 50))); } catch { /* private window: the part still has it */ } };

const swatch = (card) => {
  const ball = make('i', { className: 'swatch' });
  ball.style.setProperty('--is', card.color);
  if (card.shine) ball.classList.add('shine');
  if (card.clear) ball.classList.add('clear');
  return ball;
};

export function findMaterials(text, group, sort = 'group') {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const said = (m) => `${m.name} ${GROUPS[m.group]} ${m.note ?? ''} ${Object.keys(WORDS).filter((k) => m[k]).map((k) => WORDS[k]).join(' ')}`.toLowerCase();
  const found = Object.values(MATERIALS).filter((m) => (!group || m.group === group) && words.every((w) => said(m).includes(w)));
  if (ORDER[sort]) return found.sort((a, b) => ORDER[sort](a) - ORDER[sort](b));
  // Real rubber before "rubbery", and both before what only mentions it
  const fits = (m) => words.reduce((sum, w) => sum + (m.name.toLowerCase().split(/[^a-z0-9.+]+/).includes(w) ? 4 : m.name.toLowerCase().includes(w) ? 2 : GROUPS[m.group].toLowerCase().includes(w) ? 1 : 0), 0);
  return words.length ? found.sort((a, b) => fits(b) - fits(a)) : found;
}

export class MaterialPicker {
  /** host: an empty element. onPick(material): an id or your own numbers. onClose(): only if it has a Close button. */
  constructor(host, { onPick, onClose }) {
    Object.assign(this, { host, onPick, group: null, sort: 'group', text: '', now: 'pla', tapped: null, volume: 0, open: false });
    host.classList.add('materials');
    this.title = make('h2', { textContent: 'Material' });
    const close = make('button', { type: 'button', textContent: 'Close', className: 'close', onclick: () => onClose() });
    this.about = make('p', { className: 'note' });
    this.facts = make('div', { className: 'material-now' });
    this.form = make('div', { className: 'inputs', hidden: true });
    this.search = make('input', { type: 'search', placeholder: 'steel, clear…', autocomplete: 'off' });
    this.search.setAttribute('aria-label', 'Search materials');
    this.search.addEventListener('input', () => { this.text = this.search.value; this.list(); });
    this.search.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') onClose ? onClose() : this.search.blur(); });
    this.groups = make('div', { className: 'chips', role: 'group' });
    this.groups.setAttribute('aria-label', 'Kinds');
    this.sorting = make('select', { onchange: () => { this.sort = this.sorting.value; this.list(); } }, ...SORTS.map(([id, name]) => new Option(name, id)));
    this.sorting.setAttribute('aria-label', 'What comes first');
    this.rows = make('div', { className: 'material-list' });
    this.none = make('p', { className: 'note', textContent: 'Nothing found. Try a simpler word, or “All”.', hidden: true });
    host.replaceChildren(make('div', { className: 'beside' }, this.title, ...(onClose ? [close] : [])), this.about,
      make('div', { className: 'seek' }, this.search, this.sorting), this.groups, this.rows, this.none,
      make('p', { className: 'note' }, 'Typical values, on the careful side. One brand differs from the next by 10–30%. Grip and bounce are estimates.'));
  }

  /** title, note: what it is for. now: its material. volume: in mm³, to show what it would weigh. mixed: several have different ones. */
  show({ title, note = '', now, volume, mixed = false }) {
    const fresh = !this.open;
    Object.assign(this, { open: true, now, volume, mixed });
    this.title.textContent = title;
    this.about.textContent = note;
    this.about.hidden = !note;
    this.form.hidden = true;
    this.host.hidden = false;
    if (fresh) { this.search.value = this.text = ''; this.group = null; }
    if (fresh || !this.same(now, this.tapped)) this.tapped = null;
    this.showFacts();
    this.list();
  }

  hide() { this.open = false; this.host.hidden = true; }

  same(a, b) { return JSON.stringify(cleanMaterial(a)) === JSON.stringify(cleanMaterial(b)); }

  /** row: what was tapped. It stays under the finger, though the facts open there and close somewhere else. */
  pick(material, row) {
    const panel = this.host.closest('.panel');
    const was = row?.getBoundingClientRect().top;
    Object.assign(this, { now: material, tapped: material, mixed: false });
    this.form.hidden = true;
    this.onPick(material);
    this.showFacts();
    this.list();
    if (row && panel) panel.scrollTop += this.facts.getBoundingClientRect().top - was;
    else this.facts.scrollIntoView({ block: 'nearest' });
  }

  /** The chosen one: five bars to compare, and the facts. */
  showFacts() {
    const m = cardOf(this.now);
    if (this.mixed) { this.facts.replaceChildren(make('p', { textContent: 'These parts are made of different materials. What you tap now counts for all of them.' })); return; }
    const all = Object.values(MATERIALS);
    const share = (value, get) => { const list = all.map(get); const [low, high] = [Math.min(...list), Math.max(...list)].map(Math.log); return 0.03 + 0.97 * Math.min(1, Math.max(0, (Math.log(value) - low) / (high - low))); };
    const bar = (name, value, filled) => {
      const line = make('div', { className: 'bar' }, make('i'));
      line.firstChild.style.width = percent(filled);
      return [make('dt', { textContent: name }), make('dd', {}, make('b', { textContent: value }), line)];
    };
    const facts = [
      `${m.fails.replace('Is crushed', 'Gets crushed')} above that.`, `Hardness: ${m.hardness}.`, `Keeps its shape up to about ${m.hot} °C.`,
      m.iron ? 'Magnets pull it.' : '', m.conducts ? 'Carries electricity.' : 'Insulates.', m.note ?? '',
    ].filter(Boolean).join(' ');
    this.facts.replaceChildren(
      make('p', { className: 'material-name' }, swatch(m), make('b', { textContent: m.name }), make('button', { type: 'button', textContent: 'Change numbers', onclick: () => this.openForm() })),
      make('dl', {},
        ...bar(this.volume ? 'Weight' : 'Density', this.volume ? weightText(this.volume * 1e-6 * m.density) : `${short(m.density / 1000)} g/cm³`, share(m.density, (o) => o.density)),
        ...bar('Takes', mpa(m.limit), share(m.limit, (o) => o.limit)), ...bar('Stiff', stiffText(m.stiffness), share(m.stiffness, (o) => o.stiffness)),
        ...bar('Grip on wood', gripOf(m, WOOD).toFixed(2), Math.min(1, gripOf(m, WOOD))), ...bar('Jumps back', percent(bounceOf(m, WOOD) ** 2), m.bounce ** 2)),
      make('p', { className: 'note', textContent: facts }));
  }

  // ---- The list --------------------------------------------------------------------------------

  list() {
    const mine = keptMaterials();
    this.groups.replaceChildren(...[[null, 'All'], ...(mine.length ? [['mine', 'My own']] : []), ...Object.entries(GROUPS)].map(([group, name]) => {
      const b = make('button', { type: 'button', textContent: name, onclick: () => { this.group = group; this.list(); } });
      b.setAttribute('aria-pressed', String(this.group === group));
      return b;
    }));
    const words = this.text.toLowerCase().split(/\s+/).filter(Boolean);
    const own = !this.group || this.group === 'mine' ? mine.filter((m) => words.every((w) => m.name.toLowerCase().includes(w))) : [];
    const found = this.group === 'mine' ? [] : findMaterials(this.text, this.group, this.sort);
    const rows = [];
    let kind = null;
    for (const m of own) rows.push(this.row(m));
    for (const m of found) {
      if (this.sort === 'group' && !this.group && !words.length && m.group !== kind) rows.push(make('h3', { textContent: GROUPS[kind = m.group] }));
      rows.push(this.row(m.id));
    }
    // The facts: where you tapped. If you didn't yet, at the top
    const at = this.tapped === null || this.mixed ? -1 : rows.findIndex((r) => (r.matches('.mine') ? r.firstChild : r).getAttribute('aria-pressed') === 'true');
    if (at < 0) rows.unshift(this.facts, this.form);
    else rows.splice(at, 1, this.facts, this.form);
    this.rows.replaceChildren(...rows);
    this.none.hidden = rows.length > 2;
  }

  row(material) {
    const m = cardOf(material);
    const says = SAYS[this.sort]?.(m) ?? `${this.volume ? weightText(this.volume * 1e-6 * m.density) : SAYS.light(m)}, ${SAYS.strong(m)}`;
    const b = make('button', { type: 'button', onclick: (e) => this.pick(material, e.currentTarget) }, swatch(m), make('span', { textContent: m.name }), make('small', { textContent: says }));
    b.setAttribute('aria-pressed', String(!this.mixed && this.same(this.now, material)));
    if (typeof material === 'string') { b.dataset.id = material; return b; }
    const bin = make('button', { type: 'button', textContent: '✕', onclick: () => { keep(keptMaterials().filter((k) => k.name !== material.name)); this.list(); } });
    bin.setAttribute('aria-label', `Take ${m.name} out of the list`);
    return make('div', { className: 'mine' }, b, bin);
  }

  // ---- Your own numbers ------------------------------------------------------------------------

  openForm() {
    const card = cardOf(this.now);
    const like = card.own?.like ?? card.id;
    const values = { name: card.own?.name ?? `My ${card.name}`.slice(0, 40), like, ...numbersOf(card) };
    const name = make('input', { type: 'text', maxLength: 40, value: values.name, autocomplete: 'off' });
    name.addEventListener('input', () => { values.name = name.value; });
    name.addEventListener('keydown', (e) => e.stopPropagation());
    const field = (key, label, unit, { times = 1, step }) => numberField({
      label, unit, id: `material ${key}`, value: values[key] * times, min: LIMITS[key][0] * times, max: LIMITS[key][1] * times, step, onChange: (v) => { values[key] = v / times; },
    }).element;
    const size = (v) => 10 ** Math.floor(Math.log10(v) - 0.3);
    const soft = values.stiffness < 1; // rubber in GPa would be 0.002
    this.form.replaceChildren(
      make('p', { className: 'note', textContent: 'Your datasheet says something else? Type its numbers. The library keeps its own.' }),
      make('label', { className: 'name' }, 'Name ', name),
      field('density', 'Density', 'g/cm³', { times: 0.001, step: 0.1 }), field('limit', 'Takes', 'MPa', { step: size(values.limit) }),
      field('stiffness', 'Stiffness', soft ? 'MPa' : 'GPa', soft ? { times: 1000, step: size(values.stiffness * 1000) } : { step: size(values.stiffness) }),
      field('grip', 'Grip against itself', '', { step: 0.05 }), field('bounce', 'Keeps of its speed', '%', { times: 100, step: 5 }),
      make('div', { className: 'toolbar' },
        make('button', { type: 'button', className: 'primary', textContent: 'Use it', onclick: () => {
          const own = cleanMaterial(values);
          keep([own, ...keptMaterials().filter((k) => k.name !== own.name)]);
          this.pick(own);
        } }),
        make('button', { type: 'button', textContent: 'Never mind', onclick: () => { this.form.hidden = true; } })));
    this.form.hidden = false;
    this.form.scrollIntoView({ block: 'nearest' });
  }
}
