// ownTools.js — "Make a motor" and "Change it": a motor with your numbers, live in the picture.
// Same form as the tools in tools.js. What the numbers mean and if they can be true: library/ownMotor.js.

import { partOf } from '../library/catalogue.js';
import { isOwn, learn, motorSpec, specOf } from '../library/own.js';
import { cleanForm, comesOut, formOf, startOf, TYPES, wrongWith } from '../library/ownMotor.js';

const FORCE = { 'N·m': 1, 'kg·cm': 0.0980665, 'N·cm': 0.01 };
const PUSH = { N: 1, kg: 9.80665 };
const PAGES = [['power', 'Strength'], ['gears', 'Gears'], ['body', 'Body']];
const tidy = (v) => Number(v.toPrecision(4));

/** What the fields show ↔ the form. The fields have the units of a datasheet: kg·cm, seconds for 60°. */
function shown(form, unit) {
  const strong = form.type === 'stepper' ? form.holding : form.stall;
  return { ...form, unit, force: tidy(strong / ({ ...FORCE, ...PUSH }[unit])), quick: tidy(10 / form.free) };
}
function formFrom(values) {
  const strong = values.force * { ...FORCE, ...PUSH }[values.unit];
  const inTime = values.type === 'servo' && !values.round;
  return cleanForm({ ...values, stall: strong, holding: strong, free: inTime ? 10 / values.quick : values.free });
}
const unitsOf = (type) => Object.keys(type === 'linear' || type === 'solenoid' ? PUSH : FORCE);

/**
 * id: the motor to change, of the library or your own, or null for a new one.
 * parts: with that motor in the model: the first is the chosen one. free: where a new one shows itself.
 * taken: names that are used already.
 */
