// magnetPanel.js — "Coils and magnets" on the Move tab: the rhythm, the voltage, and what comes out of it.

import { fillChoice } from '../ui/choice.js';
import { setupSlider } from '../ui/slider.js';
import { writeSteady } from '../ui/steady.js';
import { crawlerOf } from './crawl.js';
import { CRAWL, Rhythm, RHYTHMS, rhythmsFor, SPEEDS } from './rhythm.js';

const el = (id) => document.getElementById(id);
const tag = (name, more = {}) => Object.assign(document.createElement(name), more);
const G = 9.81;

/** So slowly that one round takes about 1.5 s; or a number that you chose. tempo: rounds per second, 0 = there are none. */
export const slowness = (choice, tempo) => (choice !== 'follow' ? Number(choice) : Math.max(1, Math.min(1000, 1.5 * tempo)));

/** A force in words: small ones in mN, or they would all be 0.00. */
export const forceText = (f) => (f < 0.0995 ? `${(f * 1000).toFixed(f < 0.00995 ? 2 : 1)} mN` : `${f.toFixed(f < 9.95 ? 2 : 1)} N`);

export class MagnetPanel {
  /** free(): let the machine stand free, or it can't crawl. That builds it again. */
  constructor({ settings, save, scene, onUse, free }) {
    Object.assign(this, { settings, save, scene, onUse, free, magnets: null });
    // Fingers can't choose 97 of 1000, so the slider counts in steps that grow
    const [low, high] = SPEEDS.map(Math.log);
    this.speedAt = (s) => { const v = Math.exp(low + (s / 100) * (high - low)); return v < 20 ? Math.round(v) : v < 200 ? Math.round(v / 5) * 5 : Math.round(v / 20) * 20; };
    this.stepOf = (v) => (100 * (Math.log(v) - low)) / (high - low);
    this.speed = el('rhythm-speed');
    this.speed.addEventListener('input', () => { this.rhythm.speed = this.speedAt(Number(this.speed.value)); this.changed(); });
    this.share = setupSlider('rhythm-share', { min: 0.1, max: 1, step: 0.05 }, { unit: '%', scale: 100 }, 1, (v) => { this.rhythm.share = v; this.changed(); });
    this.soft = setupSlider('rhythm-soft', { min: 0.1, max: 0.9, step: 0.05 }, { unit: '%', scale: 100 }, CRAWL.soft, (v) => { this.rhythm.soft = v; this.changed(); });
    this.volts = setupSlider('rhythm-volts', { min: 0.02, max: 24, step: 0.01 }, { unit: 'V', digits: (v) => (v < 0.995 ? 2 : 1) }, 3, (v) => { this.rhythm.volts = v < 0.995 ? v : Math.round(v * 10) / 10; this.changed(); });
    fillChoice(el('slow'), 'slow-choice', [['follow', 'So you can follow'], ['10', '10 × slower'], ['1', 'Real time']], String(settings.slow), (v) => { settings.slow = v; this.save(); });
    el('see-arrows').addEventListener('click', () => { this.arrows = !this.arrows; this.showButtons(); });
    el('see-inside').addEventListener('click', () => { this.inside = !this.inside; this.showButtons(); });
    [this.arrows, this.inside] = [true, true];
  }

  get rhythm() { return this.settings.rhythm; }

