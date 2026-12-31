// kitTool.js — "Make an actuator": choose a motor and how strong it should be, or two coils and what
// they move, and see the whole
// thing appear. What is built, and how, is in actuatorKits.js. Same form as the tools in tools.js.

import { partOf } from '../library/catalogue.js';
import { putOn } from '../library/place.js';
import { WIRES } from '../library/magnetics.js';
import { specOf } from '../library/own.js';
import { GOOD_CIRCLE, magnetsFor } from './circleKit.js';
import { GOOD_FLAT } from './flatKit.js';
import { goodFor, OUTPUTS } from './magnetKits.js';

export const KINDS = [['planetary', 'Planetary'], ['pair', 'Two gears'], ['screw', 'Threaded rod'], ['magnets', 'Two coils'], ['flat', 'Two coils, flat'], ['circle', 'Coils in a circle']];
const ABOUT = {
  planetary: 'Three gears run around a small one: a lot stronger in little space, and it comes out in the middle. For arms and legs.',
  pair: 'A small gear turns a big one: easy to see and easy to print. It comes out next to the motor.',
  screw: 'The motor turns a threaded rod, and a table slides along it. For lifts and everything that pushes straight.',
  magnets: 'No motor: coil A and coil B move the piece C between them to and fro. That shaking can push a rod or turn a shaft.',
  flat: 'Coil A and coil B lie side by side, and a thin magnet slides over them. For tiny flat robots: with uneven pulses it crawls, without wheels or legs.',
  circle: 'A motor of your own: the coils stand in a circle, and a disc with magnets turns above them. Flat and quiet, and it turns at exactly the speed you ask for.',
};
export const START = { kind: 'planetary', motor: 'stepper-17', times: 5, size: 1, width: 6, disc: true, closed: true, lead: 8, travel: 80, middle: 'magnet', out: 'none', tempo: 50, ...goodFor({ middle: 'magnet', out: 'none' }), coils: GOOD_CIRCLE.coils, magnets: GOOD_CIRCLE.magnets };
// Only these numbers belong to a kind; the others would only make two equal ones look different
const USES = { flat: ['d', 'gap', 'turns', 'wire'], circle: ['d', 'turns', 'wire', 'coils', 'magnets'], magnets: ['middle', 'out', 'd', 'gap', 'turns', 'wire', 'core', 'springs', 'tempo'], screw: ['motor', 'lead', 'travel'], gears: ['motor', 'times', 'size', 'width', 'disc', 'closed'] };
const CALLED = { none: 'Shaker', rod: 'Pusher', crank: 'Coil motor', steps: 'Step drive' };
const LIMITS = { planetary: [3, 8], pair: [1, 6] }; // how many times stronger
const number = (key, label, unit, min, max, step = 1) => ({ key, label, unit, min, max, step });
const WAIT = 350; // ms: build when the finger rests, not for every number in between

const nameFor = ({ kind, times, travel, out, middle, coils }) => (kind === 'flat' ? 'Flat shaker' : kind === 'circle' ? `Motor, ${coils} coils` : kind === 'magnets' ? `${CALLED[out]}, ${middle}` : kind === 'planetary' ? `Gearbox ${times}:1` : kind === 'pair' ? `Two gears ${times}:1` : `Lift ${travel} mm`);

/**
 * motors: [[id, name]] to choose from. free: where a new one appears. values: to start with others.
 * change: { act, name, count } to change one that was made here before; count: how many the model has.
 * build(values): makes it, see buildKit in main.js. tell(): something new is known, show it.
 */
