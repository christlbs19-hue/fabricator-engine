// benchPanel.js — "Measure and compare" on the Move tab: versions of a magnet drive side by side, the
// search for the best rhythm, and graphs while it runs. The measuring itself is in measure.js.

import { Scope } from '../circuit/scope.js';
import { write } from '../circuit/values.js';
import { fillChoice } from '../ui/choice.js';
import { crawlerOf } from './crawl.js';
import { GOALS, measuring, searching, swapped } from './measure.js';

const MOST = 3;        // versions next to each other: more don't fit on a phone
const WORK = 14;       // ms of calculating per picture
const COLORS = ['#5b9dff', '#e0823d', '#2fb58a']; // one for each place in the row; checked for colour blindness
const ROUNDS = 3;      // in the graphs
const el = (id) => document.getElementById(id);
const tag = (name, more = {}, ...inside) => { const e = Object.assign(document.createElement(name), more); e.append(...inside); return e; };
const svg = (name, set) => { const e = document.createElementNS('http://www.w3.org/2000/svg', name); for (const [k, v] of Object.entries(set)) e.setAttribute(k, v); return e; };
const mm = (v) => { const n = v * 1000; return `${n < 0.095 ? n.toFixed(2) : n < 9.95 ? n.toFixed(1) : Math.round(n)} mm`; };
/** Forces so small that they only confuse are not written out. */
const newton = (v) => (v < 1e-4 ? 'nearly 0' : write(v, 'N', 2));
const percent = (v) => `${Math.round(100 * v)}%`;
const KINDS = { magnet: 'Magnet', iron: 'Iron' };

/** The lines of the table: [name, text, number of which more (1) or less (−1) is better, or 0]. */
const LINES = [
  ['Goes to and fro', (r) => mm(r.far), (r) => r.far, 1],
  ['At most', (r) => (r.fast < 1e-3 ? 'nearly 0' : write(r.fast, 'm/s', 2)), (r) => r.fast, 1],
  ['Strongest push', (r) => newton(r.most), (r) => r.most, 1],
  ['Push, on average', (r) => newton(r.mean), (r) => r.mean, 1],
  ['Shakes with about', (r) => newton(r.shake), (r) => r.shake, 1],
  ['Turns a shaft', (r) => `${Math.abs(r.spin).toFixed(2)} times/s`, (r) => Math.abs(r.spin), 1],
  ['Crawls', (r) => `${(Math.abs(r.crawl ?? 0) * 1000).toFixed(1)} mm/s`, (r) => Math.abs(r.crawl ?? 0), 1],
  ['Current in a coil', (r) => write(Math.max(...r.coils.map((c) => c.amps)), 'A', 2), (r) => Math.max(...r.coils.map((c) => c.amps)), -1],
  ['Power, all coils', (r) => write(r.watts, 'W', 2), (r) => r.watts, -1],
  ['Heat', (r) => `${percent(r.hot)}${r.hot > 1.02 ? ', too hot' : ''}`, (r) => r.hot, -1],
];

export class BenchPanel {
  /** page: { settings, save(), mujoco(), pause(yes), used(): the sliders have new values } */
  constructor(page) {
    this.page = page;
    this.job = 0; // counts up: a job that is not the newest stops
    this.goal = 'far';
    el('measure').addEventListener('click', () => this.measure(false));
    el('measure-twin').addEventListener('click', () => this.measure(true));
    el('search').addEventListener('click', () => this.search());
    el('bench-stop').addEventListener('click', () => this.stop());
    el('see-graphs').addEventListener('click', () => { this.graphs = !this.graphs; this.showGraphs(); });
    this.place = new Scope(el('graph-place'), { unit: 'm', least: 1e-4 });
    this.force = new Scope(el('graph-force'), { unit: 'N', least: 1e-4 });
    this.amps = new Scope(el('graph-amps'), { unit: 'A', least: 1e-3 });
    this.place.toggle('x');
    this.force.toggle('f');
    const picture = el('round-picture');
    const move = (e) => { this.pointer = (e.clientX - picture.getBoundingClientRect().left); this.drawRound(); };
    for (const event of ['pointermove', 'pointerdown']) picture.addEventListener(event, move);
    picture.addEventListener('pointerleave', () => { this.pointer = null; this.drawRound(); });
    new ResizeObserver(() => this.drawRound()).observe(picture);
  }

  get versions() { return this.page.settings.measured; }

