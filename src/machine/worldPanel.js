// worldPanel.js — the world around the machine: how it stands, the floor, things to lift and hit.

import { spotOf } from '../library/place.js';
import { cardOf, USUAL } from '../parts/materials.js';
import { FLOORS } from '../parts/touch.js';
import { MaterialPicker } from '../ui/materialPicker.js';
import { fillChoice } from '../ui/choice.js';
import { setupSlider } from '../ui/slider.js';

const el = (id) => document.getElementById(id);

/** Things to put there. where: how they are placed next to the machine (see place()). */
export const THINGS = {
  cube: { name: 'Wooden block', kind: 'box', size: [30, 30, 30], grams: 17, material: 'beech' },
  weight: { name: 'Weight 100 g', kind: 'rod', size: [22, 22, 34], grams: 100, color: 0xaab2bd, material: 'steel' },
  heavy: { name: 'Weight 500 g', kind: 'rod', size: [38, 38, 56], grams: 500, color: 0x7f8894, material: 'steel' },
  ball: { name: 'Table tennis ball', kind: 'ball', size: [40, 40, 40], grams: 3, color: 0xe8ecf1, material: 'abs', bounce: 0.88 },
  rubber: { name: 'Rubber ball', kind: 'ball', size: [30, 30, 30], grams: 14, color: 0xd6483f, material: 'rubber', bounce: 0.85 },
  bearing: { name: 'Steel ball', kind: 'ball', size: [20, 20, 20], grams: 33, color: 0xb6bec8, material: 'steel-bearing' },
  wall: { name: 'Wall', kind: 'box', size: [12, 400, 120], grams: 1000, still: true, color: 0x59636f, material: 'mdf' },
  line: { name: 'Line to follow', kind: 'line', size: [900, 600], radius: 180, thick: 20, still: true },
  step: { name: 'Low step', kind: 'box', size: [200, 400, 10], grams: 1000, still: true, color: 0x59636f, material: 'mdf' },
};

/** Under the line sensors, so that the machine stands on it. Without them: under its middle. */
function placeLine(line, sim, wheels, box) {
  const eyes = sim.assembled.pieces.filter((p) => p.half === 'still' && p.card?.sensor?.type === 'line').map((p) => spotOf(p.place, p.card.sensor.at));
  const at = [0, 1].map((i) => (eyes.length ? eyes.reduce((s, e) => s + e[i], 0) / eyes.length : (box.min[i] + box.max[i]) / 2));
  const along = wheels && Math.abs(wheels.ahead[1]) > 0.5 ? 1 : 0;
  if (along) line.size = [line.size[1], line.size[0]];
  at[1 - along] += line.size[1 - along] / 2;
  return at.map(Math.round);
}

/** A free place on the floor, in front of the machine or next to what is there already. */
export function place(thing, box, things) {
  const far = Math.max(60, thing.still ? 200 : 40);
  const half = thing.size.map((v) => v / 2);
  for (let turn = 0; turn < 24; turn++) {
    const [ring, side] = [Math.floor(turn / 5), [0, 1, -1, 2, -2][turn % 5]];
    const at = [box.min[0] - far - half[0] - ring * 80, (box.min[1] + box.max[1]) / 2 + side * (thing.size[1] + 15)];
    const free = things.every((t) => Math.abs(t.at[0] - at[0]) > t.size[0] / 2 + half[0] + 4 || Math.abs(t.at[1] - at[1]) > t.size[1] / 2 + half[1] + 4);
    if (free) return at.map(Math.round);
  }
  return [box.min[0] - far - 500, 0].map(Math.round);
}

export class WorldPanel {
  /** onChange(what): 'stand', 'things', 'surface' or 'materials' need a new build; 'floor' doesn't. onMaterial(part, material). */
  constructor(settings, onChange, onMaterial) {
    Object.assign(this, { settings, onChange });
    fillChoice(el('stand'), 'stand-choice', [['auto', 'By itself'], ['free', 'Stands free'], ['table', 'Screwed on']], settings.stand, (v) => { settings.stand = v; onChange('stand'); });
    fillChoice(el('floor'), 'floor-choice', Object.entries(FLOORS).map(([id, { name }]) => [id, name]), settings.floor ?? 'wood', (v) => { settings.floor = v; onChange('surface'); });
    this.stuff = new MaterialPicker(el('stuff'), { onPick: (material) => onMaterial(this.part, material), onClose: () => this.choose(null) });
    this.slope = setupSlider('slope', { min: -30, max: 30, step: 1 }, { unit: '°' }, settings.slope, (v) => { settings.slope = v; onChange('floor'); });
    this.grip = setupSlider('grip', { min: 0.05, max: 1.5, step: 0.05 }, { unit: '%', scale: 100 }, settings.grip, (v) => { settings.grip = v; onChange('floor'); });
    el('things').append(...Object.entries(THINGS).map(([id, { name }]) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name, id: `add-${id}` });
      b.addEventListener('click', () => {
        const { name: _, ...thing } = THINGS[id];
        const number = 1 + Math.max(0, ...settings.things.map((t) => t.id));
        thing.size = [...thing.size];
        const others = settings.things.filter((t) => t.kind !== 'line');
        settings.things.push({ ...thing, id: number, at: thing.kind === 'line' ? placeLine(thing, this.sim, this.wheels, this.box) : place(thing, this.box, others) });
        onChange('things');
      });
      return b;
    }));
    el('clear-things').addEventListener('click', () => { settings.things.length = 0; onChange('things'); });
  }

  show(sim, names, wheels) {
    const { settings } = this;
    Object.assign(this, { sim, wheels });
    const boxes = sim.assembled.pieces.map((p) => p.box);
    this.box = { min: [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.min[i]))), max: [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.max[i]))) };
    el('clear-things').hidden = !settings.things.length;
    this.own = sim.record.parts.filter((p) => !p.real && p.magnet?.kind !== 'magnet');
    this.names = names;
    el('materials-box').hidden = !this.own.length;
    if (!this.own.includes(this.part)) this.part = null;
    this.showMaterials();
  }

  materialOf(part) { return part.material ?? this.settings.materials[part.id] ?? (part.magnet ? 'iron' : USUAL); }

  /** A line for each own part. The library opens below the one you tap. */
  showMaterials() {
    el('materials').replaceChildren(...this.own.flatMap((part) => {
      const line = Object.assign(document.createElement('button'), { type: 'button', onclick: () => this.choose(this.part === part ? null : part) });
      const mine = this.part === part;
      line.setAttribute('aria-expanded', String(mine));
      line.append(Object.assign(document.createElement('span'), { textContent: this.names.get(part.id) }), Object.assign(document.createElement('b'), { textContent: cardOf(this.materialOf(part)).name }));
      return mine ? [line, el('stuff')] : [line];
    }));
    if (this.part) this.stuff.show({ title: `Material of “${this.names.get(this.part.id)}”`, now: this.materialOf(this.part), volume: this.part.volume });
    else { this.stuff.hide(); el('materials').after(el('stuff')); }
  }

  choose(part) { this.part = part; this.showMaterials(); }
}