  show(sim, names) {
    Object.assign(this, { sim, names });
    this.magnets = sim.magnets?.coils.length || sim.magnets?.sliders.length ? sim.magnets : null;
    el('magnets').hidden = !this.magnets;
    this.crawler = this.magnets && crawlerOf(sim);
    this.crawled = null;
    if (!this.magnets) return;
    const { coils } = this.magnets;
    el('rhythm-box').hidden = !coils.length;
    this.rows = coils.map((c, i) => {
      const row = tag('div', { className: 'motor' });
      const label = tag('label');
      const output = tag('output');
      const input = tag('input', { type: 'range', min: -100, max: 100, step: 5, id: `coil-${i}` });
      input.addEventListener('input', () => {
        if (Math.abs(input.value) < 5) input.value = 0;
        this.rhythm.hand[c.id] = input.value / 100;
        this.changed();
      });
      label.append(tag('span', { textContent: names.get(c.id) }), output, input);
      const live = tag('div', { className: 'live coil-live' });
      const swap = tag('button', { type: 'button', textContent: 'Swap its wires', id: `swap-${i}` });
      swap.addEventListener('click', () => {
        if (this.rhythm.swapped[c.id]) delete this.rhythm.swapped[c.id];
        else this.rhythm.swapped[c.id] = true;
        this.changed();
      });
      live.append(tag('span', { id: `coil-live-${i}`, textContent: '–' }), swap);
      row.append(label, live);
      return { c, row, input, output, swap };
    });
    el('coils').replaceChildren(...this.rows.map((r) => r.row));
    if (coils.length) {
      const cool = Math.min(...coils.map(({ coil: { spec } }) => spec.mostAmps * spec.ohms));
      el('rhythm-volts').max = Math.min(24, Math.max(1, Math.ceil(6 * cool), Math.ceil(this.rhythm.volts))); // enough to cook them, but not much further
      el('rhythm-how').replaceChildren();
      fillChoice(el('rhythm-how'), 'rhythm-choice', rhythmsFor(this.magnets).map((k) => [k, RHYTHMS[k]]), this.rhythm.how, (v) => {
        Object.assign(this.rhythm, Rhythm.change(this.magnets, this.rhythm, v));
        // So slowly that you can follow the coils, you would never see it get anywhere
        if (v === 'crawl' && this.settings.slow === 'follow') { this.settings.slow = '1'; el('slow').querySelector('input[value="1"]').checked = true; }
        this.changed();
        if (v === 'crawl' && this.sim.assembled.stand !== 'free') this.free();
      });
      el('legend-force').textContent = this.magnets.circle ? 'What turns each magnet' : 'All force on the piece that moves';
      el('legend-each').hidden = Boolean(this.magnets.circle);
      el('rhythm-back').replaceChildren();
      fillChoice(el('rhythm-back'), 'rhythm-way', [['', 'One way'], ['back', 'The other way']], this.rhythm.back ? 'back' : '', (v) => { this.rhythm.back = Boolean(v); this.changed(); });
      this.write();
    }
    this.showButtons();
  }

  changed() {
    this.write();
    this.save();
    for (const s of this.magnets.sliders) s.swing.reset();
    this.onUse();
  }

  /** A circuit drives now, or you again. */
  lock(yes) {
    if (!this.magnets?.rhythm) return;
    el('rhythm-box').inert = yes;
  }

  /** Words and sliders as the settings are. */
  write() {
    const { how, speed, share, volts, hand, swapped } = this.rhythm;
    const byHand = how === 'hand';
    for (const id of ['rhythm-speed-row', 'rhythm-share-row']) el(id).hidden = byHand;
    this.speed.value = this.stepOf(speed);
    this.speed.style.setProperty('--filled', this.stepOf(speed) / 100);
    const { circle } = this.magnets;
    const around = how === 'circle' && circle;
    const crawls = how === 'crawl';
    el('rhythm-back').hidden = !around && !crawls;
    el('rhythm-back').setAttribute('aria-label', crawls ? 'Which way it crawls' : 'Which way it turns');
    el('rhythm-soft-row').hidden = !crawls;
    el('rhythm-share-name').textContent = crawls ? 'The hard push: so much of a round' : 'On for so much of its turn';
    this.soft.set(this.rhythm.soft ?? CRAWL.soft);
    el('rhythm-speed-value').textContent = around ? `${speed} rounds: ${Number((speed / circle.waves).toPrecision(3))} turns per second` : `${speed} times per second`;
    this.share.set(share);
    this.volts.set(volts);
    el('rhythm-why').textContent = {
      both: 'All coils are on together, then all of them change their poles. One pulls the magnet while the other pushes it.',
      turns: 'One coil after the other. Iron has no poles of its own, so a coil can only pull it.',
      crawl: 'A short hard push one way, then a long soft one back. The ground only lets go at the hard one, so the machine crawls. It has to be light. Below, “Fastest crawling” finds the best pushes for yours.',
      circle: 'The coils change one after the other, so that their poles run around, and the magnets run after them. It starts slowly by itself. Too fast, or too heavy, and it can’t follow.',
      hand: 'A slider for each coil. Below 0 the current runs the other way, and the poles change.',
    }[how];
    const idle = around ? circle.coils.filter((c) => c.idle).length : 0;
    if (idle) el('rhythm-why').textContent += idle > 1 ? ` ${idle} coils are too far away to turn it. They stay off.` : ' One coil is too far away to turn it. It stays off.';
    const swings = byHand ? 0 : this.magnets.sliders.find((s) => s.swings)?.swings;
    if (swings > 1) el('rhythm-why').textContent += ` On its springs C swings by itself about ${Number(swings.toPrecision(2))} times per second. At that speed it goes furthest.`;
    for (const { c, input, output, swap } of this.rows) {
      const level = hand[c.id] ?? 0;
      input.hidden = !byHand;
      input.value = 100 * level;
      input.style.setProperty('--filled', (level + 1) / 2);
      output.textContent = byHand ? (level ? `${String(Math.round(100 * level)).replace('-', '−')}%` : 'off') : '';
      swap.setAttribute('aria-pressed', Boolean(swapped[c.id]));
    }
  }

