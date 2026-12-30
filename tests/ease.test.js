// Checks the shortcuts of the modelling page: holes, edges alike, lining up, names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCad } from '../src/cad/loadCad.js';
import { Modeler } from '../src/model/modeler.js';
import { align } from '../src/model/align.js';
import { alikeEdges } from '../src/model/alike.js';
import { holesTool } from '../src/model/holesTool.js';

const cad = await loadCad();
const near = (a, b, what = 'value', by = 1e-3) => assert.ok(Math.abs(a - b) < by * Math.max(1, Math.abs(b)), `${what}: ${a} instead of ${b}`);
const top = (picture) => picture.faces.filter((f) => f.kind === 'flat' && f.normal[2] > 0.99).sort((a, b) => b.centre[2] - a.centre[2])[0];

/** A plate of 60 × 40 × 10 mm with the holes tool open on its top. */
function plate(touched = null) {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 60, depth: 40, height: 10 });
  const picture = m.describe(m.part(1));
  return { m, picture, tool: holesTool(1, top(picture), picture, touched, () => 1) };
}
const volume = (m) => cad.measureVolume(m.part(1).shape);
const round = (d, h) => (Math.PI * d * d * h) / 4;

test('holes: four M3 holes in the corners take away exactly four rods', () => {
  const { m, tool } = plate();
  tool.values.where = 'corners';
  assert.deepEqual(tool.spots, [[-25, -15], [25, -15], [25, 15], [-25, 15]]);
  m.commit(tool.step());
  near(volume(m), 24000 - 4 * round(3.4, 10));
  const holes = m.describe(m.part(1)).faces.filter((f) => f.hole);
  assert.deepEqual(holes.map((f) => f.diameter), [3.4, 3.4, 3.4, 3.4]);
});

test('holes: room for a round head and for a slanted head', () => {
  for (const head of ['sunk', 'slanted']) {
    const { m, tool } = plate([0, 0, 10]);
    Object.assign(tool.values, { head });
    m.commit(tool.step());
    const [r, R] = [1.7, tool.head.diameter / 2];
    const extra = head === 'sunk' ? round(2 * R, 3.25) - round(3.4, 3.25)
      : (Math.PI * (R - r) * (R * R + R * r + r * r)) / 3 - round(3.4, R - r); // a cone without its tip
    near(volume(m), 24000 - round(3.4, 10) - extra, head);
  }
});

test('holes: not through, on a side wall, and refused where there is nothing', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 60, depth: 40, height: 10 });
  const picture = m.describe(m.part(1));
  const side = picture.faces.find((f) => f.normal[0] > 0.99);
  const tool = holesTool(1, side, picture, [30, 3, 5], () => 1);
  Object.assign(tool.values, { through: false, depth: 8, fit: 'bite' });
  m.commit(tool.step());
  near(volume(m), 24000 - round(2.5, 8));
  const wall = m.describe(m.part(1)).faces.find((f) => f.hole);
  near(wall.base[1], 3);
  near(wall.base[2], 5);
  const again = m.describe(m.part(1)).faces.find((f) => f.normal?.[0] < -0.99);
  assert.throws(() => m.preview({ type: 'holes', part: 1, face: again.id, spots: [[90, 0]], diameter: 3, depth: null, head: null }), /nothing to drill/);
  assert.throws(() => m.preview({ type: 'holes', part: 1, face: again.id, spots: [[0, 0]], diameter: 3, depth: 2, head: { kind: 'sunk', diameter: 6, depth: 3 } }), /deeper than 3 mm/);
});