export function motorTool({ id = null, parts = [], free = null, taken = [] }) {
  const card = id && partOf(id);
  const mine = isOwn(id);
  const first = mine ? specOf(id).form : card ? formOf(card) : startOf('dc');
  const freshName = (wanted) => { let name = wanted.slice(0, 50); for (let n = 2; taken.includes(name); n++) name = `${wanted.slice(0, 46)} ${n}`; return name; };
  const same = card && first.like ? 'As it is' : null; // the body of the one it is made from
  const tool = {
    title: card ? `Change: ${card.name}` : 'Make a motor',
    makes: !card, // Done doesn't put it down yet, see finishTool in main.js
    fit: true,
    hidesChoice: true,
    replaces: mine ? id : null,
    unit: unitsOf(first.type)[0],
    type: first.type,
    values: {
      ...shown(first, unitsOf(first.type)[0]), page: 'power', which: 'one', old: 'replace',
      name: mine ? specOf(id).name : freshName(card ? `My ${card.name.replace(/ \(.*\)$/, '')}`.slice(0, 44) : 'My motor'),
    },
    get form() { return formFrom(this.values); },
    get spec() { return wrongWith(this.form) ? null : motorSpec(this.values.name, this.form); },
    get result() { const { form } = this; return wrongWith(form) ?? comesOut(form, form.like && partOf(form.like)?.motor); },
    get wrong() { return Boolean(wrongWith(this.form)); },
    get note() {
      const { page, type, by } = this.values;
      if (page === 'power') return by === 'kv' && type !== 'linear' ? 'For motors without gears, like brushless ones: KV is how fast it turns for every volt.' : 'Take the numbers from its datasheet or shop page. They all belong to the same voltage.';
      if (page === 'gears') return 'A gearbox makes it stronger and slower by the same number, and loses a bit. For any kind: planetary, cycloidal, harmonic, worm.';
      return 'Everything that sits on its shaft stays where it is.';
    },
    get choices() { return [{ key: 'page', label: 'What to set', options: PAGES }]; },
    get fields() {
      const { page } = this.values;
      return [{ key: 'name', label: 'Name', text: true }, ...PAGE_FIELDS[page](this.values, same),
        ...(parts.length > 1 ? [{ key: 'which', label: 'Which ones to change', options: [['one', 'Only this one'], ['all', `All ${parts.length} of them`]] }] : []),
        ...(mine ? [{ key: 'old', label: 'The old one in “My own”', options: [['replace', 'Replace it'], ['keep', 'Keep both']] }] : [])];
    },
    changed(key) {
      const { values } = this;
      if (key === 'type' && values.type !== this.type) {
        // Numbers of a motor mean nothing for a stepper: start with usual ones
        const body = first.like ? { like: first.like, body: 'same', mass: first.mass, weighed: true } : {};
        [this.unit] = unitsOf(values.type);
        const { name, page, which, old } = values;
        Object.assign(values, shown({ ...startOf(values.type), ...body }, this.unit), { name, page, which, old });
        this.type = values.type;
      }
      if (key === 'unit') {
        const all = { ...FORCE, ...PUSH };
        values.force = tidy((values.force * all[this.unit]) / all[values.unit]);
        this.unit = values.unit;
      }
      if (key === 'mass') values.weighed = true;
      if (key === 'by' && values.by === 'kv' && values.type === 'dc') values.brushless = true; // only those have a KV
      if (key === 'body' && values.body !== 'same' && first.like) values.weighed ||= true;
      if (!values.weighed) values.mass = this.form.mass;
    },
    step() {
      const { spec } = this;
      if (!spec) return null;
      learn([spec]); // the page draws it, so it has to know it too
      if (!card) return { type: 'real', real: spec.id, place: { at: [free, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, own: [spec] };
      if (spec.id === id) return null;
      return { type: 'swap', parts: this.values.which === 'all' ? parts : parts.slice(0, 1), real: spec.id, own: [spec] };
    },
  };
  return tool;
}

const number = (key, label, unit, step, more = {}) => ({ key, label, unit, step, min: 0, max: 1e5, ...more });

const PAGE_FIELDS = {
  power({ type, by, round, aims, unit }) {
    if (type === 'solenoid') return [number('volts', 'Voltage', 'V', 1), number('force', 'Pulls with', unit, 1), number('ohms', 'Resistance', 'Ω', 1)];
    const kv = by === 'kv' && type !== 'linear' && type !== 'stepper';
    const units = { key: 'unit', label: 'Strength in', options: unitsOf(type).map((u) => [u, u]) };
    const kind = { key: 'type', label: 'Kind', options: TYPES };
    if (type === 'stepper') {
      return [kind, units, number('force', 'Holds up to', unit, 0.1), number('steps', 'Steps for one turn', '', 1), number('volts', 'Voltage', 'V', 1), number('amps', 'Current for each coil', 'A', 0.1), number('ohms', 'Resistance of a coil', 'Ω', 0.1)];
    }
    const numbers = kv ? [number('kv', 'KV: turns per minute for a volt', '', 10), number('volts', 'Voltage', 'V', 1), number('ohms', 'Resistance', 'Ω', 0.01), number('mostAmps', 'Most current', 'A', 1), number('freeAmps', 'Current running free', 'A', 0.1)]
      : [units, number('force', type === 'linear' ? 'Pushes with' : 'Strength when stuck', unit, type === 'linear' ? 5 : 0.1),
        type === 'servo' && !round ? number('quick', 'Time for 60°', 's', 0.01) : number('free', type === 'linear' ? 'Speed' : 'Speed running free', type === 'linear' ? 'mm per second' : 'turns per minute', type === 'linear' ? 1 : 10),
        number('volts', 'Voltage', 'V', 1), number('stallAmps', 'Current when stuck', 'A', 0.1), number('freeAmps', 'Current running free', 'A', 0.05)];
    return [
      kind,
      ...(type === 'servo' ? [{ key: 'round', label: 'How far it turns', options: [[false, 'To an angle'], [true, 'Keeps turning']] }] : []),
      ...(type === 'linear' ? [{ key: 'aims', label: 'What you tell it', options: [[false, 'In, out, stop'], [true, 'Where to go']] }] : [{ key: 'by', label: 'The numbers you have', options: [['torque', 'Strength, speed'], ['kv', 'KV and ohms']] }]),
      ...(type === 'dc' ? [{ key: 'brushless', label: 'What is inside', options: [[false, 'Brushes'], [true, 'Brushless and driver']] }] : []),
      ...(type === 'servo' && !round ? [number('range', 'Turns from end to end', 'degrees', 10)] : []),
      ...numbers,
    ];
  },
  gears: ({ type }) => [
    { key: 'gears', label: 'Its gears are made of', options: [['none', 'No gears'], ['plastic', 'Plastic'], ['metal', 'Metal']] },
    ...(type === 'solenoid' ? [] : [number('ratio', 'Extra gearbox: one turn for every', type === 'linear' ? 'times' : 'turns', 1), number('good', 'Of its strength arrives', '%', 5)]),
  ],
  body: ({ type, body, out, screws }, same) => [
    { key: 'body', label: 'Body', options: [...(same ? [['same', same]] : []), ['round', 'Round'], ['box', 'Box']] },
    ...(body === 'same' ? [] : [
      ...(body === 'round' ? [number('d', 'Diameter', 'mm', 1)] : [number('x', 'Wide', 'mm', 1), number('y', 'Deep', 'mm', 1)]), number('long', 'Long', 'mm', 1),
      ...(type === 'linear' ? [number('throw', 'Comes out', 'mm', 5)] : [{ key: 'out', label: 'What turns', options: [['shaft', 'A shaft'], ['disc', 'A flat disc'], ['teeth', 'Servo teeth']] }]),
      ...(out === 'disc' && type !== 'linear' ? [number('disc', 'Disc: diameter', 'mm', 1), number('thick', 'Disc: thick', 'mm', 0.5)]
        : [number('shaft', type === 'linear' ? 'Rod: diameter' : 'Shaft: diameter', 'mm', 0.5), number('shaftLong', type === 'linear' ? 'Rod: sticks out' : 'Shaft: long', 'mm', 1)]),
      { key: 'screws', label: 'Screw holes in front', options: [[0, 'None'], [2, '2'], [4, '4']] },
      ...(screws ? [{ key: 'screw', label: 'For screws', options: [2, 2.5, 3, 4, 5].map((s) => [s, `M${s}`]) }, number('across', body === 'round' ? 'Holes: circle' : 'Holes: apart', 'mm', 1)] : []),
    ]),
    number('mass', 'Weight', 'g', 5),
  ],
};