  showButtons() {
    el('see-arrows').setAttribute('aria-pressed', this.arrows);
    el('see-inside').setAttribute('aria-pressed', this.inside);
    this.scene.showMagnets(this.magnets && { arrows: this.arrows, inside: this.inside });
  }

  /** Does the rotor keep up with the field? */
  turning(said) {
    const { circle, rhythm } = this.magnets;
    const { time } = this.sim;
    const angle = this.magnets.turned;
    // It always swings a bit around its speed, so what counts is how far it came in the last moments
    const from = this.from;
    if (!from || from.sim !== this.sim || time < from.time) { this.from = { sim: this.sim, time, angle }; this.spin = 0; } else if (time - from.time > 0.15) {
      this.spin = (angle - from.angle) / (time - from.time) / 2 / Math.PI;
      Object.assign(from, { time, angle });
    }
    const wanted = rhythm.off || rhythm.settings.how !== 'circle' ? null : rhythm.pace / circle.waves;
    const now = Math.abs(this.spin);
    const late = wanted !== null && this.sim.time > 0.5 && now < 0.7 * wanted;
    said.hidden = false;
    const text = late ? 'It can’t follow the coils. Go slower, or give them more voltage, then press Reset.' : now < 0.02 ? 'It stands still.' : `It turns ${now.toFixed(now < 9.95 ? 1 : 0)} times per second.`;
    if (said.textContent !== text) said.textContent = text;
    said.dataset.state = late ? 'careful' : 'good';
  }

  /** How fast it crawls, and where to. */
  crawling(said) {
    const { time } = this.sim;
    const far = this.crawler.look();
    const from = this.crawled;
    // In slow motion nobody wants to wait for a long look
    const look = String(this.settings.slow) === '1' ? 0.5 : 4 / this.rhythm.speed;
    if (!from || time < from.time) { this.crawler.reset(); this.crawled = { time, far: 0, speed: null }; } else if (time - from.time > look) this.crawled = { time, far, speed: (far - from.far) / (time - from.time) };
    const { speed } = this.crawled;
    said.hidden = false;
    const mm = Math.abs(speed ?? 0) * 1000;
    const text = speed === null ? 'It starts …' : mm < 0.3 ? 'It stays where it is. Make it lighter, give it more voltage, or look for better pushes below.' : `It crawls ${mm.toFixed(mm < 9.95 ? 1 : 0)} mm per second, towards ${this.names.get(this.crawler.towards(Math.sign(speed)).id)}.`;
    if (said.textContent !== text) said.textContent = text;
    said.dataset.state = speed === null || mm >= 0.3 ? 'good' : 'careful';
  }

  live() {
    if (!this.magnets) return;
    const { coils, sliders } = this.magnets;
    this.rows.forEach(({ c, row }, i) => {
      const { coil } = c;
      c.heat = (c.heat ?? 0) + 0.3 * (coil.heat - (c.heat ?? 0));
      const most = coil.spec.mostAmps ** 2 * coil.ohms;
      writeSteady(`coil-live-${i}`, Math.sqrt(c.heat / coil.ohms), 2, ` A, ${heatWord(c.heat / most)}`);
      row.dataset.state = c.heat > 1.02 * most ? 'bad' : c.heat > 0.7 * most ? 'careful' : 'good';
    });
    const said = el('swing');
    if (this.magnets.circle) { this.turning(said); return; }
    if (this.crawler && this.magnets.rhythm?.settings.how === 'crawl') { this.crawling(said); return; }
    const s = sliders.find((x) => x.thing && x.swing.last) ?? null;
    said.hidden = !s;
    if (!s) return;
    const { far, force } = s.swing.last;
    const rubs = this.sim.model.dof_frictionloss[s.dof];
    const down = Math.abs(s.axis[2]) * this.sim.model.body_mass[s.thing.body] * G;
    const moves = far * 1000 > 0.05;
    const text = moves ? `It moves ${(far * 1000).toFixed(far > 0.00995 ? 0 : 1)} mm to and fro, pulled by up to ${forceText(force)}.`
      : force < rubs + down ? `It stays where it is: the pull is only ${forceText(force)}, and it needs more than ${forceText(rubs + down)}. More voltage, more turns or a smaller gap help.`
        : `It is held at one end with ${forceText(force)}. Something has to pull it off again: more voltage, or no iron cores.`;
    if (this.sayAgain-- > 0 && said.dataset.moves === String(moves)) return; // a sentence needs time to be read
    this.sayAgain = 4;
    said.dataset.moves = moves;
    said.textContent = text;
  }
}

const heatWord = (share) => (share > 1.02 ? 'gets too hot' : share > 0.7 ? 'gets quite warm' : share > 0.02 ? 'stays cool' : 'cold');
