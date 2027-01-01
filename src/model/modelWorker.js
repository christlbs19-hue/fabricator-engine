// modelWorker.js — runs the modeler in the background, so the page never freezes while
// the CAD engine thinks. One question at a time, always one answer.

import { loadCad } from '../cad/loadCad.js';
import { Modeler, ModelError } from './modeler.js';
import { Builder } from './builder.js';
import { buildKit } from './actuatorKits.js';
import { HERE } from '../library/place.js';
import { nameOf } from './stepNames.js';
import { learn } from '../library/own.js';
import { factsAbout, listOf, lookInside, makeActuator, middleOf } from './makeActuator.js';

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
    holds: part.holds, // see attach.js
    material: part.material, // an id or numbers of your own, see parts/materials.js
    room: Boolean(part.of ? part.of.room : part.room), // was room cut for it?
    picture: onScreen.get(part.id) === part.shape ? null : modeler.describe(part),
  }));
  onScreen = new Map(modeler.parts.map((p) => [p.id, p.shape]));
  // The page gave each step it did an id, to know which one can be undone or redone now.
  const last = (list) => list.length > 0 && { name: nameOf(list.at(-1).what), id: list.at(-1).what.id };
  const names = (list) => list.map(({ what }) => nameOf(what));
  return { parts, select, undo: last(modeler.past), redo: last(modeler.future), steps: { before: names(modeler.past), after: names(modeler.future).reverse() } };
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
  /** Several steps back (by < 0) or forward at once. */
  go(m, { by }) { for (let n = Math.abs(by); n > 0; n--) { if (by < 0) m.undo(); else m.redo(); } return news(m, null); },
  measure: (m, { a, b }) => m.measure(a, b),
  save: (m, { ranges }) => m.save(ranges),
  learn(m, { own }) { learn(own); },
  /** "Make an actuator": built apart from the model. own: recipes it needs. */
  kit(m, { values, own }) {
    learn(own);
    const apart = new Modeler(m.cad);
    const made = buildKit(new Builder(apart), values);
    const parts = listOf(apart);
    const found = lookInside(parts);
    const { spec } = makeActuator({ name: 'My actuator', parts, shapes: apart.pack(parts.map((p) => p.id), HERE), place: HERE, kit: values, found, more: made.facts });
    learn([spec]);
    return { spec, facts: spec.facts, notes: made.notes };
  },
  /** "Save as actuator": what these parts can do together. That takes a moment, so it is done here. */
  look(m, { parts, joins }) {
    const { outputs, stuck, motors, notes, drive, ...found } = lookInside(listOf(m, parts), joins);
    return { outputs: outputs.map((o, i) => ({ name: o.name, facts: factsAbout({ ...found, outputs, motors, notes }, i) })), stuck: stuck.length > 0, motors: motors.length || (drive ? 1 : 0), notes };
  },
  /** The recipe of an actuator from these parts. place: where its middle is, if it was one before. */
  make(m, { parts: ids, joins, name, chosen, picture, place }) {
    const parts = listOf(m, ids);
    const middle = place ?? middleOf(parts);
    const made = makeActuator({ name, parts, shapes: m.pack(ids, middle), place: middle, joins, chosen, picture });
    return { ...made, place: middle };
  },
  load(m, { text }) { m.load(text); m.past = []; return { ...news(m, null), ranges: JSON.parse(text).ranges }; },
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