test('holes: taps add and take away, and catch on the middle and on each other', () => {
  const { tool, picture } = plate([12.3, 0.8, 10]);
  assert.deepEqual(tool.spots, [[12, 0]], 'whole mm from the side, and on the middle line');
  tool.useTap([-20.4, 11.7, 10], 2);
  assert.deepEqual(tool.spots, [[12, 0], [-20, 12]]);
  tool.useTap([11.6, 12.4, 10], 2);
  assert.deepEqual(tool.spots.at(-1), [12, 12], 'under the first and next to the second');
  tool.useTap([12, 1, 10], 2);
  assert.equal(tool.spots.length, 2, 'the first one is gone');
  const [fromSide] = tool.sizes();
  assert.equal(fromSide.value(), 18);
  Object.assign(tool.values, fromSide.set(5));
  assert.deepEqual(tool.spots.at(-1), [25, 12]);
  // Corners that were cut off get no hole.
  tool.values.where = 'corners';
  tool.values.inset = 5;
  assert.equal(tool.spots.length, 4);
  const m = new Modeler(cad);
  m.commit({ type: 'cylinder', diameter: 40, height: 5 });
  const disc = m.describe(m.part(1));
  const other = holesTool(1, top(disc), disc, null, () => 1);
  Object.assign(other.values, { where: 'corners', inset: 2 });
  assert.equal(other.step(), null, 'a disc has no corners');
  assert.ok(picture.faces.every((f) => f.edges.length === 4));
  const { m: drilled, tool: drill } = plate();
  drilled.commit(drill.step());
  const after = top(drilled.describe(drilled.part(1)));
  assert.deepEqual([after.edges.length, after.outline.length], [5, 4], 'the rim of a hole is no outline');
});

test('holes: with the live mirror each hole comes twice, and corners stay four', () => {
  const mirror = { origin: [0, 0, 0], normal: [1, 0, 0] };
  const { m, tool } = plate([-20, 5, 10]);
  m.commit({ ...tool.step(), mirror });
  near(volume(m), 24000 - 2 * round(3.4, 10));
  const { m: n, tool: corners } = plate();
  corners.values.where = 'corners';
  n.commit({ ...corners.step(), mirror });
  near(volume(n), 24000 - 4 * round(3.4, 10));
});

test('edges alike: the four upright ones of a box, and both rims of a hole', () => {
  const { m, picture } = plate();
  const upright = picture.edges.find((e) => e.length === 10);
  assert.equal(alikeEdges(picture, upright.id).length, 4);
  m.commit({ type: 'edges', part: 1, edges: alikeEdges(picture, upright.id), style: 'round', size: 5 });
  near(volume(m), 24000 - (4 - Math.PI) * 25 * 10);
  const { m: n, tool: drill } = plate();
  n.commit(drill.step());
  const drilled = n.describe(n.part(1));
  assert.equal(alikeEdges(drilled, drilled.faces.find((f) => f.hole).rims.find((id) => drilled.edges.some((e) => e.id === id))).length, 2);
});

test('lining up: sides, middles, and only when it is close', () => {
  const box = { min: [0, 0, 0], max: [10, 10, 10] };
  const other = { min: [30, 0, 0], max: [50, 40, 20] };
  assert.deepEqual(align(box, [19.4, 0, 0], [0], [other], 1).at, { 0: 20 }, 'side against side');
  assert.deepEqual(align(box, [35.3, 14.2, 0], [0, 1], [other], 1).at, { 0: 35, 1: 15 }, 'middle on middle');
  assert.deepEqual(align(box, [23, 0, 0], [0], [other], 1), { at: {}, lines: [] });
  assert.equal(align(box, [19.4, 0, 0], [0], [other], 1).lines.length, 2);
});

test('cut can keep the other part, and a part can get a name', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 20, depth: 20, height: 10 });
  m.commit({ type: 'cylinder', diameter: 8, height: 10 });
  m.commit({ type: 'cut', parts: [1, 2], keep: true });
  assert.equal(m.parts.length, 2);
  near(volume(m), 4000 - round(8, 10));
  assert.deepEqual(m.commit({ type: 'rename', part: 1, name: '  Arm ' }), { parts: [1] });
  assert.equal(m.part(1).name, 'Arm');
  assert.throws(() => m.preview({ type: 'rename', part: 1, name: ' ' }), /needs a name/);
});
