// storage.js — keeps the model on this device, so closing the page loses nothing.
// WHY IndexedDB and not localStorage: a model can be bigger than localStorage allows.

import { familyOf, forgetOwn, keepOwn, keptActuators, learn, specOf } from '../library/own.js';

const open = () => new Promise((resolve, reject) => {
  const request = indexedDB.open('fabricator-model', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('models');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function use(mode, action) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('models', mode);
      const request = action(transaction.objectStore('models'));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export const read = (key) => use('readonly', (store) => store.get(key));
/** Several things in one go: all of them or none. A value that is undefined is deleted. */
export const change = (entries) => use('readwrite', (store) => {
  let last = null;
  for (const [key, value] of Object.entries(entries)) last = value === undefined ? store.delete(key) : store.put(value, key);
  return last ?? store.count();
});

export const saveModel = (text) => change({ current: text });
export async function loadModel() {
  const text = await read('current');
  learnFrom(text);
  return text;
}
/** Your own motors in the text of a model. */
export function learnFrom(text) {
  try { learn(JSON.parse(text).own); } catch { /* it is said when it is opened */ }
}

// ---- Your own actuators: their shapes don't fit in localStorage, see library/own.js ----------

const nameOf = (id) => `actuator ${id}`;
/** Into "My own". instead: the id of the one it replaces there. Gives false if this device refuses. */
export async function keepPart(spec, instead = null) {
  try {
    if (spec.parts) await change({ [nameOf(spec.id)]: familyOf(spec), ...(instead && instead !== spec.id && { [nameOf(instead)]: undefined }) });
  } catch { return false; }
  return keepOwn(spec, instead);
}
export async function forgetPart(id) {
  forgetOwn(id);
  if (specOf(id)?.parts) await change({ [nameOf(id)]: undefined }).catch(() => {});
}
/** Reads the actuators of "My own", so that partOf() knows them. Gives their recipes. */
export async function loadActuators() {
  const specs = (await Promise.all(keptActuators().map((id) => read(nameOf(id)).catch(() => null)))).flat().filter(Boolean); // each with the own motors in it
  learn(specs);
  return specs;
}

/** A part got another material on the Machine page: the model has to know it too, or the two pages say different things. */
export async function keepMaterial(id, material) {
  const [text, record] = [await read('current'), await read('machine')];
  const put = (holder) => ({ ...holder, parts: holder.parts.map((p) => (p.id === id && !p.real ? { ...p, material } : p)) });
  await change({ ...(text && { current: JSON.stringify(put(JSON.parse(text))) }), ...(record && { machine: put(record) }) });
}

/** The same model for the Machine page: only shapes and places (see machine/record.js). */
export const saveRecord = (record) => change({ machine: record });
export async function loadRecord() {
  const record = await read('machine');
  learn(record?.own); // its own motors, before anyone asks for them
  return record;
}
