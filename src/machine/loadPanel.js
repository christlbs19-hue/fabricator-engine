// loadPanel.js — the tab "Load": how hard every part works, the hardest first.
//
// Nothing is measured before this tab was opened once. After that it goes on in every tab.

import { colorAt, paintLegend } from '../stress/colors.js';
import { materialOf } from '../parts/materials.js';
import { fillChoice } from '../ui/choice.js';
import { Forces } from './forces.js';
import { OwnStress } from './ownStress.js';
import { stateOf, Strength } from './strength.js';

const EVERY = [0.004, 0.008]; // s between two measurements: while you look at them, and in the other tabs
const SETTLES = 0.3;   // s: at the start everything drops onto the floor a little. That doesn't count
const SORT = 1500;     // ms: the list may not jump around under your finger
const WRITE = 250;     // ms
const HOLDS = 8;       // so many lines about what must hold things together

const el = (id) => document.getElementById(id);
const make = (tag, more = {}) => Object.assign(document.createElement(tag), more);
export const share = (v) => (v > 0 && v < 0.005 ? 'under 1%' : v >= 10 ? 'over 10×' : `${Math.round(100 * v)}%`);
const mpa = (v) => (v < 0.1 ? 'Under 0.1' : v < 1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : String(Math.round(v)));

/** The own parts are shared out over a few workers: they don't need each other. */
function startWorkers(take) {
  const count = Math.min(3, Math.max(1, (navigator.hardwareConcurrency ?? 4) - 2));
  const workers = Array.from({ length: count }, () => {
    const w = new Worker(new URL('../stress/loadsWorker.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => take(data);
    return w;
  });
  const whose = new Map();
  return (message) => {
    if (!message.parts) { workers[whose.get(message.key)].postMessage(message); return; }
    whose.clear();
    message.parts.forEach(({ key }, i) => whose.set(key, i % count));
    workers.forEach((w, i) => w.postMessage({ ...message, parts: message.parts.filter((_, k) => k % count === i) }));
  };
}

export class LoadPanel {
  /** page: { scene, settings, save(), say(text) } */
  constructor(page) {
    this.page = page;
    this.on = false;
    this.rows = new Map(); // part id → its line in the list
    this.chosen = null;
    paintLegend(el('load-ramp'), el('load-over'));
    this.colors = 'load';
    fillChoice(el('load-colors'), 'load-colors-choice', [['load', 'Load'], ['where', 'Weak spots'], ['normal', 'Normal']], 'load', (v) => { this.colors = v; this.paint(); });
    fillChoice(el('load-finger'), 'load-finger-choice', [['0', 'Gentle'], ['5', '5 N'], ['20', '20 N'], ['100', '100 N']], String(page.settings.finger), (v) => {
      page.settings.finger = Number(v);
      page.save();
      if (this.sim) this.sim.fingerForce = page.settings.finger || null;
    });
    el('load-again').addEventListener('click', () => { this.again(); this.page.say('From now on it counts anew.'); });
  }

  /** The tab was opened. hidden: this tab needs the colours for something else. */
  open(name) {
    this.tab = name;
    if (name === 'tab-load' && !this.on) {
      this.on = true;
      this.own = new OwnStress(startWorkers((m) => { this.own.take(m); this.page.scene.dirty = true; }), (piece, surface) => this.page.scene.addStress(piece, surface));
      if (this.sim) this.measure();
    }
    if (this.chosen !== null && name !== 'tab-load') this.choose(null);
    this.paint();
    if (this.on) this.write(true);
  }

  /** A machine that was built (again). */
  show(sim, names) {
    Object.assign(this, { sim, names });
    if (this.on) this.measure();
  }

  measure() {
    const { sim } = this;
    this.forces = new Forces(sim);
    this.strength = new Strength(sim, this.forces);
    this.own.show(sim, this.forces);
    let since = 0;
    sim.after = (dt) => {
      since += dt;
      if (since < EVERY[this.tab === 'tab-load' ? 0 : 1] - 1e-9) return;
      const passed = since;
      since = 0;
      if (sim.time < SETTLES) return;
      this.forces.read();
      this.strength.sample(passed);
      this.own.sample(passed);
    };
    this.group();
    this.paint();
    this.list();
  }

  again() { if (this.on) { this.strength.again(); this.own.again(); this.sorted = 0; } }

  // ---- The list --------------------------------------------------------------------------------

  /** All checks, for each part. */
  group() {
    this.parts = new Map();
    const add = (part, check) => { if (!this.parts.has(part.id)) this.parts.set(part.id, { part, checks: [] }); this.parts.get(part.id).checks.push(check); };
    for (const c of this.strength.checks) add(c.part, c);
    for (const p of this.own.parts) {
      const { fails, name, limit, stiffness } = materialOf(p.part, this.sim.settings.materials);
      const most = limit / 1e6;
      add(p.part, {
        own: p, careful: 0.5, bad: 1, what: 'The part itself', get now() { return p.now; }, get most() { return p.most; },
        says: (v) => (v >= 1 ? `${fails}: ${mpa(p.mostPeak)} MPa is too much for ${name}, which takes ${mpa(most)}.` : `${mpa(p.mostPeak ?? 0)} MPa at most. ${name} takes ${mpa(most)}.`) + gives(p.mostPeak ?? 0, stiffness),
      });
    }
    this.forgotten = [...new Set(this.sim.record.parts.filter((p) => !this.parts.has(p.id)).map((p) => p.name))];
  }

  list() {
    this.rows = new Map([...this.parts.values()].map((entry) => {
      const row = make('div', { className: 'load' });
      const button = make('button', { type: 'button' });
      const [name, value, text] = [make('span', { textContent: this.names.get(entry.part.id) }), make('b'), make('small')];
      const bar = make('div', { className: 'bar' });
      const [filled, mark] = [make('i'), make('u')];
      bar.append(filled, mark);
      button.append(name, value, bar, text);
      const more = make('ul', { className: 'note', hidden: true });
      row.append(button, more);
      button.addEventListener('click', () => this.choose(this.chosen === entry.part.id ? null : entry.part.id));
      return [entry.part.id, { ...entry, row, button, value, text, filled, mark, more }];
    }));
    el('load-list').replaceChildren(...[...this.rows.values()].map((r) => r.row));
    el('load-none').hidden = this.rows.size > 0;
    el('load-forgotten').hidden = !this.forgotten.length;
    el('load-forgotten').textContent = `Not looked at: ${this.forgotten.join(', ')}.`;
    if (this.chosen !== null && !this.rows.has(this.chosen)) this.chosen = null;
    this.sorted = 0;
    this.write(true);
  }

  choose(id) {
    this.chosen = id;
    for (const [key, r] of this.rows) { r.button.setAttribute('aria-expanded', key === id); r.more.hidden = key !== id; }
    this.page.scene.pointAt(id);
    if (id !== null) this.write(true);
  }

  /** Someone tapped a part on the picture. */
  tapped(part) {
    if (!part || !this.rows.has(part.id)) { this.choose(null); return; }
    this.choose(part.id);
    this.rows.get(part.id).row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /** Several times per second, with every picture. */
  live(now = performance.now()) {
    if (!this.on || !this.sim) return;
    if (this.colored) {
      const done = this.own.picture();
      if (done) this.page.scene.colorStress(done.piece, done.values, this.colors === 'where' ? 1 / Math.max(1e-6, done.peak) : 1);
    }
    if (now - (this.wrote ?? 0) > WRITE) this.write();
  }

  write(all = false) {
    if (!this.on || !this.sim) return;
    this.wrote = performance.now();
    const worst = (r) => r.checks.reduce((a, b) => (b.most / b.bad > a.most / a.bad ? b : a));
    const rows = [...this.rows.values()];
    if (this.colored && this.colors === 'load') for (const r of rows) if (r.part.real) this.page.scene.tint(r.part.id, Math.max(...r.checks.map((c) => c.now / c.bad)));
    if (this.tab !== 'tab-load' && !all) return;
    for (const r of rows) {
      const c = worst(r);
      const busy = c.own && !this.own.ready(c.own);
      const wrong = c.own?.known.error;
      r.row.dataset.state = busy ? '' : stateOf(c, c.most);
      set(r.value, busy ? '' : share(c.most));
      set(r.text, wrong ? 'This shape can’t be worked out.' : busy ? 'Being worked out…' : `${c.about ? 'About: ' : ''}${c.says(c.most)}`);
      r.filled.style.transform = `scaleX(${busy ? 0 : Math.min(1, c.now)})`;
      r.mark.style.left = `${busy ? 0 : 100 * Math.min(1, c.most)}%`;
      r.order = busy ? -1 : c.most / c.bad;
      if (this.chosen === r.part.id) {
        const lines = r.checks.map((x) => `${x.what}: now ${share(x.now)}, at most ${share(x.most)}.${x === c ? '' : ` ${x.says(x.most)}`}`);
        while (r.more.children.length < lines.length) r.more.append(make('li'));
        lines.forEach((text, i) => set(r.more.children[i], text));
      }
    }
    if (this.wrote - this.sorted > SORT) {
      this.sorted = this.wrote;
      const wanted = [...rows].sort((a, b) => b.order - a.order);
      // Only if the order is clearly wrong: two parts that work as hard must not swap all the time
      const wrong = rows.some((r) => { const [i, k] = [wanted.indexOf(r), [...el('load-list').children].indexOf(r.row)]; return i !== k && Math.abs(wanted[k].order - r.order) > 0.02; });
      if (wrong) el('load-list').append(...wanted.map((r) => r.row));
    }
    this.summary(rows);
    this.holds();
  }

  summary(rows) {
    const [top] = [...rows].sort((a, b) => b.order - a.order);
    const { done, all } = this.own.progress;
    el('load-busy').hidden = done >= all;
    set(el('load-busy-text'), `Working out your own parts: ${done} of ${all}.`);
    el('load-busy-bar').style.transform = `scaleX(${all ? done / all : 0})`;
    const state = top ? top.row.dataset.state : '';
    const name = top && this.names.get(top.part.id);
    el('load-state').dataset.state = state;
    set(el('load-state'), !top ? 'Nothing here can be judged.' : state === 'bad' ? `${name}: too much!` : state === 'careful' ? `${name} comes close to its limit.` : 'All parts can take it.');
  }

  /** Places without a screw: what glue, or a screw, has to hold there. */
  holds() {
    const list = [...this.strength.unscrewed].sort((a, b) => b.most - a.most).slice(0, HOLDS).filter((u) => u.most > 0.05);
    el('load-holds-box').hidden = !list.length;
    const place = el('load-holds');
    while (place.children.length > list.length) place.lastChild.remove();
    while (place.children.length < list.length) { const row = make('div'); row.append(make('dt'), make('dd')); place.append(row); }
    list.forEach((u, i) => {
      set(place.children[i].children[0], `${this.names.get(u.a.id)} – ${this.names.get(u.b.id)}`);
      set(place.children[i].children[1], `${u.most < 10 ? u.most.toFixed(1) : Math.round(u.most)} N`);
    });
  }

  // ---- The picture -------------------------------------------------------------------------------

  get colored() { return this.on && this.tab !== 'tab-joints' && this.colors !== 'normal'; }

  paint() {
    const { scene } = this.page;
    el('load-legend').hidden = !this.colored;
    // Weak spots: every part has its own scale, so red (too much) means nothing there
    const where = this.colors === 'where';
    el('load-over').hidden = where;
    ['load-least', 'load-half', 'load-full'].forEach((id, i) => { el(id).textContent = (where ? ['least', '', 'most, in that part'] : ['rests', 'half', 'its limit'])[i]; });
    el('load-legend').classList.toggle('to-the-end', where);
    el('load-where').hidden = !where;
    scene.showLoad(this.colored, colorAt);
    if (this.colored && this.sim) for (const _ of this.own.parts) this.live();
  }
}

const set = (place, text) => { if (place.textContent !== text) place.textContent = text; };

/** Soft materials give way long before they tear. The simulation moves them as if they were hard, so say how much. mpa, Pa. */
function gives(mostPeak, stiffness) {
  const share = (mostPeak * 1e6) / stiffness;
  return share < 0.02 ? '' : ` In reality it gives way there, by ${share > 0.5 ? 'more than half' : `about ${Math.round(100 * share)}%`}.`;
}
