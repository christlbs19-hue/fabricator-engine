// modelWorker.js — runs the modeler in the background, so the page never freezes while
// the CAD engine thinks. One question at a time, always one answer.

import { loadCad } from '../cad/loadCad.js';
import { Modeler, ModelError } from './modeler.js';

const ready = loadCad().then((cad) => new Modeler(cad));
let onScreen = new Map(); // part id → the shape the page already has

/** All parts; the picture only for those that changed. */
function news(modeler, select) {
  const parts = modeler.parts.map((part) => ({
    id: part.id,
    name: part.name,
    picture: onScreen.get(part.id) === part.shape ? null : modeler.describe(part),
  }));
  onScreen = new Map(modeler.parts.map((p) => [p.id, p.shape]));
  return { parts, select, canUndo: modeler.past.length > 0, canRedo: modeler.future.length > 0 };
}

const ANSWERS = {
  commit: (m, { step }) => news(m, m.commit(step)),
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
