// modelWorker.js — runs the modeler in the background, so the page never freezes while
// the CAD engine thinks. One question at a time, always one answer.

import { loadCad } from '../cad/loadCad.js';
import { Modeler, ModelError } from './modeler.js';
import { nameOf } from './stepNames.js';
import { learn } from '../library/own.js';

const ready = loadCad().then((cad) => new Modeler(cad));
let onScreen = new Map(); // part id → the shape the page already has

/** All parts; the picture only for those that changed. */
function news(modeler, select) {
  const parts = modeler.parts.map((part) => ({
    id: part.id,
    name: part.name,
    on: part.on, // see riders.js
    of: part.of, // the saved actuator that it belongs to, see modeler.js
    was: part.was,
    room: Boolean(part.of ? part.of.room : part.room), // was room cut for it?
    picture: onScreen.get(part.id) === part.shape ? null : modeler.describe(part),
  }));
  onScreen = new Map(modeler.parts.map((p) => [p.id, p.shape]));
  // The page gave each step it did an id, to know which one can be undone or redone now.
  const last = (list) => list.length > 0 && { name: nameOf(list.at(-1).what), id: list.at(-1).what.id };
  return { parts, select, undo: last(modeler.past), redo: last(modeler.future) };
}

const ANSWERS = {
  commit(m, { step, id }) {
    const select = m.commit(step);
    m.past.at(-1).what = { ...step, id };
    return news(m, select);
  },
  preview(m, { step }) {
    const { parts } = m.preview(step);
    const same = new Set(m.parts.map((p) => p.shape));
    return {
      hide: m.parts.filter((p) => !parts.some((q) => q.shape === p.shape)).map((p) => p.id),
      pictures: parts.filter((p) => !same.has(p.shape)).map((p) => m.describe(p)),
    };
  },
  undo(m) { m.undo(); return news(m, null); },
  redo(m) { m.redo(); return news(m, null); },
  measure: (m, { a, b }) => m.measure(a, b),
  save: (m) => m.save(),
  pack: (m, { parts, place }) => m.pack(parts, place),
  learn(m, { own }) { learn(own); },
  load(m, { text }) { m.load(text); m.past = []; return news(m, null); },
  async open(m, { file }) { await m.openSTEP(file); return news(m, null); },
  stl: (m, { parts }) => m.exportSTL(parts),
  step: (m, { parts }) => m.exportSTEP(parts),
};

self.onmessage = async ({ data }) => {
  try {
    self.postMessage({ answer: await ANSWERS[data.what](await ready, data) });
  } catch (error) {
    if (!(error instanceof ModelError)) console.error(error);
    self.postMessage({ fits: error.fits, error: error instanceof ModelError ? error.message : `Something went wrong: ${error.message ?? error}` });
  }
};
