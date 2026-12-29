// Checks the modelling tool without a screen. Start with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCad } from '../src/cad/loadCad.js';
import { GROUND, linesCross, Modeler } from '../src/model/modeler.js';
import { flatFrame } from '../src/model/vec.js';

const cad = await loadCad();
const near = (a, b, what = 'value') => assert.ok(Math.abs(a - b) < 1e-3 * Math.max(1, Math.abs(b)), `${what}: ${a} instead of ${b}`);
const volume = (m) => m.parts.reduce((sum, p) => sum + cad.measureVolume(p.shape), 0);
const face = (m, id, wanted) => m.describe(m.part(id)).faces.find(wanted);
const looks = (x, y, z) => (f) => f.kind === 'flat' && Math.hypot(f.normal[0] - x, f.normal[1] - y, f.normal[2] - z) < 1e-6;
const frameOf = (f) => flatFrame(f.centre, f.normal);

/** A box of 60 × 40 × 10 mm, part 1. */
function plate() {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 60, depth: 40, height: 10 });
  return m;
}

test('model: pushing and pulling every side of a box changes exactly that size', () => {
  const sides = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  for (const n of sides) {
    for (const distance of [7, -3]) {
      const m = plate();
      const select = m.commit({ type: 'push', part: 1, face: face(m, 1, looks(...n)).id, distance });
      const size = [60, 40, 10].map((s, i) => s + (n[i] ? distance : 0));
      near(volume(m), size[0] * size[1] * size[2], `side ${n}`);
      assert.equal(m.parts[0].shape.faces.length, 6, 'no extra lines');
      assert.equal(face(m, 1, looks(...n)).id, select.face, 'the same side stays selected');
    }
  }
});

test('model: a hole can be drawn, cut through, made bigger and made smaller', () => {
  const m = plate();
  const circle = { kind: 'circle', x: 10, y: 5, diameter: 8 };
  m.commit({ type: 'extrude', part: 1, frame: frameOf(face(m, 1, looks(0, 0, 1))), shapes: [circle], distance: 0, through: true });
  near(volume(m), 24000 - Math.PI * 16 * 10, 'with hole');
  const hole = face(m, 1, (f) => f.kind === 'round');
  assert.ok(hole.hole);
  near(hole.diameter, 8);
  const circles = m.describe(m.part(1)).edges.filter((e) => Math.abs(e.length - 8 * Math.PI) < 1e-3);
  assert.equal(circles.length, 2);
  for (const { id } of circles) assert.ok(hole.rims.includes(id), 'a rim must lead to its hole');
  near(hole.base[0], 10);
  near(hole.base[1], 5);
  assert.deepEqual(face(m, 1, looks(0, 0, 1)).centre, [0, 0, 10], 'the hole must not move the middle');

  const { face: bigger } = m.commit({ type: 'push', part: 1, face: hole.id, distance: -1 });
  near(volume(m), 24000 - Math.PI * 25 * 10, 'bigger');
  m.commit({ type: 'push', part: 1, face: bigger, distance: 2 });
  near(volume(m), 24000 - Math.PI * 9 * 10, 'smaller');
  assert.throws(() => m.commit({ type: 'push', part: 1, face: face(m, 1, (f) => f.kind === 'round').id, distance: 3 }), /0\.2 mm/);
});

test('model: a cylinder gets thicker and thinner', () => {
  for (const [distance, radius] of [[2, 12], [-4, 6]]) {
    const m = new Modeler(cad);
    m.commit({ type: 'cylinder', diameter: 20, height: 30, x: 5, y: -5 });
    const side = face(m, 1, (f) => f.kind === 'round');
    assert.equal(side.hole, false);
    m.commit({ type: 'push', part: 1, face: side.id, distance });
    near(volume(m), Math.PI * radius ** 2 * 30);
  }
});

test('model: rounding and bevelling edges, and a clear message if it does not fit', () => {
  const corner = (m) => m.describe(m.part(1)).edges.filter((e) => e.length === 10).map((e) => e.id);
  const round = plate();
  round.commit({ type: 'edges', part: 1, edges: corner(round), style: 'round', size: 5 });
  near(volume(round), 24000 - (4 - Math.PI) * 25 * 10, 'round');
  const bevel = plate();
  bevel.commit({ type: 'edges', part: 1, edges: corner(bevel).slice(0, 1), style: 'bevel', size: 4 });
  near(volume(bevel), 24000 - (4 * 4 / 2) * 10, 'bevel');
  const before = volume(round);
  assert.throws(() => round.commit({ type: 'edges', part: 1, edges: [round.parts[0].shape.edges[0].hashCode], style: 'round', size: 300 }),
    /smaller/);
  near(volume(round), before, 'a failed step must change nothing');
});

