// strengthTest.js — "Test strength" on the Model page: what holds the part, where a force
// pushes, and the answer.
//
// Two speeds, like on the bracket page: other FACES go to the background worker (rough
// answer first, then fine). Another force, direction or material only multiplies what we
// already have, so that is live.

import { cardOf, materialOf, USUAL } from '../parts/materials.js';
import { MaterialPicker } from '../ui/materialPicker.js';
import { judgePart, movementFor, peakOf, stressFor } from '../stress/partResult.js';
import { paintLegend } from '../stress/colors.js';
import { setupChoice } from '../ui/choice.js';
import { numberField } from '../ui/numberField.js';
import { StrengthView } from './strengthView.js';
import { dot } from './vec.js';

const el = (id) => document.getElementById(id);
const DIRECTIONS = {
  down: [0, 0, -1], up: [0, 0, 1], left: [-1, 0, 0], right: [1, 0, 0], front: [0, -1, 0], back: [0, 1, 0],
};
const STEPS = {
  held: { note: 'Tap what holds the part: screw holes, or a face that is glued or clamped. Tap again to remove it.', next: ['pushed', 'Next: where it pushes'] },
  pushed: { note: 'Tap where the force pushes or pulls, and set how strong it is. 10 N is about the weight of 1 kg.', next: ['result', 'Show the result'] },
  result: { note: 'The white dot marks the highest stress. Tap the part to read the stress anywhere.' },
};
const THIN = 0.1; // of the part
const show = (mpa) => (mpa < 10 ? mpa.toFixed(1) : mpa.toFixed(0));

export class StrengthTest {
  /** onClose(): back to modelling. onMaterial(part, material): you chose another one here. */
  constructor(scene, { onClose, onMaterial }) {
    this.scene = scene;
    this.view = new StrengthView(scene);
    Object.assign(this, { onClose, onMaterial });
    this.active = false;
    this.step = 'held';
    this.settings = { direction: 'down', force: 10, material: USUAL, colors: 'limit', bend: 'more' };
    this.forget();
    // Started now, not at the first test: then it is also kept for use without internet.
    this.worker = new Worker(new URL('../stress/partWorker.js', import.meta.url), { type: 'module' });
    this.asked = 0;
    this.worker.onmessage = ({ data }) => this.receive(data);
    this.worker.onerror = (event) => this.receive({ id: this.asked, error: event.message || 'The calculation could not start.' });

    const set = (key) => (value) => { this.settings[key] = value; this.refresh(); };
    setupChoice('strength-step', [['held', '1. Held'], ['pushed', '2. Pushed'], ['result', '3. Result']], this.step, (step) => this.goTo(step));
    setupChoice('strength-direction', ['down', 'up', 'left', 'right', 'front', 'back'].map((d) => [d, d[0].toUpperCase() + d.slice(1)]), 'down', set('direction'));
    this.stuff = new MaterialPicker(el('strength-stuff'), { onPick: set('material'), onClose: () => this.openStuff(false) });
    el('strength-other').addEventListener('click', () => this.openStuff(!this.stuff.open));
    setupChoice('strength-colors', [['limit', 'Up to the limit'], ['fit', 'Fit to stress']], 'limit', set('colors'));
    setupChoice('strength-bend', [['more', 'Show it larger'], ['real', 'Real size']], 'more', set('bend'));
    el('strength-force').append(numberField({ label: 'Force', unit: 'N', value: 10, step: 1, min: 0, onChange: set('force') }).element);
    el('strength-next').addEventListener('click', () => this.goTo(STEPS[this.step].next[0]));
    el('strength-close').addEventListener('click', () => this.close());
    paintLegend(el('strength-ramp'), el('strength-over'));
  }

  forget() {
    Object.assign(this, { part: null, picture: null, held: new Set(), pushed: new Set(), answer: null, reading: null, error: null });
  }

  open(part) {
    // The same part as last time? Then everything is still true.
    if (this.part !== null && this.scene.parts.get(this.part)?.picture !== this.picture) this.forget();
    if (part !== null && part !== this.part) {
      this.forget();
      this.choosePart(part);
    }
    if (this.part !== null) this.was = this.settings.material = this.picture.material ?? USUAL; // it may have another one now
    this.active = true;
    this.goTo(this.answer ? this.step : 'held');
  }

