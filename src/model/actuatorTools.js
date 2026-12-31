// actuatorTools.js — "Save as actuator": which parts belong to it, what it can do, its name.
// Same form as the tools in tools.js. The recipe itself is made in makeActuator.js.

import { partOf } from '../library/catalogue.js';
import { specOf } from '../library/own.js';
import { factsAbout, lookInside } from './makeActuator.js';
import { ridersOf, wholes } from './riders.js';

const AIR = 0.5; // mm between parts that hold each other, for example a servo in its pocket
/** All parts that touch this one, and those that touch them … Only their boxes count, that is good enough for a guess. */
function hangsTogether(parts, id) {
  const near = (a, b) => [0, 1, 2].every((i) => a.min[i] <= b.max[i] + AIR && b.min[i] <= a.max[i] + AIR);
  const found = [id];
  for (const one of found) { // it grows while we go through it
    const { picture } = parts.get(one);
    for (const [other, p] of parts) if (!found.includes(other) && near(picture, p.picture)) found.push(other);
  }
  return found;
}

/**
 * What probably belongs to the chosen parts: what sits on them, the other parts of an actuator that is
 * open, and what lies inside. parts: Map of id → { on, of, was, picture }. shown: ids that you can see, if not all.
 */
export function belongsTo(parts, ids, shown = null) {
  const open = new Set(ids.map((id) => parts.get(id)?.was?.copy).filter((c) => c !== undefined));
  if (open.size && shown) return shown;
  if (!open.size && ids.length === 1) { // one part tapped: all that hangs together with it, unless that is a whole robot
    const all = hangsTogether(parts, ids[0]);
    if (all.filter((id) => partOf(parts.get(id).picture.real ?? '')?.motor).length < 2) return wholes(parts, all);
  }
  const mates = [...parts].filter(([, { was }]) => open.has(was?.copy)).map(([id]) => id);
  const first = [...new Set([...ids, ...mates])];
  const found = new Set([...first, ...ridersOf(parts, first)]);
  const boxes = [...found].map((id) => parts.get(id).picture);
  const [min, max] = [Math.min, Math.max].map((f, m) => [0, 1, 2].map((i) => f(...boxes.map((b) => (m ? b.max : b.min)[i]))));
  for (const [id, { picture }] of parts) if ([0, 1, 2].every((i) => picture.min[i] > min[i] - 0.01 && picture.max[i] < max[i] + 0.01)) found.add(id);
  return wholes(parts, [...found]);
}

/**
 * ids: the parts to start with. scene parts: see belongsTo. joins: what was set by hand on the Machine page.
 * taken: names in "My own". tell(): something new is known, show it.
 */
export function saveTool({ ids, parts, joins, taken, tell }) {
  const freshName = (wanted) => { let name = wanted; for (let n = 2; taken.includes(name); n++) name = `${wanted.slice(0, 46)} ${n}`; return name; };
  const was = ids.map((id) => parts.get(id)?.was).find(Boolean);
  const old = was && specOf(was.act);
  const start = [...ids];
  const listOf = () => tool.ids.map((id) => ({ ...parts.get(id).picture, id, name: parts.get(id).name, on: parts.get(id).on, of: parts.get(id).of, was: parts.get(id).was }));
  const tool = {
    title: 'Save as actuator',
    saves: true, // Done makes the recipe first, see finishTool in main.js
    fit: false,
    ids: start,
    found: null,
    values: { name: old?.name ?? was?.name ?? freshName('My actuator'), which: 'these', out: 0, old: 'replace' },
    listOf,
    was: was ?? null,
    get note() { return 'The orange parts belong to it. Tap a part to add it or to leave it out.'; },
    get replaces() { return was && this.values.old === 'replace' ? was.act : null; },
    get wrong() { return !this.ids.length; },
    get result() {
      if (!this.ids.length) return 'Tap the parts that belong to it.';
      if (!this.found) return 'Working out what it can do …';
      const { outputs, stuck, motors, notes } = this.found;
      if (stuck.length) return 'Something is stuck in there: the motor can’t turn. You can save it anyway, and look on the Machine page what holds it.';
      if (!motors.length) return 'There is no motor in it. You can save it anyway: its parts stay together.';
      if (!outputs.length) return 'Its motor moves nothing yet. You can save it anyway.';
      const facts = factsAbout(this.found, this.values.out).filter(([k]) => k !== 'What moves' && k !== 'Another motor moves').map(([k, v]) => `${k}: ${v}`);
      return [...facts, ...notes].join('\n');
    },
    get choices() {
      const all = parts.size > start.length;
      const { outputs = [] } = this.found ?? {};
      return [
        ...(all ? [{ key: 'which', label: 'Which parts', options: [['these', `${this.ids.length} ${this.ids.length === 1 ? 'part' : 'parts'}`], ['all', `All ${parts.size}`]] }] : []),
        ...(outputs.length > 1 ? [{ key: 'out', label: 'What it moves', options: outputs.slice(0, 4).map((o, i) => [i, o.name]) }] : []),
        ...(was ? [{ key: 'old', label: 'The old one', options: [['replace', 'Change it everywhere'], ['keep', 'Save as a new one']] }] : []),
      ];
    },
    fields: [{ key: 'name', label: 'Name', text: true }],
    changed(key) {
      if (key === 'which') { this.ids = this.values.which === 'all' ? [...parts.keys()] : [...start]; this.look(); }
      if (key === 'old' && old) {
        if (this.values.old === 'keep' && this.values.name === old.name) this.values.name = freshName(old.name);
        if (this.values.old === 'replace' && this.values.name === freshName(old.name)) this.values.name = old.name;
      }
    },
    /** A tap on a part, or on one of an actuator that is inside: in or out. */
    toggle(id) {
      const mates = wholes(parts, [id]);
      this.ids = this.ids.includes(id) ? this.ids.filter((x) => !mates.includes(x)) : [...this.ids, ...mates];
      this.values.which = 'these';
      this.look();
    },
    /** Works out what it can do. That takes a moment, so the page shows itself first. */
    look() {
      this.found = null;
      clearTimeout(this.waits);
      this.waits = setTimeout(() => {
        if (!this.ids.length) return;
        this.found = lookInside(listOf(), joins);
        if (this.values.out >= this.found.outputs.length) this.values.out = 0;
        tell();
      }, 60);
    },
    step: () => null,
  };
  tool.look();
  return tool;
}
