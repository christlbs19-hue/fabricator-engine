// Finding your way on the Model page: the box that chooses, the list of parts, going back several steps.
import assert from 'node:assert/strict';
import test from 'node:test';
import { partsIn } from '../src/model/boxSelect.js';
import { rowsOf } from '../src/model/partList.js';
import { findGoals } from '../src/model/toolFinder.js';
import { Builder } from './machineHelp.js';

const line = (x1, y1, x2, y2, behind = false) => [{ x: x1, y: y1, behind }, { x: x2, y: y2, behind }];
const square = (x, y, size) => [line(x, y, x + size, y), line(x + size, y, x + size, y + size), line(x + size, y + size, x, y + size), line(x, y + size, x, y)];

test('a box to the right takes what is inside, to the left also what it touches', () => {
  const parts = [[1, square(10, 10, 20)], [2, square(50, 10, 20)], [3, square(200, 200, 20)], [4, square(0, 0, 300)], [5, square(12, 12, 5).map(([a, b]) => [{ ...a, behind: true }, b])], [6, []]];
  const box = { left: 5, right: 60, top: 5, bottom: 60 };
  assert.deepEqual(partsIn(box, parts, false), [1]);
  assert.deepEqual(partsIn(box, parts, true), [1, 2]);
  // A line that only passes through, with both ends outside
  assert.deepEqual(partsIn(box, [[7, [line(0, 30, 100, 30)]], [8, [line(0, 0, 4, 100)]], [9, [line(0, 70, 70, 0)]]], true), [7, 9]);
});

test('the list shows a saved actuator as one, with its parts inside', () => {
  const of = (copy, name) => ({ copy, name });
  const rows = rowsOf(new Map([[1, { name: 'Plate' }], [2, { name: 'Gear', of: of(1, 'Joint') }], [3, { name: 'Ring', of: of(1, 'Joint') }], [4, { name: 'Gear', of: of(2, 'Joint') }]]));
  assert.deepEqual(rows.map((r) => [r.name, r.ids]), [['Plate', [1]], ['Joint', [2, 3]], ['Joint', [4]]]);
  assert.deepEqual(rows[1].inside.map((r) => r.name), ['Gear', 'Ring']);
});

test('several steps back and forward give the same shapes again', () => {
  const b = new Builder();
  const a = b.plate(20, 20, 5);
  b.plate(10, 10, 5, { at: [40, 0, 0] });
  b.m.commit({ type: 'material', parts: [a], material: 'steel' });
  const now = b.m.parts;
  for (let i = 0; i < 9; i++) b.m.undo(); // more than there are
  assert.equal(b.m.parts.length, 0);
  for (let i = 0; i < 9; i++) b.m.redo();
  assert.equal(b.m.parts, now);
});

test('you find the new things in your own words', () => {
  for (const [typed, title] of [['unhide', 'Show parts again that I hid'], ['x-ray', 'See what is inside'], ['blender mouse', 'Other mouse buttons, like in Blender or Fusion'], ['steel', 'Choose what it is made of'], ['history', 'Go back several steps']]) {
    assert.equal(findGoals(typed)[0]?.title, title, typed);
  }
});
