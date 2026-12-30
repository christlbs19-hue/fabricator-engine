// own.js — the parts you made yourself: motors with your numbers, and actuators.
//
// Every page asks catalogue.js for a part by its id, so your parts are found the same way. What is
// kept here is only the recipe ("spec"); catalogue.js makes the card from it.
//
// A recipe never changes: its id is made from what is in it. Another number gives another id. That is
// why Undo, other projects and files always find exactly the motor they were made with. Files carry the
// recipes of all own parts they use (see specsOf), so they also work on another device.

import { cleanForm } from './ownMotor.js';

const KEY = 'fabricator-own';
const known = new Map(); // id → spec
const listeners = [];

export const isOwn = (id) => typeof id === 'string' && id.startsWith('mine-');
export const specOf = (id) => known.get(id) ?? null;

/** A short number from a text, always the same for the same text. */
function hash(text) {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${(b >>> 0).toString(36)}${(a >>> 0).toString(36)}`;
}

/** Names go into programs as a remark and into file names, so: one line, not too long. */
// eslint-disable-next-line no-control-regex
export const cleanName = (name) => String(name ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim().slice(0, 50) || 'My motor';

/** The recipe of a motor: { id, name, form }. form: see ownMotor.js. */
export function motorSpec(name, form) {
  const spec = { name: cleanName(name), form: cleanForm(form) };
  return { id: `mine-${hash(JSON.stringify(spec))}`, ...spec };
}

/** Get to know recipes: from a file, from this device, or just made. What makes no sense is left out. */
export function learn(specs) {
  for (const raw of Array.isArray(specs) ? specs : []) {
    if (!raw?.form || known.has(raw.id)) continue;
    let spec = null;
    try { spec = motorSpec(raw.name, raw.form); } catch { continue; }
    // A recipe of an older version may give another id now; the file still asks for the old one.
    if (/^mine-[a-z0-9]{1,30}$/.test(raw.id)) spec.id = raw.id;
    known.set(spec.id, spec);
    for (const tell of listeners) tell(spec);
  }
}

/** Calls act for every recipe that is known, and for each new one. */
export function whenOwn(act) {
  listeners.push(act);
  for (const spec of known.values()) act(spec);
}

/** The recipes behind these ids, for a file. Undefined if there are none: then the file stays as it was. */
export function specsOf(ids) {
  const found = [...new Set(ids)].filter(isOwn).map(specOf).filter(Boolean);
  return found.length ? found : undefined;
}

// ---- Your own library, on this device -----------------------------------------------------------

const readKept = () => { try { return JSON.parse(globalThis.localStorage?.getItem(KEY)) ?? []; } catch { return []; } };
const writeKept = (specs) => { try { localStorage.setItem(KEY, JSON.stringify(specs)); return true; } catch { return false; } };

/** What is in "My own" in the library, newest first. */
export function keptSpecs() {
  const kept = readKept();
  learn(kept);
  return kept.map((s) => specOf(s?.id)).filter(Boolean);
}

/** Keep one. instead: the id of the one it replaces in the list. */
export function keepOwn(spec, instead = null) {
  learn([spec]);
  return writeKept([spec, ...readKept().filter((s) => s.id !== spec.id && s.id !== instead)]);
}
/** Out of the list. Machines that use it keep it. */
export const forgetOwn = (id) => writeKept(readKept().filter((s) => s.id !== id));

learn(readKept());
