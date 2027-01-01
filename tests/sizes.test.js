// Sizes on the model: typing one must give exactly that size, moving one side only.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCad } from '../src/cad/loadCad.js';
import { Modeler } from '../src/model/modeler.js';
import { drawingSizes } from '../src/model/dimensions.js';
import { boxGrips, cylinderGrips, drawingGrips, resizeTool } from '../src/model/sizeTool.js';
import { cylinderTool, boxTool, planeAcross, pushTool } from '../src/model/tools.js';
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

/** Changes a part with its tool, and gives how it is then. act(tool): gives new values. */
function resize(m, act, mirror = null) {
  const tool = resizeTool(1, m.describe(m.part(1)), () => mirror);
  act(tool);
  const [now, promised] = [tool.step(), tool.box()];
  m.commit({ ...now, ...(mirror && { mirror }) });
  const after = m.describe(m.part(1));
  for (const i of [0, 1, 2]) {
    near(after.min[i], promised.min[i], `low side ${i}`);
    near(after.max[i], promised.max[i], `high side ${i}`);
  }
  return after;
}
/** Drags a square by some mm: the one that points there, or "all". */
function drag(tool, way, mm) {
  const grip = tool.arrows().find((g) => (way === 'all' ? g.all : !g.all && length(sub(g.direction, way)) < 1e-6));
  const at = grip.at();
  Object.assign(tool.values, grip.onDrag(grip.value() + grip.rate * mm));
  near(length(sub(grip.at(), at)), Math.abs(mm), 'the square stays under the finger');
}

test('size: typed, with the side you choose', () => {
  for (const [i, side, min, max] of [[0, 'low', -30, 20], [0, 'high', -20, 30], [2, 'low', -30, 20], [2, 'high', 0, 50]]) {
    const after = resize(box(), (tool) => { tool.values.side = side; Object.assign(tool.values, tool.sizes()[i].set(50)); });
    assert.deepEqual([after.min[i], after.max[i]], [min, max], `${i} ${side}`);
    const field = resize(box(), (tool) => { const key = ['width', 'depth', 'height'][i]; Object.assign(tool.values, { side, [key]: 50 }); tool.changed(key); });
    assert.deepEqual(field.min, after.min, 'the same in the panel');
  }
});

test('size: several squares, and a hole stays round and as wide as it was', () => {
  const m = box();
  m.commit({ type: 'extrude', part: 1, frame: flatFrame([0, 0, 20], [0, 0, 1]), shapes: [{ kind: 'circle', x: 0, y: 0, diameter: 6 }], through: true });
  const after = resize(m, (tool) => { drag(tool, [1, 0, 0], 10); drag(tool, [-1, 0, 0], 3); drag(tool, [0, 0, 1], -5); drag(tool, [0, -1, 0], 2); });
  assert.deepEqual([after.min, after.max], [[-23, -17, 0], [30, 15, 15]]);
  near(after.faces.find((f) => f.hole).diameter, 6, 'the hole');
  near(after.volume, 53 * 32 * 15 - Math.PI * 9 * 15, 'volume');
  // The corner makes the hole bigger too
  const twice = resize(m, (tool) => { tool.values.percent = 200; tool.changed('percent'); });
  near(twice.faces.find((f) => f.hole).diameter, 12, 'hole');
  near(twice.min[2], 0, 'it stays on the floor');
});

test('size: sides first and then everything', () => {
  const after = resize(box(), (tool) => { drag(tool, [1, 0, 0], 10); drag(tool, 'all', 12); drag(tool, [0, 0, 1], 4); });
  assert.ok(after.max[2] > 24);
});

test('size: a cylinder gets another diameter and height, and stays round', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'cylinder', diameter: 20, height: 30, x: 7 });
  const after = resize(m, (tool) => { drag(tool, [1, 0, 0], 5); drag(tool, [0, 0, 1], 14); });
  assert.deepEqual([after.min, after.max], [[-8, -15, 0], [22, 15, 44]]);
  assert.equal(after.faces.filter((f) => f.kind === 'round').length, 1);
});

test('size: a table keeps its four feet on one level', () => {
  const m = box(60, 40, 10);
  const corners = [[-25, -15], [25, -15], [-25, 15], [25, 15]].map(([x, y]) => ({ kind: 'circle', x, y, diameter: 6 }));
  m.commit({ type: 'extrude', part: 1, frame: flatFrame([0, 0, 0], [0, 0, -1]), shapes: corners, distance: 20 });
  assert.equal(m.parts.length, 1);
  for (const [mirror, by] of [[null, 8], [null, -8], [planeAcross('x', 0), 8]]) {
    const after = resize(m, (tool) => drag(tool, [0, 0, -1], by), mirror);
    assert.equal(after.faces.filter((f) => f.kind === 'flat' && f.normal[2] < -0.99 && Math.abs(f.centre[2] - after.min[2]) < 1e-3).length, 4);
    m.undo();
  }
});

