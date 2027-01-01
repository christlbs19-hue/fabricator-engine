// range.js — the size you work in: millimetres, centimetres or metres.
//
// It decides how large new things start, in which steps arrows and − and + go, how large a square of the
// floor is, and how close the picture is. It never changes or forbids anything: every size can still be
// typed, and all numbers stay in mm. Parts of the library keep their real size.
//
// Each of your parts keeps the range it was made in, so a tiny part on a large machine can be changed in
// tiny steps. See Ranges.

/** times: how much larger than in centimetres, which the numbers in the tools are written for. */
export const RANGES = {
  mm: { name: 'Millimetres', times: 0.1, square: 1, steps: [[0.01, '0.01 mm'], [0.1, '0.1 mm'], [0.5, '0.5 mm']], usual: 0.1 },
  cm: { name: 'Centimetres', times: 1, square: 10, steps: [[0.1, '0.1 mm'], [1, '1 mm'], [5, '5 mm']], usual: 1 },
  m: { name: 'Metres', times: 25, square: 100, steps: [[10, '1 cm'], [50, '5 cm'], [250, '25 cm']], usual: 50 },
};

let now = RANGES.cm;
const isRange = (key) => Object.hasOwn(RANGES, key);
const tidy = (v) => Math.round(v * 1000) / 1000;

export const rangeNow = () => now;
export const workIn = (key) => { now = isRange(key) ? RANGES[key] : RANGES.cm; };
/** A starting size, written for centimetres, in the range of now. */
export const sized = (mm) => tidy(mm * now.times);
/** The least that an arrow can drag something to: less if you work on tiny things, never more. */
export const least = (mm) => Math.min(mm, sized(mm));
/** Up to the next whole step of now: 1 mm in centimetres. */
export const upTo = (mm) => tidy(Math.ceil(tidy(mm / now.times)) * now.times);

/** Tiny things weigh milligrams, huge ones kilograms. */
export const weightText = (g) => (g > 0 && g < 0.1 ? `${Number((g * 1000).toPrecision(2))} mg` : g >= 10000 ? `${(g / 1000).toFixed(1)} kg` : `${g.toFixed(1)} g`);

/** Which range belongs to what: one for everything new, and one for each part that has its own. */
export class Ranges {
  constructor(general = 'cm') {
    this.general = isRange(general ?? '') ? general : 'cm';
    this.parts = new Map(); // id → key
    this.steps = Object.fromEntries(Object.entries(RANGES).map(([key, { usual }]) => [key, usual]));
  }

  /** ids: the chosen parts, none for something new. */
  of(ids = []) {
    const keys = new Set(ids.map((id) => this.parts.get(id) ?? this.general));
    return keys.size === 1 ? [...keys][0] : this.general;
  }

  set(key, ids = []) {
    if (!isRange(key)) return;
    if (ids.length) for (const id of ids) this.parts.set(id, key);
    else this.general = key;
  }

  /** New parts keep the range they were made in. before: ids that were there already. */
  keep(before, after, key) {
    for (const id of after) if (!before.has(id) && !this.parts.has(id)) this.parts.set(id, key);
  }

  /** To save with the model. ids: what is there. */
  toJSON(ids) { return { general: this.general, parts: [...this.parts].filter(([id]) => ids.includes(id)) }; }

  /** It can come from somebody else's file, so only what belongs there. */
  load(saved) {
    if (isRange(saved?.general)) this.general = saved.general;
    this.parts = new Map((Array.isArray(saved?.parts) ? saved.parts : []).filter((p) => Array.isArray(p) && Number.isInteger(p[0]) && isRange(p[1])));
  }
}
