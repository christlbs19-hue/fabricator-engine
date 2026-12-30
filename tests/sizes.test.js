// Sizes on the model: typing one must give exactly that size, moving one side only.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCad } from '../src/cad/loadCad.js';
import { Modeler } from '../src/model/modeler.js';
import { drawingSizes } from '../src/model/dimensions.js';
import { cylinderTool, boxTool, planeAcross, pushTool, sideTool } from '../src/model/tools.js';
import { flatFrame, length, sub } from '../src/model/vec.js';
import { calculate, isSum } from '../src/ui/sums.js';

const cad = await loadCad();
const near = (a, b, why = '') => assert.ok(Math.abs(a - b) < 1e-3, `${why}: ${a}, expected ${b}`);
const facing = (picture, normal) => picture.faces.find((f) => f.kind === 'flat' && length(sub(f.normal, normal)) < 1e-3);
const long = ({ from, to }) => length(sub(to, from));

function box(width = 40, depth = 30, height = 20) {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width, depth, height });
  return m;
}

/** Type a size on the model, press ✓, and check that its lines are as long as it says. */
function type(m, tool, value, mirror = null) {
  const [size] = tool.sizes();
  Object.assign(tool.values, size.set(value));
  near(size.value(), value, 'the label');
  for (const line of size.lines()) near(long(line), value, 'its line');
  m.commit({ ...tool.step(), ...(mirror && { mirror }) });
  return m.describe(m.part(1));
}

test('sums: worked out right, and nothing else accepted', () => {
  const right = { '50-8': 42, '3*12.5': 37.5, '(80-4)/2': 38, '3,5': 3.5, '-4': -4, '2×3÷4': 1.5, '8−3−2': 3, '1+2*3': 7, '10 mm': 10, '2-(3-(4-5))': -2 };
  for (const [text, answer] of Object.entries(right)) assert.equal(calculate(text), answer, text);
  for (const text of ['', ' ', '50-', '*3', '1.2.3', '(3', '3)', '4 4', '5/0', 'abc', 'alert(1)', '1e9', '()']) assert.equal(calculate(text), null, text);
  assert.ok(isSum('50-8') && !isSum('-4') && !isSum('42'));
});

test('sizes: a typed size moves the tapped face, and the far side stays', () => {
  const m = box();
  const before = m.describe(m.part(1));
  const tool = pushTool(1, facing(before, [1, 0, 0]), before, () => null);
  assert.equal(tool.sizes()[0].value(), 40);
  const after = type(m, tool, 55.5);
  assert.deepEqual([after.min, after.max], [[-20, -15, 0], [35.5, 15, 20]]);
});

test('sizes: inside a hollow box you see and change the wall thickness', () => {
  const m = box();
  m.commit({ type: 'shell', part: 1, face: facing(m.describe(m.part(1)), [0, 0, 1]).id, thickness: 2 });
  const before = m.describe(m.part(1));
  const inner = before.faces.find((f) => f.kind === 'flat' && f.normal[0] === 1 && f.centre[0] < 0);
  const tool = pushTool(1, inner, before, () => null);
  near(tool.sizes()[0].value(), 2, 'wall');
  const after = type(m, tool, 5);
  assert.deepEqual([after.min, after.max], [before.min, before.max], 'the outside stays');
  near(before.volume - after.volume, -3 * 26 * 18, 'more wall');
});

test('sizes: with the live mirror the typed size is still exact', () => {
  const mirror = planeAcross('x', 0);
  const m = box();
  const before = m.describe(m.part(1));
  const after = type(m, pushTool(1, facing(before, [1, 0, 0]), before, () => mirror), 60, mirror);
  assert.deepEqual([after.min[0], after.max[0]], [-30, 30], 'both sides move');
  // The top isn't mirrored by this, so it moves alone.
  const up = type(m, pushTool(1, facing(after, [0, 0, 1]), after, () => mirror), 25, mirror);
  assert.equal(up.max[2], 25);
});

test('sizes: slanted faces, holes and posts', () => {
  const m = box();
  const edge = m.describe(m.part(1)).edges.find((e) => e.length === 30);
  m.commit({ type: 'edges', part: 1, edges: [edge.id], style: 'bevel', size: 5 });
  const before = m.describe(m.part(1));
  const slant = before.faces.find((f) => f.kind === 'flat' && f.normal.every((v) => Math.abs(v) < 0.9));
  const tool = pushTool(1, slant, before, () => null);
  const size = tool.sizes()[0].value();
  near(size, (40 + 20 - 5) / Math.SQRT2, 'corner to corner');
  const after = type(m, tool, size - 1);
  assert.ok(after.volume < before.volume);

  const holed = box();
  holed.commit({ type: 'extrude', part: 1, frame: flatFrame([0, 0, 20], [0, 0, 1]), shapes: [{ kind: 'circle', x: 0, y: 0, diameter: 6 }], through: true });
  const picture = holed.describe(holed.part(1));
  const wider = type(holed, pushTool(1, picture.faces.find((f) => f.hole), picture, () => null), 8);
  near(wider.volume, 24000 - Math.PI * 16 * 20, 'hole of 8');
  near(wider.faces.find((f) => f.hole).diameter, 8, 'diameter');
});

test('sizes: width, depth and height of a whole part, with the side you choose', () => {
  for (const [i, which, min, max] of [[0, 'low', -30, 20], [0, 'high', -20, 30], [2, 'low', -30, 20], [2, 'high', 0, 50]]) {
    const m = box();
    const tool = sideTool(1, m.describe(m.part(1)), i, () => null);
    tool.values.side = which;
    const after = type(m, tool, 50);
    assert.deepEqual([after.min[i], after.max[i]], [min, max], `${i} ${which}`);
  }
  const rod = new Modeler(cad);
  rod.commit({ type: 'cylinder', diameter: 20, height: 30 });
  const picture = rod.describe(rod.part(1));
  assert.equal(sideTool(1, picture, 0, () => null), null, 'a round side can’t be moved');
  assert.equal(type(rod, sideTool(1, picture, 2, () => null), 44).max[2], 44);
});

test('sizes: new parts and drawings show lines as long as their numbers', () => {
  for (const tool of [boxTool(() => 5), cylinderTool(() => 5)]) {
    for (const size of tool.sizes()) {
      Object.assign(tool.values, size.set(33));
      for (const line of size.lines()) near(long(line), 33, `${tool.title}, ${size.label}`);
    }
  }
  const frame = flatFrame([3, 4, 5], [1, 1, 1]);
  const at = { x: 2, y: 1, angle: 30 };
  for (const shape of [
    { kind: 'rectangle', x: 0, y: 0, width: 12, height: 7 }, { kind: 'circle', x: 1, y: 2, diameter: 9 },
    { kind: 'slot', ...at, length: 20, width: 6 }, { kind: 'polygon', ...at, sides: 6, size: 10 },
  ]) {
    const sizes = drawingSizes(frame, () => shape);
    assert.ok(sizes.length);
    for (const size of sizes) {
      Object.assign(shape, size.set(size.value() + 1));
      for (const line of size.lines()) near(long(line), size.value(), `${shape.kind}, ${size.label}`);
    }
  }
  assert.deepEqual(drawingSizes(frame, () => ({ kind: 'outline', points: [] })), []);
});