  /** Call after the machine was built. */
  show(sim, names) {
    this.stop();
    Object.assign(this, { sim, names });
    const able = Boolean(sim.magnets?.rhythm);
    el('bench').hidden = !able;
    if (!able) return;
    this.slider = sim.magnets.sliders.find((s) => s.thing) ?? null;
    this.twin = swapped(sim);
    el('measure-twin').hidden = !this.twin;
    if (this.twin) el('twin-name').textContent = this.slider.thing.kind === 'magnet' ? 'The same with iron in the middle' : 'The same with a magnet in the middle';
    const turns = sim.joints.some((j) => j.joint.kind === 'turns' && !j.motor);
    const goals = Object.entries(GOALS).filter(([key]) => (key !== 'spin' || turns) && (key !== 'crawl' || crawlerOf(sim)));
    if (!goals.some(([key]) => key === this.goal)) this.goal = 'far';
    if (turns && !this.asked) this.goal = 'spin';
    if (this.page.settings.rhythm.how === 'crawl' && !this.asked && crawlerOf(sim)) this.goal = 'crawl';
    el('goal').replaceChildren();
    fillChoice(el('goal'), 'goal-choice', goals.map(([key, { name }]) => [key, name]), this.goal, (v) => { this.goal = v; this.asked = true; el('goal-about').textContent = GOALS[v].about; });
    el('goal-about').textContent = GOALS[this.goal].about;
    el('bench-said').hidden = true;
    const { coils } = sim.magnets;
    this.amps.probes = [];
    coils.slice(0, 4).forEach((c) => this.amps.toggle(String(c.id)));
    el('graph-coils').replaceChildren(...coils.slice(0, 4).map((c, i) => tag('li', {}, tag('i', { style: `background:${['#5b9dff', '#e0823d', '#2fb58a', '#bd72d0'][i]}` }), names.get(c.id))));
    this.showVersions();
    this.showGraphs();
  }

  // ---- Measuring --------------------------------------------------------------------------------

  /** Runs a generator of measure.js, a little in every picture. Returns its answer, or null if it was stopped. */
  async work(job, doing) {
    const mine = ++this.job;
    el('bench-doing').textContent = doing;
    el('bench-busy').hidden = false;
    el('bench-said').hidden = true;
    for (const id of ['measure', 'measure-twin', 'search']) el(id).disabled = true;
    this.page.pause(true);
    try {
      for (;;) {
        await new Promise((next) => { setTimeout(next, 0); });
        if (mine !== this.job) { job.return(); return null; }
        const until = performance.now() + WORK;
        let step;
        do step = job.next(); while (!step.done && performance.now() < until);
        if (step.done) return step.value ?? null;
        el('bench-bar').style.transform = `scaleX(${step.value})`;
      }
    } finally { if (mine === this.job) this.rest(); }
  }

  rest() {
    this.job += 1;
    el('bench-busy').hidden = true;
    for (const id of ['measure', 'measure-twin', 'search']) el(id).disabled = false;
    this.page.pause(false);
  }
  stop() { if (!el('bench-busy').hidden) this.rest(); }

  say(text) { el('bench-said').hidden = false; el('bench-said').textContent = text; }

  async measure(twin) {
    const { page, sim } = this;
    const found = await this.work(measuring(page.mujoco(), twin ? this.twin : sim.record, page.settings, page.settings.rhythm, twin), 'Measuring…').catch((e) => this.failed(e));
    if (!found) return;
    this.add(found);
    const { result } = found;
    this.say(`${KINDS[found.kind] ?? 'This one'}: ${result.far < 5e-5 ? (found.kind === 'iron' ? 'it hardly moves. A coil only pulls at iron, and much weaker than at a magnet: iron needs a smaller gap and more current.' : 'it hardly moves.') : `it goes ${mm(result.far)} to and fro.`}${result.hot > 1.02 ? ' For long, its coils get too hot.' : ''}`);
  }

