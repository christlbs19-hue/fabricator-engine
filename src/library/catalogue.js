// catalogue.js — the library of real parts: finds a part by its id, a group or a word.
//
// A part is plain data, in mm, grams, V, A, N, N·m, in its own directions (see solids.js):
//   id, name, group, words   to find it
//   by, from                 who drew the 3D model, and where it comes from (see SOURCES)
//   about, mass, unsure      what it is; unsure: which numbers are estimates
//   solid                    its fit shape: exact, simple solids
//   moves                    the half that turns or slides: { solid, at, axis, slides?, free?, ball? }
//   holes                    for screws: { at, dir (towards the head), d, length, screw (M…), tapped? }
//   bores                    where a shaft goes in
//   puts                     ways to put it on something: { name, at, dir (out of the part, into the other), kind? }
//   passage                  room it needs besides itself: wires, a turning shaft
//   motor, sensor, battery, bearing, gear, …   how it behaves, for the machine
//   round                    it is one round piece as a whole, { d, length }, though drawn in two colours
//   circuit                  what it is on the Circuit page
//
// Parts with a 3D file have a light copy in public/library, made by tools/library.

import { BOARDS } from './boards.js';
import { MAGNETIC, MAGNETIC_CHOICES } from './magnetics.js';
import { partWarnings } from './warnings.js';
import { MECHANICS, SIZED as MECHANIC, SIZED_CHOICES as MECHANIC_CHOICES } from './mechanics.js';
import { MOTORS } from './motors.js';
import { isOwn, specOf } from './own.js';
import { ownActuatorCard } from './ownActuator.js';
import { ownMotorCard } from './ownMotor.js';
import { limitsOfAll } from './solids.js';

const SIZED = { ...MECHANIC, ...MAGNETIC };
export const SIZED_CHOICES = { ...MECHANIC_CHOICES, ...MAGNETIC_CHOICES };

export const GROUPS = {
  motors: 'Motors and servos', boards: 'Controllers', drivers: 'Drivers', sensors: 'Sensors', power: 'Power', wheels: 'Wheels',
  gears: 'Gears and shafts', magnets: 'Magnets and coils', bearings: 'Bearings and rails', screws: 'Screws', controls: 'Buttons, screens, sound',
};

/** Where the 3D models come from, and what their licence asks. */
export const SOURCES = {
  adafruit: { name: 'Adafruit CAD Parts', link: 'https://github.com/adafruit/Adafruit_CAD_Parts', licence: 'MIT', licenceLink: './licenses/adafruit-cad-MIT.txt' },
  freecad: { name: 'FreeCAD library', link: 'https://github.com/FreeCAD/FreeCAD-library', licence: 'CC BY 3.0', licenceLink: 'https://creativecommons.org/licenses/by/3.0/' },
  kicad: { name: 'KiCad packages3D', link: 'https://gitlab.com/kicad/libraries/kicad-packages3D', licence: 'CC BY-SA 4.0', licenceLink: 'https://creativecommons.org/licenses/by-sa/4.0/' },
  own: { name: 'Drawn for this project' },
};

const group = (part) => ({ group: 'motors', ...part });
export const PARTS = [...MOTORS.map(group), ...BOARDS, ...MECHANICS].map((p) => ({ holes: [], bores: [], ...p }));
const byId = new Map(PARTS.map((p) => [p.id, p]));
const ownCards = new Map(); // id → { own: its recipe, card }

/** The part with this id, or null. Parts in sizes have the size in their id: "screw-m3x10". Your own ones: see own.js. */
export function partOf(id) {
  if (byId.has(id)) return byId.get(id);
  const own = isOwn(id) ? specOf(id) : null;
  if (own) { // its recipe can still be replaced by a better one, see learn()
    if (ownCards.get(id)?.own !== own) ownCards.set(id, { own, card: own.parts ? ownActuatorCard(own) : ownMotorCard(own, partOf) });
    return ownCards.get(id).card;
  }
  const card = sized(id);
  if (card) byId.set(id, card); // not "nothing": your own parts may come later
  return card;
}

/** "screw-m3x10" → { kind: 'screw', values: [3, 10] }. Null for a part that has only one size. */
export function sizedKind(id) {
  const [, kind, numbers] = /^([a-z]+)-m?([\d.x]+)$/.exec(id) ?? [];
  const values = numbers?.split('x').map(Number);
  return Object.hasOwn(SIZED, kind ?? '') && values.every((v) => Number.isFinite(v)) ? { kind, values } : null;
}

function sized(id) {
  const { kind, values } = sizedKind(id) ?? {};
  if (!kind) return null;
  const part = SIZED[kind](...values);
  if (!part) return null;
  const warnings = part.warnings ?? partWarnings(kind, values);
  return { holes: [], bores: [], from: 'own', ...part, id, ...(warnings.length && { warnings }) };
}

/** Does it have a light copy of a maker's file? Else its picture is the fit shape itself. */
export const hasPicture = (part) => part.from !== 'own';
/** Whose picture it has: an own motor in the body of one from the library looks like that one. */
export const looksLike = (id) => partOf(id)?.looks ?? id;

export const solidsOf = (part) => [...part.solid, ...(part.moves?.solid ?? []), ...(part.moves?.twin ?? [])];
export const sizeOf = (part) => {
  const { min, max } = limitsOfAll(solidsOf(part));
  return max.map((v, i) => v - min[i]);
};

/** Parts whose name or words fit everything that was typed. */
export function findParts(text, groupName = null) {
  const typed = text.toLowerCase().split(/[^a-z0-9.]+/).filter(Boolean);
  const inGroup = PARTS.filter((p) => !groupName || p.group === groupName);
  if (!typed.length) return inGroup;
  const points = (p) => {
    const [name, words] = [p.name.toLowerCase(), `${p.words} ${GROUPS[p.group].toLowerCase()}`.split(/[ ,]+/)];
    return typed.reduce((sum, w) => {
      const found = name.split(/[ ,()]+/).some((n) => n.startsWith(w)) ? 3 : words.some((x) => x.startsWith(w)) ? 2 : name.includes(w) ? 1 : -100;
      return sum + found;
    }, 0);
  };
  return inGroup.map((p) => [points(p), p]).filter(([n]) => n > 0).sort((a, b) => b[0] - a[0]).map(([, p]) => p);
}

/** The sized kinds that fit a search: "screw", "gear" … */
export const findSized = (text, groupName = null) => Object.keys(SIZED_CHOICES).filter((kind) => {
  const { fields, write } = SIZED_CHOICES[kind];
  const part = partOf(write(...fields.map((f) => f.value)));
  if (groupName && part.group !== groupName) return false;
  const words = `${part.name} ${part.words}`.toLowerCase().split(/[ ,()]+/);
  // "bearing 625", "magnet 6x3": the size is chosen afterwards. A number alone only finds what comes in just that size
  const sizes = SIZED_CHOICES[kind].fields.flatMap((f) => (f.options ?? []).map(([, label]) => String(label).toLowerCase().split(/[ (]/)[0]));
  const typed = text.toLowerCase().split(/[^a-z0-9.]+/).filter(Boolean);
  const isSize = (w) => /^(m?\d[\dx.]*(mm)?|x|mm)$/.test(w);
  const named = typed.some((w) => !isSize(w));
  return typed.every((w) => words.some((x) => x.startsWith(w)) || (isSize(w) && (named || (w.length > 2 && sizes.includes(w)))));
});