  close() {
    if (!this.active) return;
    this.active = false;
    if (!this.answer?.fine) this.answer = null;
    this.worker.postMessage({ id: ++this.asked }); // stop calculating
    this.openStuff(false);
    this.view.hide();
    if (this.part !== null) this.showPlain(true);
    this.scene.redraw();
    this.onClose();
    const { part, settings: { material } } = this;
    if (part !== null && !this.picture.magnet && JSON.stringify(material) !== JSON.stringify(this.was)) this.onMaterial(part, material);
  }

  openStuff(open) {
    el('strength-other').setAttribute('aria-expanded', String(open));
    if (open) this.stuff.show({ title: 'Try another material', now: this.settings.material, volume: this.picture.volume });
    else this.stuff.hide();
  }

  choosePart(part) {
    this.part = part;
    this.picture = this.scene.parts.get(part).picture;
    this.was = this.settings.material = this.picture.material ?? USUAL;
    const { min, max } = this.picture;
    this.size = Math.hypot(...max.map((v, i) => v - min[i]));
  }

  showPlain(visible) {
    const group = this.scene.parts.get(this.part)?.group;
    if (group) group.visible = visible;
  }

  goTo(step) {
    this.step = step;
    for (const input of el('strength-step').querySelectorAll('input')) input.checked = input.value === step;
    this.refresh();
    document.querySelector('.panel').scrollTop = 0;
  }

  tap(spot, pointerType) {
    if (this.step === 'result') {
      if (!this.answer) return;
      this.view.touch(this.scene.rayAt(spot));
      this.refresh();
      return;
    }
    const hit = this.faceAt(spot, pointerType);
    if (!hit || this.scene.isReal(hit.part)) return;
    if (this.part !== hit.part) {
      this.forget();
      this.choosePart(hit.part);
    }
    const [mine, other] = this.step === 'held' ? [this.held, this.pushed] : [this.pushed, this.held];
    if (!mine.delete(hit.face)) mine.add(hit.face);
    other.delete(hit.face);
    this.ask();
    this.refresh();
  }

  /** Holes are easier to hit at their rim. */
  faceAt(spot, pointerType) {
    const hit = this.scene.hit(spot, pointerType);
    const rim = hit?.edge !== undefined && this.scene.parts.get(hit.part).picture.faces.find((f) => f.rims?.includes(hit.edge));
    if (rim) return { part: hit.part, face: rim.id };
    return this.scene.hit(spot, pointerType, true);
  }

  trianglesOf(ids) {
    const { faces, triangles } = this.picture;
    const parts = faces.filter((f) => ids.has(f.id)).map(({ start, count }) => triangles.slice(start, start + count));
    const all = new Uint32Array(parts.reduce((sum, p) => sum + p.length, 0));
    parts.reduce((at, p) => { all.set(p, at); return at + p.length; }, 0);
    return all;
  }

  // ---- Calculating ---------------------------------------------------------------

  ask() {
    this.answer = this.reading = this.error = null;
    const id = ++this.asked;
    const ready = this.held.size && this.pushed.size;
    const { vertices, triangles, volume } = this.picture;
    this.worker.postMessage(ready
      ? { id, part: { vertices, triangles, volume }, held: this.trianglesOf(this.held), pushed: this.trianglesOf(this.pushed) }
      : { id });
  }

  receive({ id, error, ...answer }) {
    if (id !== this.asked) return;
    if (error) this.error = error;
    else {
      this.answer = answer;
      this.reading = null;
      this.view.setAnswer(answer);
    }
    if (this.active) this.refresh();
  }

  /** Everything that depends on the direction. Kept until that changes. */
  read() {
    const { direction } = this.settings;
    if (this.reading?.direction === direction) return this.reading;
    const { results, near } = this.answer;
    const stress = stressFor(results, DIRECTIONS[direction]);
    const movement = movementFor(results, DIRECTIONS[direction]);
    let most = 0;
    for (let i = 0; i < movement.length; i += 3) most = Math.max(most, Math.hypot(movement[i], movement[i + 1], movement[i + 2]));
    this.reading = { direction, most, ...peakOf(stress, near) };
    this.view.setDirection({ stress, movement, near, size: this.size, ...this.reading });
    return this.reading;
  }

  // ---- Showing --------------------------------------------------------------------