  async search() {
    const { page, sim, goal } = this;
    const best = await this.work(searching(page.mujoco(), sim.record, page.settings, goal), 'Trying about 20 rhythms…').catch((e) => this.failed(e));
    if (!best) return;
    const { rhythm, result } = best;
    if (GOALS[goal].score(result) <= 0 || (goal !== 'spin' && result.far < 5e-5)) { this.say('It hardly moves with any of them. More voltage, more turns or a smaller gap help.'); return; }
    const { coils } = sim.magnets;
    const [{ coil: { spec } }] = coils;
    this.add({ kind: this.slider?.thing.kind ?? null, coils: `${coils.length} × ${spec.turns} turns${spec.core ? ', iron core' : ''}`, rhythm, result });
    this.use(rhythm);
    const what = goal === 'crawl' ? `it crawls ${(Math.abs(result.crawl) * 1000).toFixed(1)} mm per second` : goal === 'spin' ? `it turns the shaft ${Math.abs(result.spin).toFixed(2)} times per second` : `it goes ${mm(result.far)} to and fro`;
    this.say(`Best of ${best.tried.length}: ${rhythm.speed} times per second, ${goal === 'crawl' ? `the hard push for ${percent(rhythm.share)} of a round, the way back ${percent(rhythm.soft)} as strong` : `on for ${percent(rhythm.share)} of its turn`}. Then ${what}. The sliders are set to it.${result.hot > 1.02 ? ' For long, its coils get too hot: take less voltage.' : ''}`);
  }

  failed(error) { console.error(error); this.say('That didn’t work. Is the machine alright?'); return null; }

  use(rhythm) {
    Object.assign(this.page.settings.rhythm, rhythm);
    this.page.save();
    this.page.used();
  }

  // ---- Side by side -----------------------------------------------------------------------------

  add(version) {
    const { settings, save } = this.page;
    // The curve in µm: enough for a picture, and small to keep
    version.result.curve = version.result.curve.map((v) => Math.round(v * 1e6));
    const same = JSON.stringify([version.kind, version.coils, version.rhythm]);
    settings.measured = [...this.versions.filter((v) => JSON.stringify([v.kind, v.coils, v.rhythm]) !== same), version].slice(-MOST);
    save();
    this.showVersions();
    el('versions').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  showVersions() {
    const { versions } = this;
    el('round').hidden = !versions.length;
    if (!versions.length) { el('versions').replaceChildren(); return; }
    const now = this.slider?.thing.kind ?? null;
    const head = tag('tr', {}, tag('td'), ...versions.map(({ kind, coils, rhythm }, i) => tag('th', { scope: 'col' },
      tag('i', { style: `background:${COLORS[i]}` }), KINDS[kind] ?? `Version ${i + 1}`,
      tag('small', { textContent: `${coils}, ${rhythm.how === 'hand' ? 'by hand' : `${rhythm.speed}/s, ${percent(rhythm.share)}`}, ${rhythm.volts} V` }))));
    const lines = LINES.filter(([name]) => (name !== 'Turns a shaft' || versions.some((v) => Math.abs(v.result.spin) > 0.005)) && (name !== 'Crawls' || versions.some((v) => Math.abs(v.result.crawl ?? 0) > 1e-4))).map(([name, text, number, better]) => {
      // A version that stands still can't win by using little current
      const all = versions.map((v) => (better < 0 && v.result.far < 5e-5 && Math.abs(v.result.spin) < 0.005 ? Infinity : number(v.result)));
      const best = better > 0 ? Math.max(...all) : Math.min(...all);
      const clear = Number.isFinite(best) && Math.max(...all) - Math.min(...all) > 0.05 * Math.abs(best);
      return tag('tr', {}, tag('th', { scope: 'row', textContent: name }), ...versions.map((v, i) => tag('td', { className: versions.length > 1 && clear && all[i] === best ? 'best' : '', textContent: text(v.result) })));
    });
    const last = tag('tr', {}, tag('td'), ...versions.map((v, i) => {
      const use = tag('button', { type: 'button', textContent: 'Use', disabled: v.kind !== now, title: v.kind !== now ? 'It has another piece in the middle' : '' });
      use.addEventListener('click', () => { this.use(v.rhythm); this.say('The sliders are set to it.'); });
      const away = tag('button', { type: 'button', textContent: '✕', ariaLabel: `Take away ${KINDS[v.kind] ?? 'this'}` });
      away.addEventListener('click', () => { this.page.settings.measured = versions.filter((_, k) => k !== i); this.page.save(); this.showVersions(); });
      return tag('td', {}, tag('div', { className: 'pair' }, use, away));
    }));
    el('versions').replaceChildren(tag('table', { className: 'versions' }, head, ...lines, last), tag('p', { className: 'note', textContent: 'Bold: the best of each line. Heat: 100% is what the coils can take for long. The middle piece has to be changed on the Model page.' }));
    this.drawRound();
  }

  /** One round of every version in one picture: half a round for each direction, however fast it goes. */
  drawRound() {
    const box = el('round-picture');
    const { versions } = this;
    const [w, h] = [box.clientWidth, 170];
    if (!w || !versions.length) return;
    const [left, right, top, bottom] = [52, w - 8, 10, h - 22];
    const all = versions.flatMap((v) => v.result.curve);
    const reach = Math.max(100, ...all.map(Math.abs));
    const step = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000].find((s) => s >= reach / 2.2) ?? 1e5;
    const end = Math.ceil(reach / step) * step;
    const y = (v) => (top + bottom) / 2 - (v / end) * ((bottom - top) / 2);
    const x = (k) => left + (k / (all.length / versions.length - 1)) * (right - left);
    const word = (px, py, text, anchor) => Object.assign(svg('text', { x: px, y: py, 'text-anchor': anchor }), { textContent: text });
    const lines = [];
    for (let v = -end; v <= end; v += step) lines.push(svg('line', { x1: left, x2: right, y1: y(v), y2: y(v) }), word(left - 6, y(v) + 4, `${String(v / 1000).replace('-', '−')} mm`, 'end'));
    const curves = versions.map((v, i) => svg('polyline', { points: v.result.curve.map((c, k) => `${x(k).toFixed(1)},${y(c).toFixed(1)}`).join(' '), stroke: COLORS[i] }));
    const more = [];
    let at = null;
    if (this.pointer != null) {
      const n = all.length / versions.length;
      const k = Math.max(0, Math.min(n - 1, Math.round(((this.pointer - left) / (right - left)) * (n - 1))));
      more.push(svg('line', { x1: x(k), x2: x(k), y1: top, y2: bottom, class: 'here' }));
      versions.forEach((v, i) => more.push(svg('circle', { cx: x(k), cy: y(v.result.curve[k]), r: 4, fill: COLORS[i] })));
      at = k;
    }
    el('round-values').replaceChildren(...versions.map((v, i) => tag('span', {}, tag('i', { style: `background:${COLORS[i]}` }),
      `${KINDS[v.kind] ?? `Version ${i + 1}`}${v.rhythm.speed ? ` ${v.rhythm.speed}/s` : ''}${at === null ? '' : `: ${(v.result.curve[at] / 1000).toFixed(1).replace('-', '−')} mm`}`)));
    box.setAttribute('viewBox', `0 0 ${w} ${h}`);
    box.setAttribute('height', h);
    box.setAttribute('aria-label', versions.map((v) => `${KINDS[v.kind] ?? ''} ${mm(v.result.far)}`).join(', '));
    box.replaceChildren(...lines, word(left, h - 5, 'start', 'start'), word((left + right) / 2, h - 5, 'half a round', 'middle'), word(right, h - 5, 'one round', 'end'), ...curves, ...more);
  }