export function kitTool({ motors, free, values = {}, change = null, taken, build, tell }) {
  const freshName = (wanted) => { let name = wanted; for (let n = 2; taken.includes(name) && name !== change?.name; n++) name = `${wanted} ${n}`; return name; };
  const otherName = (wanted) => { let n = 2; while (taken.includes(`${wanted} ${n}`)) n++; return `${wanted} ${n}`; };
  const named = change?.name ?? values.name;
  let typed = Boolean(named) && named !== nameFor({ ...START, ...values }); // a name of your own stays
  const tool = {
    title: change ? `Change: ${change.name}` : 'Make an actuator',
    kit: true, // Done names it and keeps it first, see finishKit in main.js
    fit: true,
    hidesChoice: true,
    change,
    values: { ...START, old: 'replace', ...values, name: change?.name ?? values.name ?? freshName(nameFor({ ...START, ...values })) },
    built: null, // { spec, facts, notes } of the last one that was finished
    error: null,
    get numbers() { const { kind } = this.values; return Object.fromEntries(['kind', ...(USES[kind] ?? USES.gears)].map((k) => [k, this.values[k]])); },
    get note() { return ABOUT[this.values.kind]; },
    get wrong() { return Boolean(this.error); },
    get ready() { return Boolean(this.built) && !this.waits; },
    get result() {
      if (this.error) return this.error;
      if (!this.built || this.waits) return 'Building it …';
      const { notes } = this.built;
      const facts = this.built.facts.filter(([k]) => k !== 'What moves').map(([k, v]) => `${k}: ${v}`);
      return [...facts, ...notes].join('\n');
    },
    get choices() { return [{ key: 'kind', label: 'Kind', options: KINDS }]; },
    get fields() {
      const { kind, middle, out, springs } = this.values;
      const coils = kind === 'magnets' && [
        { key: 'middle', label: 'C, in the middle', options: [['magnet', 'A magnet'], ['iron', 'Iron']] },
        { key: 'out', label: 'What the shaking does', options: OUTPUTS },
        number('d', 'C is wide', 'mm', 2, 20, 0.5),
        number('gap', 'It can go, to each side', 'mm', 0.5, 6, 0.5),
        number('turns', 'Turns of each coil', '', 20, 2000, 20),
        { key: 'wire', label: 'Wire, in mm', options: WIRES.filter((w) => w >= 0.05 && w <= 0.4).map((w) => [w, String(w)]) },
        ...(middle === 'magnet' && out === 'none' ? [{ key: 'core', label: 'In the coils', options: [[false, 'Nothing'], [true, 'Iron cores']] }] : []),
        ...(['none', 'rod'].includes(out) ? [{ key: 'springs', label: 'Springs on both sides of C', options: [[false, 'No'], [true, 'Yes']] }] : []),
        ...(springs ? [number('tempo', 'With them it swings, per second', '', 5, 300, 5)] : []),
      ];
      const flat = kind === 'flat' && [
        number('d', 'C is wide', 'mm', 3, 12, 0.5),
        number('gap', 'It can go, to each side', 'mm', 0.5, 3, 0.25),
        number('turns', 'Turns of each coil', '', 20, 1000, 20),
        { key: 'wire', label: 'Wire, in mm', options: WIRES.filter((w) => w >= 0.05 && w <= 0.2).map((w) => [w, String(w)]) },
      ];
      const circle = kind === 'circle' && [
        { key: 'coils', label: 'Coils', options: [3, 4, 6].map((n) => [n, String(n)]) },
        { key: 'magnets', label: 'Magnets: more is slower and stronger', options: magnetsFor(this.values.coils).map((n) => [n, String(n)]) },
        number('d', 'Each magnet is wide', 'mm', 3, 20, 0.5),
        number('turns', 'Turns of each coil', '', 20, 2000, 20),
        { key: 'wire', label: 'Wire, in mm', options: WIRES.filter((w) => w >= 0.05 && w <= 0.4).map((w) => [w, String(w)]) },
      ];
      const gears = [
        ...(LIMITS[kind] ? [number('times', 'Times stronger, and slower', '', ...LIMITS[kind], kind === 'pair' ? 0.5 : 1)] : []),
        { key: 'disc', label: 'What comes out', options: [[true, 'A disc with holes'], [false, 'A shaft']] },
        ...(kind === 'planetary' ? [{ key: 'closed', label: 'Housing', options: [[true, 'Closed'], [false, 'Open, see the gears']] }] : []),
        number('width', 'Gears are wide', 'mm', 4, 20),
        number('size', 'Size of the teeth', 'mm', 1, 2, 0.25),
      ];
      return [
        ...(coils || flat || circle || [{ key: 'motor', label: 'Motor', options: motors }]),
        ...(coils || flat || circle ? [] : kind === 'screw' ? [
          { key: 'lead', label: 'One turn moves it', options: [[2, '2 mm: strong'], [4, '4 mm'], [8, '8 mm: fast']] },
          number('travel', 'How far it can go', 'mm', 20, 300, 10),
        ] : gears),
        { key: 'name', label: 'Name', text: true },
        ...(change ? [{ key: 'old', label: 'The old one', options: [['replace', change.count > 1 ? `Change all ${change.count}` : 'Change it'], ['keep', 'Keep it, add a new one']] }] : []),
      ];
    },
    changed(key) {
      const { values: v } = this;
      if (key === 'name') { typed = true; return; }
      if (key === 'old') {
        const other = otherName(change.name);
        if (v.old === 'keep' && v.name === change.name) v.name = other;
        if (v.old === 'replace' && v.name === other) v.name = change.name;
        return;
      }
      if (LIMITS[v.kind]) v.times = Math.min(LIMITS[v.kind][1], Math.max(LIMITS[v.kind][0], v.kind === 'planetary' ? Math.round(v.times) : v.times));
      if (key === 'coils' && !magnetsFor(v.coils).includes(v.magnets)) v.magnets = magnetsFor(v.coils).reduce((a, b) => (Math.abs(b - v.magnets) < Math.abs(a - v.magnets) ? b : a));
      if (!typed) v.name = freshName(nameFor(v));
      if (key === 'middle' || key === 'out') Object.assign(v, goodFor(v)); // sizes that surely work
      if (key === 'kind') Object.assign(v, v.kind === 'circle' ? GOOD_CIRCLE : v.kind === 'flat' ? GOOD_FLAT : v.kind === 'magnets' ? goodFor(v) : {});
      if (['kind', 'middle', 'out', 'coils', 'magnets'].includes(key)) this.fit = true;
      this.make();
    },
    /** Builds it as soon as the numbers rest. */
    make() {
      clearTimeout(this.waits);
      const turn = this.waits = setTimeout(async () => {
        let next = {};
        try { next.built = await build(this.numbers); } catch (e) { next = { built: null, error: e.message }; }
        if (this.waits !== turn) return; // changed again meanwhile
        this.waits = null;
        Object.assign(this, { error: null, ...next });
        tell();
      }, WAIT);
    },
    get place() { const card = partOf(this.built.spec.id); return putOn(card.puts[0], { point: [free, 0, 0], normal: [0, 0, 1] }); },
    /** real: the id of the one with its final name; until then the last one that was built. */
    step(real = this.built?.spec.id) {
      if (!real || this.error) return null;
      return change && this.values.old === 'replace' && change.count ? { type: 'remake', from: change.act, real } : { type: 'real', real, place: this.place };
    },
  };
  tool.make();
  return tool;
}

/** The numbers that a made actuator was made with, or null if it was built by hand. */
export const numbersOf = (id) => specOf(id)?.kit ?? null;