test('size: rounded edges, trays and steps come along with their side', () => {
  const m = box();
  const top = m.describe(m.part(1)).faces.find((f) => f.normal?.[2] > 0.99);
  m.commit({ type: 'edges', part: 1, edges: top.edges, style: 'round', size: 4 });
  const { volume, faces } = m.describe(m.part(1));
  for (const by of [15, -10]) {
    const after = resize(m, (tool) => drag(tool, [0, 0, 1], by));
    near(after.volume, volume + 40 * 30 * by, 'only the straight stretch changed');
    assert.equal(after.faces.length, faces.length, 'no new steps');
    m.undo();
  }
  const wider = resize(m, (tool) => { drag(tool, [1, 0, 0], 9); drag(tool, [0, 1, 0], -6); });
  assert.equal(wider.faces.length, faces.length);
  const tray = box();
  tray.commit({ type: 'inset', part: 1, face: tray.describe(tray.part(1)).faces.find((f) => f.normal?.[2] > 0.99).id, kind: 'pocket', inset: 3, depth: 15 });
  const deeper = resize(tray, (tool) => drag(tool, [0, 0, 1], 10));
  assert.ok(deeper.faces.some((f) => f.normal?.[2] > 0.99 && Math.abs(f.centre[2] - 5) < 1e-3), 'its floor stays where it is');
});

test('size: with the live mirror both sides move, and a twin gets the same size', () => {
  const mirror = planeAcross('x', 0);
  const after = resize(box(), (tool) => drag(tool, [-1, 0, 0], 6), mirror);
  assert.deepEqual([after.min[0], after.max[0]], [-26, 26]);
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 10, depth: 10, height: 10, x: 30, mirror });
  resize(m, (tool) => { drag(tool, [1, 0, 0], 5); drag(tool, [0, 0, 1], 5); drag(tool, 'all', 6); }, mirror);
  const [a, b] = m.parts.map((p) => m.describe(p));
  near(a.max[0], -b.min[0], 'outside');
  near(a.min[0], -b.max[0], 'inside');
  near(a.max[2], b.max[2], 'top');
});

test('size: too small says what fits, and a part without straight sides can still grow', () => {
  const m = box();
  m.commit({ type: 'extrude', part: 1, frame: flatFrame([0, -15, 10], [0, -1, 0]), shapes: [{ kind: 'circle', x: 0, y: 0, diameter: 6 }], through: true });
  const tool = resizeTool(1, m.describe(m.part(1)), () => null);
  drag(tool, [0, 0, 1], -12);
  assert.throws(() => m.preview(tool.step()), (error) => { near(tool.fitting(error.fits), 20 - Math.abs(error.fits), 'the size that fits'); return error.fits === -7; });
  assert.equal(tool.limit, 'height');
  assert.equal(tool.fitting(-7), 13);
  m.undo();
  m.commit({ type: 'rotate', parts: [1], axis: 'z', angle: 30 });
  const slanted = resizeTool(1, m.describe(m.part(1)), () => null);
  assert.equal(slanted.arrows().length, 3, 'below, above and the corner');
  const width = slanted.sizeNow(0);
  const after = resize(m, (t) => Object.assign(t.values, t.sizes()[0].set(2 * width)));
  near(after.max[2], 40, 'all of it');
  assert.throws(() => m.preview({ type: 'size', part: 1, scale: 1000, foot: [0, 0, 0] }), /0\.01 mm/);
});

test('size: squares on new parts and on drawings stay under the finger', () => {
  const check = (grips, values, ends) => {
    for (const grip of grips()) {
      const [at, was] = [grip.at(), grip.value()];
      Object.assign(values, grip.onDrag(was + (grip.rate ?? 1) * 4));
      near(length(sub(grip.at(), at.map((v, i) => v + 4 * grip.direction[i]))), 0, 'under the finger');
      Object.assign(values, grip.onDrag(-9));
      assert.ok(grip.value() > 0, 'never nothing');
      Object.assign(values, grip.onDrag(was));
      near(length(sub(grip.at(), at)), 0, 'and back');
    }
    if (ends) assert.equal(grips().length, ends);
  };
  const block = { width: 40, depth: 30, height: 20, x: 5, y: 1 };
  check(() => boxGrips(block), block, 5);
  const rod = { diameter: 20, height: 20, x: 5, y: 1 };
  check(() => cylinderGrips(rod), rod, 5);
  const frame = flatFrame([3, 4, 5], [1, 1, 1]);
  for (const [shape, count] of [[{ kind: 'rectangle', x: 1, y: 2, width: 12, height: 7, angle: 20 }, 4], [{ kind: 'circle', x: 1, y: 2, diameter: 9 }, 4],
    [{ kind: 'slot', x: 1, y: 2, length: 20, width: 6, angle: 30 }, 4], [{ kind: 'polygon', x: 0, y: 0, sides: 6, size: 10, angle: 10 }, 2]]) check(() => drawingGrips(frame, () => shape), shape, count);
  assert.deepEqual(drawingGrips(frame, () => ({ kind: 'outline', points: [] })), []);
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
