// Names of steps, changing the last step, and finding tools by goal.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCad } from '../src/cad/loadCad.js';
import { Modeler } from '../src/model/modeler.js';
import { nameOf } from '../src/model/stepNames.js';
import { findGoals } from '../src/model/toolFinder.js';

const cad = await loadCad();
const volume = (m) => m.describe(m.parts[0]).volume;

test('every step of the modeler has a name', () => {
  const steps = Object.getOwnPropertyNames(Modeler.prototype).filter((n) => n.startsWith('do_')).map((n) => n.slice(3));
  for (const type of steps) assert.notEqual(nameOf({ type, parts: [1] }), 'Step', type);
  assert.equal(nameOf({ type: 'push', distance: -5 }), 'Push in 5 mm');
  assert.equal(nameOf({ type: 'edges', style: 'round', size: 2.5 }), 'Round 2.5 mm');
  assert.equal(nameOf({ type: 'delete', parts: [1, 2] }), 'Delete 2 parts');
});

test('undo and redo keep the names, and the last step can be done again with other numbers', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 40, depth: 30, height: 20 });
  const edges = m.describe(m.parts[0]).edges.filter((e) => e.length === 20).slice(0, 1).map((e) => e.id);
  const round = { type: 'edges', part: 1, edges, style: 'round', size: 5 };
  m.commit(round);
  const rounded = volume(m);
  assert.equal(nameOf(m.past.at(-1).what), 'Round 5 mm');
  m.undo();
  assert.equal(nameOf(m.future.at(-1).what), 'Round 5 mm');
  assert.equal(volume(m), 24000);

  // Trying another size and then cancelling: redo must still bring the old step back.
  m.preview({ ...round, size: 8 });
  m.redo();
  assert.equal(volume(m), rounded);

  // Really changing it: the same edge id is still good after undo.
  m.undo();
  m.commit({ ...round, size: 8 });
  assert.ok(Math.abs(volume(m) - (24000 - (1 - Math.PI / 4) * 64 * 20)) < 1e-3);
  assert.equal(m.past.length, 2, 'it took the place of the old step');
  assert.equal(m.future.length, 0);
});

test('tools are found by what you want to make', () => {
  const first = {
    'make a hole': 'Make a hole', 'drill': 'Make a hole', 'soft corners': 'Soft corners', rounding: 'Soft corners', fillet: 'Soft corners',
    chamfer: 'Cut the corners off', tray: 'Make a tray, box or case', shell: 'Make a tray, box or case', 'lean the walls': 'Lean the walls',
    pipe: 'Pipe, handle or hook', wheel: 'Wheel, knob or bottle', mirror: 'Mirrored copy', 'both sides': 'Same on both sides', array: 'Many of the same',
    'will it break': 'Will it break?', stl: 'Print it', print: 'Print it', union: 'Make one part out of several', resize: 'Make it bigger or smaller',
  };
  for (const [typed, title] of Object.entries(first)) assert.equal(findGoals(typed)[0]?.title, title, typed);
  assert.deepEqual(findGoals('banana'), []);
  assert.ok(findGoals('').length > 20, 'nothing typed: show all');
});