test('model: drawings on the ground and on a slanted or side face', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'extrude', frame: GROUND, shapes: [{ kind: 'outline', points: [[0, 0], [30, 0], [0, 30]] }], distance: 10 });
  near(volume(m), 4500, 'triangle');
  const h = Math.SQRT1_2;
  const slope = face(m, 1, looks(h, h, 0));
  m.commit({ type: 'extrude', part: 1, frame: frameOf(slope), shapes: [{ kind: 'rectangle', x: 0, y: 0, width: 6, height: 4 }], distance: 5 });
  near(volume(m), 4500 + 120, 'block on the slope');
  assert.throws(() => m.commit({ type: 'extrude', frame: GROUND, shapes: [{ kind: 'outline', points: [[0, 0], [10, 10], [10, 0], [0, 10]] }], distance: 5 }), /cross/);
  assert.equal(linesCross([[0, 0], [10, 0], [10, 10], [5, 3], [0, 10]]), false);
});

test('model: move, copy, turn, mirror, join, cut and delete', () => {
  const m = plate();
  m.commit({ type: 'move', parts: [1], x: 0, y: 0, z: 10, copy: true });
  assert.equal(m.parts.length, 2);
  m.commit({ type: 'rotate', parts: [2], axis: 'z', angle: 90 });
  assert.deepEqual(m.describe(m.parts[1]).max.map(Math.round), [20, 30, 20]);
  m.commit({ type: 'join', parts: m.parts.map((p) => p.id) });
  assert.equal(m.parts.length, 1);
  near(volume(m), 48000, 'joined');
  m.commit({ type: 'mirror', parts: [1], axis: 'x', at: 30, copy: true });
  assert.deepEqual(m.describe(m.parts[1]).min.map(Math.round), [30, -30, 0]);
  m.commit({ type: 'delete', parts: [m.parts[1].id] });

  m.commit({ type: 'cylinder', diameter: 10, height: 50 });
  m.commit({ type: 'cut', parts: m.parts.map((p) => p.id) });
  near(volume(m), 48000 - Math.PI * 25 * 20, 'cut');

  m.commit({ type: 'box', width: 5, depth: 5, height: 5, x: 200 });
  assert.throws(() => m.commit({ type: 'join', parts: m.parts.map((p) => p.id) }), /touch/);
});

test('model: a part cut in two becomes two parts, and nothing left is refused', () => {
  const m = plate();
  const top = frameOf(face(m, 1, looks(0, 0, 1)));
  const cut = (width) => ({ type: 'extrude', part: 1, frame: top, shapes: [{ kind: 'rectangle', x: 0, y: 0, width, height: 50 }], distance: 0, through: true });
  assert.throws(() => m.commit(cut(100)), /Nothing/);
  m.commit(cut(10));
  assert.equal(m.parts.length, 2);
  near(volume(m), 20000);
});

test('model: undo and redo go back and forth, also after a preview', () => {
  const m = plate();
  const step = { type: 'push', part: 1, face: face(m, 1, looks(0, 0, 1)).id, distance: 5 };
  m.preview({ ...step, distance: 3 });
  near(volume(m), 24000, 'a preview changes nothing');
  m.commit(step);
  for (let i = 0; i < 3; i++) {
    m.undo();
    near(volume(m), 24000, 'undone');
    m.redo();
    near(volume(m), 36000, 'done again');
  }
  m.undo(); m.undo(); m.undo();
  assert.equal(m.parts.length, 0);
});

test('model: a motor bracket, modelled step by step, has the right volume and file sizes', async () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 60, depth: 40, height: 4 });
  // An upright wall at the back, drawn on the plate
  const top = () => frameOf(face(m, 1, (f) => looks(0, 0, 1)(f) && f.size[0] === 60));
  m.commit({ type: 'extrude', part: 1, frame: top(), distance: 36, shapes: [{ kind: 'rectangle', x: 0, y: 18, width: 60, height: 4 }] });
  // Four screw holes in the wall and one for the motor's axle
  const wall = frameOf(face(m, 1, (f) => looks(0, -1, 0)(f) && f.size[1] > 30));
  const holes = [[-12, -12], [12, -12], [-12, 12], [12, 12]].map(([x, y]) => ({ kind: 'circle', x, y, diameter: 3 }));
  m.commit({ type: 'extrude', part: 1, frame: wall, shapes: [...holes, { kind: 'circle', x: 0, y: 0, diameter: 12 }], distance: 0, through: true });
  const hand = 60 * 40 * 4 + 60 * 4 * 36 - (4 * Math.PI * 1.5 ** 2 + Math.PI * 36) * 4;
  near(volume(m), hand, 'bracket');

  const view = new DataView(await m.exportSTL().arrayBuffer());
  const [min, max] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let t = 0; t < view.getUint32(80, true); t++) {
    for (let k = 0; k < 9; k++) {
      const v = view.getFloat32(84 + t * 50 + 12 + 4 * k, true);
      min[k % 3] = Math.min(min[k % 3], v);
      max[k % 3] = Math.max(max[k % 3], v);
    }
  }
  assert.deepEqual(max.map((v, i) => Math.round((v - min[i]) * 100) / 100), [60, 40, 40], 'STL size in mm');

  const other = new Modeler(cad);
  await other.openSTEP(m.exportSTEP());
  near(volume(other), hand, 'STEP and back');
  const third = new Modeler(cad);
  third.load(m.save());
  near(volume(third), hand, 'saved and loaded');
  assert.equal(third.parts[0].name, m.parts[0].name);
  await assert.rejects(other.openSTEP(new Blob(['hello'])), /No solid/);
});
