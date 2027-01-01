// materials.js — what parts can be made of. SI units. The numbers are in materialData.js.
//
// stiffness: how hard it is to bend (Young's modulus, Pa).
// limit: the stress we count as "too much" (Pa). For the printed plastics this is well below
//   the datasheet strength, because printed parts are weaker than solid plastic.
// grip, bounce: see touch.js.

import { GROUPS, ROWS } from './materialData.js';

const FAILS = {
  breaks: { fails: 'Breaks', wouldFail: 'would break' },
  bends: { fails: 'Bends for good', wouldFail: 'would bend for good' },
  tears: { fails: 'Tears', wouldFail: 'would tear' },
  splits: { fails: 'Splits', wouldFail: 'would split' },
  crushes: { fails: 'Is crushed', wouldFail: 'would be crushed' },
};

export { GROUPS };
export const MATERIALS = Object.fromEntries(Object.entries(ROWS).flatMap(([group, rows]) => rows.map(([id, name, density, gpa, mpa, way, hardness, grip, bounce, hot, color, more]) => [id, {
  id, group, name, density, stiffness: gpa * 1e9, limit: mpa * 1e6, way, ...FAILS[way], hardness, grip, bounce, hot, color, printed: group === 'print', ...more,
}])));

/** What a part is made of as long as nobody chose anything. */
export const USUAL = 'pla';
/** For pages with a short choice: the bracket and the walking robot. */
export const FEW = [['pla', 'PLA'], ['petg', 'PETG'], ['nylon', 'Nylon'], ['aluminium', 'Aluminium']];

// How much a material gets thinner when stretched (Poisson's ratio). It differs a little
// per material (0.2–0.5), but it hardly changes the stress, so we use one value. That
// makes changing the material instant.
export const POISSON = 0.35;

// Neodymium magnets are pressed powder: hard, and they break like a cup (typical values of makers).
// Not on the list: "Magnet" on the Model page makes them, because they need a north side.
const MAGNET = { id: 'magnet', name: 'a neodymium magnet', group: 'hard', density: 7500, stiffness: 160e9, limit: 75e6, way: 'breaks', ...FAILS.breaks, hardness: 'Mohs 6', grip: 0.4, bounce: 0.4, hot: 80, color: '#aab1ba', printed: false };

// ---- Your own materials ---------------------------------------------------------------------------------
//
// A part keeps the numbers themselves, not a name: so a saved project or actuator also works on another device.

/** What you can set: [least, most], in the units of the page. */
export const LIMITS = { density: [1, 30000], stiffness: [0.00001, 2000], limit: [0.001, 20000], grip: [0.01, 3], bounce: [0, 0.95] };
const UNITS = { density: 1, stiffness: 1e9, limit: 1e6, grip: 1, bounce: 1 };
const has = (list, key) => typeof key === 'string' && Object.hasOwn(list, key);

/** Only what belongs there, or null: it may come from a file of somebody else. An id, or { name, like, density, … }. */
export function cleanMaterial(m) {
  if (has(MATERIALS, m)) return m;
  if (!m || typeof m !== 'object' || !has(MATERIALS, m.like)) return null;
  const made = { name: String(m.name ?? '').trim().slice(0, 40) || 'My material', like: m.like };
  for (const [key, [least, most]] of Object.entries(LIMITS)) {
    if (!Number.isFinite(m[key])) return null;
    made[key] = Math.min(most, Math.max(least, m[key]));
  }
  return made;
}

const made = new Map(); // text of an own material → its card
/** The card of an id or of an own material. Anything unknown counts as the usual one. */
export function cardOf(material) {
  if (has(MATERIALS, material)) return MATERIALS[material];
  const own = cleanMaterial(material);
  if (!own) return MATERIALS[USUAL];
  const text = JSON.stringify(own);
  if (!made.has(text)) made.set(text, { ...MATERIALS[own.like], note: `Your own, made from ${MATERIALS[own.like].name}.`, id: null, own, name: own.name, ...Object.fromEntries(Object.entries(UNITS).map(([key, times]) => [key, own[key] * times])) });
  return made.get(text);
}

/** The numbers of a card, as you can change them. */
export const numbersOf = (card) => Object.fromEntries(Object.entries(UNITS).map(([key, times]) => [key, Number((card[key] / times).toPrecision(6))]));

/**
 * What a part of your own is made of. materials: { part id: name }, chosen on the Machine page before parts
 * had their own. Something you made iron (magnetTool.js) is soft iron, unless it has a material that a magnet pulls.
 */
export function materialOf(part, materials) {
  if (part.magnet?.kind === 'magnet') return MAGNET;
  const mine = cardOf(part.material ?? materials?.[part.id]);
  return part.magnet?.kind === 'iron' && !mine.iron ? MATERIALS.iron : mine;
}