  // ---- Graphs while it runs ----------------------------------------------------------------------

  showGraphs() {
    const { magnets } = this.sim;
    el('graphs').hidden = !this.graphs;
    el('see-graphs').setAttribute('aria-pressed', Boolean(this.graphs));
    magnets.watch = this.graphs ? () => this.follow() : null;
    for (const s of [this.place, this.force, this.amps]) s.clear();
    this.wide = 0;
  }

  follow() {
    const { sim, slider } = this;
    const { magnets, data } = sim;
    const wide = magnets.tempo ? Number((ROUNDS / magnets.tempo).toPrecision(2)) : 0.1;
    if (Math.abs(wide - this.wide) > 0.08 * wide) { // the rhythm is another one
      this.wide = wide;
      for (const s of [this.place, this.force, this.amps]) s.setWindow(wide);
    }
    const way = slider ? Math.sign(slider.axis.find((v) => Math.abs(v) > 0.5) ?? 1) : 1;
    if (slider) {
      this.place.add(sim.time, () => way * data.qpos[slider.at]);
      this.force.add(sim.time, () => way * slider.thing.force.reduce((s, f, i) => s + f * slider.axis[i], 0));
    }
    this.amps.add(sim.time, (id) => magnets.coils.find((c) => String(c.id) === id).coil.amps);
  }

  /** Call once per picture. */
  draw() {
    if (!this.graphs || el('graphs').offsetParent === null) return;
    for (const s of [this.place, this.force, this.amps]) s.draw();
  }
}