  refresh() {
    const { step, answer, settings } = this;
    const material = this.picture?.magnet ? materialOf(this.picture) : cardOf(settings.material);
    el('strength-made').textContent = material.name;
    el('strength-other').hidden = Boolean(this.picture?.magnet);
    const map = step === 'result' && answer !== null;
    el('strength-note').textContent = step === 'result' && !answer && !this.error ? '' : STEPS[step].note;
    for (const name of ['pushed', 'result']) el(`strength-${name}`).hidden = step !== name || (name === 'result' && !answer);
    const next = STEPS[step].next;
    el('strength-next').hidden = !next;
    if (next) el('strength-next').textContent = next[1];
    el('strength-next').disabled = !this[step]?.size;

    if (this.picture) {
      this.view.showFaces(this.picture, { held: this.trianglesOf(this.held), pushed: this.trianglesOf(this.pushed) });
      const { at, out } = this.middleOfPush();
      this.view.showArrow(step === 'held' ? null : at, DIRECTIONS[settings.direction], this.size, out);
      this.showPlain(!map);
      this.view.show(map);
    } else this.view.hide();

    const [state, text] = this.showNumbers(material);
    if (el('strength-verdict').textContent !== text) el('strength-verdict').textContent = text;
    el('strength-verdict').dataset.state = state;
    this.scene.redraw();
  }

  /** Fills in the numbers. Returns the verdict: [state, text]. */
  showNumbers(material) {
    for (const id of ['stress', 'factor', 'bending']) {
      el(`strength-${id}`).textContent = '–';
      el(`strength-${id}`).dataset.state = '';
    }
    if (this.error) return ['bad', this.error];
    if (!this.held.size) return ['', 'What holds the part?'];
    if (!this.pushed.size) return ['', 'Where does the force push?'];
    if (!this.answer) return ['', 'Calculating a rough answer…'];

    const { force, colors, bend } = this.settings;
    const { peak, most } = this.read();
    const result = judgePart({ peak, most, size: this.size, force, material });
    const fullColor = colors === 'limit' ? material.limit / 1e6 : Math.max(result.stress, 1e-6);
    const drawn = this.view.update({ highest: result.stress, fullColor, bending: result.bending, exaggerate: bend === 'more' });

    const about = this.answer.fine ? '' : '≈ ';
    el('strength-stress').textContent = `${about}${show(result.stress)} MPa`;
    // Rounded down: 0.97 must not look like a safe 1.0.
    el('strength-factor').textContent = result.factor > 99 ? 'Over 99' : `${about}${(Math.floor(result.factor * 10) / 10).toFixed(1)}`;
    el('strength-factor').dataset.state = { bad: 'bad', careful: 'careful' }[result.state] ?? '';
    el('strength-bending').textContent = `${about}${result.bending.toFixed(result.bending < 10 ? 2 : 0)} mm`;
    el('strength-half').textContent = show(fullColor / 2);
    el('strength-full').textContent = `${show(fullColor)} MPa`;
    const here = this.view.touchedStress;
    el('strength-here').textContent = here === null ? 'Tap the part to read the stress there'
      : `Here: ${show(here * force)} MPa, ${Math.round(((here * force) / (material.limit / 1e6)) * 100)}% of the limit`;
    el('strength-drawn').textContent = !result.bending ? '' : drawn > 1.05 ? `Bending is drawn ${drawn < 10 ? drawn.toFixed(1) : Math.round(drawn)} times larger than it is.`
      : drawn < 0.95 ? 'Drawn smaller than it is, to keep it in the picture.' : 'Bending is drawn at its real size.';
    el('strength-thin').hidden = !(this.answer.fine && this.answer.thin > THIN);
    return [result.state, this.answer.fine ? result.text : `${result.text} (rough answer, refining…)`];
  }

  /** The middle of the pushed faces, and whether the force pulls away from the part there. */
  middleOfPush() {
    const list = this.trianglesOf(this.pushed);
    if (!list.length) return { at: null };
    const { vertices, normals } = this.picture;
    const [low, high] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    const normal = [0, 0, 0];
    for (const n of list) {
      for (let i = 0; i < 3; i++) {
        low[i] = Math.min(low[i], vertices[3 * n + i]);
        high[i] = Math.max(high[i], vertices[3 * n + i]);
        normal[i] += normals[3 * n + i] / list.length;
      }
    }
    return { at: low.map((v, i) => (v + high[i]) / 2), out: dot(normal, DIRECTIONS[this.settings.direction]) > 0.3 };
  }
}
