// Checks the modelling tool without a screen. Start with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCad } from '../src/cad/loadCad.js';
import { GROUND, linesCross, Modeler } from '../src/model/modeler.js';
import { largestThatFits } from '../src/model/largest.js';
import { flatFrame } from '../src/model/vec.js';

const cad = await loadCad();
const near = (a, b, what = 'value') => assert.ok(Math.abs(a - b) < 1e-3 * Math.max(1, Math.abs(b)), `${what}: ${a} instead of ${b}`);
const volume = (m) => m.parts.reduce((sum, p) => sum + cad.measureVolume(p.shape), 0);
const face = (m, id, wanted) => m.describe(m.part(id)).faces.find(wanted);
const looks = (x, y, z) => (f) => f.kind === 'flat' && Math.hypot(f.normal[0] - x, f.normal[1] - y, f.normal[2] - z) < 1e-6;
const frameOf = (f) => flatFrame(f.centre, f.normal);

const across = (axis, at = 0) => {
  const normal = [0, 1, 2].map((i) => Number('xyz'[i] === axis));
  return { origin: normal.map((v) => v * at), normal };
};

/** Edges of part 1 whose two ends fit a condition. */
const pointsOn = (picture, { start, count }) => Array.from({ length: count }, (_, i) => Array.from(picture.lines.subarray(3 * (start + i), 3 * (start + i) + 3)));
const edgesWhere = (m, fits) => {
  const picture = m.describe(m.part(1));
  return picture.edges.filter((e) => fits([pointsOn(picture, e)[0], pointsOn(picture, e).at(-1)])).map((e) => e.id);
};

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
  assert.equal(m.describe(m.part(1)).edges.length, 14, '12 edges of the box, 2 rims, no seam');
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
  assert.throws(() => m.commit({ type: 'push', part: 1, face: face(m, 1, (f) => f.kind === 'round').id, distance: 3 }), /0\.01 mm/);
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
    /largest that fits here is/);
  near(volume(round), before, 'a failed step must change nothing');
});

test('model: a size that breaks the shape is refused, and the message says what fits', () => {
  // An open box with 2 mm walls: a big rounding on an outer corner cuts through the wall.
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 80, depth: 60, height: 30 });
  m.commit({ type: 'shell', part: 1, face: face(m, 1, looks(0, 0, 1)).id, thickness: 2 });
  const before = volume(m);
  const [corner] = edgesWhere(m, (ends) => ends.every((p) => Math.abs(p[0]) === 40 && Math.abs(p[1]) === 30) && ends[0][2] !== ends[1][2]);
  const why = (step) => {
    try {
      m.preview({ part: 1, ...step });
    } catch (error) {
      return error;
    }
    return assert.fail(`accepted ${JSON.stringify(step)}`);
  };
  // Where the cut meets the inner corner: (√2 − 1) r = 2√2 for a rounding, s / √2 = 2√2 for a bevel.
  for (const [style, breaks] of [['round', 2 * Math.SQRT2 / (Math.SQRT2 - 1)], ['bevel', 4]]) {
    for (const size of [7, 8, 20, 29.9, 45]) {
      const { fits, message } = why({ type: 'edges', edges: [corner], style, size });
      assert.ok(fits < breaks && fits > breaks - 0.21, `${style} ${size}: ${fits}`);
      assert.match(message, new RegExp(`largest that fits here is ${fits} mm`));
      m.preview({ type: 'edges', part: 1, edges: [corner], style, size: fits });
    }
  }
  assert.match(why({ type: 'push', face: face(m, 1, looks(0, 0, -1)).id, distance: -40 }).message, /in at most 29\.9 mm/);
  assert.equal(why({ type: 'push', face: face(m, 1, looks(0, 0, -1)).id, distance: -40 }).fits, -29.9);
  near(volume(m), before, 'nothing changed');
});

test('largest size: careful with small, impossible and slow cases', () => {
  const upTo = (limit) => (size) => size <= limit;
  assert.deepEqual(largestThatFits(0.1, 45, upTo(6.75)), { size: 6.7, exact: true });
  assert.deepEqual(largestThatFits(0.1, 6.75, upTo(6.7)), { size: 6.7, exact: true });
  assert.equal(largestThatFits(0.1, 45, upTo(0)), null);
  assert.equal(largestThatFits(0.2, 0.2, upTo(0.1)), null);
  let time = 0;
  const slow = largestThatFits(0.1, 100, upTo(60), () => (time += 900));
  assert.ok(!slow.exact && slow.size <= 60 && slow.size > 0.1, JSON.stringify(slow));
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
  m.commit({ type: 'mirror', parts: [1], plane: across('x', 30), keep: 'both' });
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

/** Cuts a shape into blocks and returns the volume in each. Real cuts, so a broken solid shows up. */
function slices(shape, plane, sign) {
  const n = plane.normal.indexOf(1);
  const at = plane.origin[n];
  const steps = [0, 7.3, 18.9, 31.7, 200];
  return steps.slice(1).flatMap((to, i) => [-200, 1.7].map((other) => {
    const min = [-200, -200, -200];
    const max = [200, 200, 200];
    [min[n], max[n]] = [at + sign * steps[i], at + sign * to].sort((p, q) => p - q);
    min[1 - n] = other;
    max[1 - n] = other < 0 ? 1.7 : 200;
    const piece = shape.intersect(cad.makeBox(min, max), { simplify: false });
    return piece.faces.length ? cad.measureVolume(piece) : 0;
  }));
}

function assertSymmetric(m, plane, what) {
  let total = 0;
  const sum = (sign) => m.parts.map((p) => slices(p.shape, plane, sign)).reduce((x, y) => x.map((v, i) => v + y[i]));
  const [left, right] = [sum(-1), sum(1)];
  left.forEach((v, i) => near(v + 1, right[i] + 1, `${what}: slice ${i} the same on both sides`));
  for (const v of [...left, ...right]) total += v;
  near(total, volume(m), `${what}: all slices together`);
}

test('mirror: across a slanted face, joined, and halves that do not touch', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'extrude', frame: GROUND, shapes: [{ kind: 'outline', points: [[0, 0], [30, 0], [0, 30]] }], distance: 10 });
  const slope = face(m, 1, looks(Math.SQRT1_2, Math.SQRT1_2, 0));
  m.commit({ type: 'mirror', parts: [1], plane: { origin: slope.centre, normal: slope.normal }, keep: 'joined' });
  assert.equal(m.parts.length, 1);
  near(volume(m), 9000, 'two triangles make a square block');
  assert.equal(m.parts[0].shape.faces.length, 6, 'no seam');
  assert.throws(() => m.commit({ type: 'mirror', parts: [1], plane: across('x', 50), keep: 'joined' }), /touch/);
  m.commit({ type: 'mirror', parts: [1], plane: across('x', 50), keep: 'mirrored' });
  assert.deepEqual(m.describe(m.parts[0]).min.map(Math.round), [70, 0, 0]);
});

test('live mirror: pushes, holes, blocks and edges happen on both sides', () => {
  const m = plate();
  const mirror = across('x');
  m.commit({ type: 'push', part: 1, face: face(m, 1, looks(1, 0, 0)).id, distance: 5, mirror });
  near(volume(m), 70 * 40 * 10, 'both ends');
  m.commit({ type: 'push', part: 1, face: face(m, 1, looks(0, 0, 1)).id, distance: 2, mirror });
  near(volume(m), 70 * 40 * 12, 'the top only once');

  const top = () => frameOf(face(m, 1, (f) => looks(0, 0, 1)(f) && f.size[0] > 50));
  const circle = (x, y, diameter) => ({ kind: 'circle', x, y, diameter });
  // One hole left, one right and one in the middle: five holes in all.
  m.commit({ type: 'extrude', part: 1, frame: top(), shapes: [circle(-25, 10, 6), circle(12, -10, 4), circle(0, 0, 8)], distance: 0, through: true, mirror });
  let hand = 33600 - Math.PI * 12 * (2 * 9 + 2 * 4 + 16);
  near(volume(m), hand, 'five holes');

  const hole = face(m, 1, (f) => f.kind === 'round' && f.diameter === 4 && f.base[0] > 0);
  m.commit({ type: 'push', part: 1, face: hole.id, distance: -1, mirror });
  hand -= Math.PI * 12 * 2 * (9 - 4);
  near(volume(m), hand, 'both holes bigger');

  m.commit({ type: 'extrude', part: 1, frame: top(), shapes: [{ kind: 'rectangle', x: 30, y: -15, width: 6, height: 6 }], distance: 9, mirror });
  hand += 2 * 36 * 9;
  near(volume(m), hand, 'two blocks');

  // An upright corner of the plate, and the rim of a hole
  const edges = m.describe(m.part(1)).edges;
  const corner = edges.find((e) => e.length === 12);
  m.commit({ type: 'edges', part: 1, edges: [corner.id], style: 'round', size: 3, mirror });
  hand -= 2 * (9 - Math.PI * 9 / 4) * 12;
  near(volume(m), hand, 'two corners');
  const rim = face(m, 1, (f) => f.kind === 'round' && f.diameter === 6 && f.base[1] > 5).rims
    .find((id) => m.describe(m.part(1)).edges.some((e) => e.id === id && Math.abs(e.length - 6 * Math.PI) < 1e-3));
  const before = volume(m);
  m.commit({ type: 'edges', part: 1, edges: [rim], style: 'bevel', size: 1, mirror });
  near(volume(m), before - 2 * (Math.PI / 3 * (16 + 12 + 9) - Math.PI * 9), 'two rims');
  assert.equal(m.parts.length, 1);
  assertSymmetric(m, mirror, 'plate');
  m.undo();
  near(volume(m), before, 'one undo takes back both sides');
});

test('live mirror: two parts far apart follow each other', () => {
  const m = new Modeler(cad);
  const mirror = across('y', 5);
  m.commit({ type: 'box', width: 20, depth: 10, height: 10, y: 40, mirror });
  assert.equal(m.parts.length, 2);
  m.commit({ type: 'push', part: 1, face: face(m, 1, looks(0, 1, 0)).id, distance: 3, mirror });
  m.commit({ type: 'edges', part: 1, edges: [m.describe(m.part(1)).edges.find((e) => e.length === 10).id], style: 'bevel', size: 2, mirror });
  near(volume(m), 2 * (20 * 13 * 10 - 20), 'both');
  assertSymmetric(m, mirror, 'pair');
  m.commit({ type: 'cylinder', diameter: 10, height: 5, x: 100, y: 8, mirror });
  assert.equal(m.parts.length, 3, 'overlapping halves become one part');
});

test('live mirror: a part with different sides is refused until one side is copied over', () => {
  for (const [side, blocks] of [[1, 2], [-1, 0]]) {
    const m = plate();
    const block = { kind: 'rectangle', x: 20, y: 0, width: 5, height: 5 };
    m.commit({ type: 'extrude', part: 1, frame: frameOf(face(m, 1, looks(0, 0, 1))), shapes: [block, { kind: 'circle', x: 0, y: 12, diameter: 6 }], distance: 4 });
    const plane = across('x');
    const push = () => ({ type: 'push', part: 1, face: face(m, 1, looks(1, 0, 0)).id, distance: 2, mirror: plane });
    assert.throws(() => m.commit(push()), /both sides/);
    m.commit({ type: 'symmetric', parts: [1], mirror: { ...plane, normal: [side, 0, 0] } });
    near(volume(m), 24000 + Math.PI * 9 * 4 + blocks * 100, `side ${side}`);
    assert.ok(face(m, 1, (f) => f.kind === 'round'), 'the post in the middle stays one round face');
    m.commit(push());
    assertSymmetric(m, plane, 'after copying over');
  }
  // Same middle and volume, but a Z shape: it must not pass as symmetric.
  const z = new Modeler(cad);
  z.commit({ type: 'extrude', frame: GROUND, distance: 5, shapes: [{ kind: 'outline', points: [[-20, 0], [5, 0], [5, 10], [20, 10], [20, 20], [-5, 20], [-5, 10], [-20, 10]] }] });
  assert.throws(() => z.commit({ type: 'push', part: 1, face: face(z, 1, looks(0, 0, 1)).id, distance: 2, mirror: across('x') }), /both sides/);
});

test('mirror: round posts and holes cut in half by the mirror become whole again', () => {
  for (const axis of ['x', 'y']) {
    for (const side of [1, -1]) {
      for (const through of [false, true]) {
        const m = plate();
        const round = { kind: 'circle', x: 0, y: 0, diameter: 6 };
        const block = { kind: 'rectangle', x: 15, y: 10, width: 4, height: 4 };
        const top = frameOf(face(m, 1, looks(0, 0, 1)));
        m.commit({ type: 'extrude', part: 1, frame: top, shapes: [round, block], distance: 4, through });
        const plane = across(axis);
        m.commit({ type: 'symmetric', parts: [1], mirror: { ...plane, normal: plane.normal.map((v) => v * side) } });
        const extra = (Math.PI * 9 + (side > 0 ? 2 : 0) * 16) * (through ? -10 : 4);
        const what = `${axis} ${side} ${through ? 'hole' : 'post'}`;
        near(volume(m), 24000 + extra, what);
        assert.ok(face(m, 1, (f) => f.kind === 'round'), `${what} is one round face`);
        assert.ok(m.parts[0].shape.faces.every((f) => cad.measureArea(f) > 0), `${what} has no face inside out`);
        assertSymmetric(m, plane, what);
        // The engine's clean-up once damaged the older shape too, without any message.
        const [{ shape: old }] = m.past.at(-1).parts;
        const pieces = [...slices(old, plane, 1), ...slices(old, plane, -1)].reduce((x, y) => x + y);
        near(pieces, 24000 + (Math.PI * 9 + 16) * (through ? -10 : 4), `${what}: the undo step is unharmed`);
      }
    }
  }
});

const pull = (m, shapes, more) => m.commit({ type: 'extrude', part: 1, frame: frameOf(face(m, 1, looks(0, 0, 1))), shapes, distance: 0, through: true, ...more });

test('shapes: slots and polygons have the right area, also turned', () => {
  for (const angle of [0, 30, 90, 200]) {
    const m = plate();
    pull(m, [{ kind: 'slot', x: -12, y: 0, length: 16, width: 5, angle }]);
    near(volume(m), 24000 - 10 * (11 * 5 + Math.PI * 6.25), `slot at ${angle}`);
    for (const sides of [3, 5, 6, 12]) {
      const p = plate();
      pull(p, [{ kind: 'polygon', x: 10, y: 3, sides, size: 10, angle }]);
      near(volume(p), 24000 - 10 * sides * 25 * Math.tan(Math.PI / sides), `${sides} sides at ${angle}`);
    }
  }
  const m = plate();
  pull(m, [{ kind: 'polygon', x: 0, y: 0, sides: 6, size: 10, angle: 0 }]);
  assert.ok(face(m, 1, (f) => looks(0, 1, 0)(f) && Math.abs(f.centre[1] + 5) < 1e-6), 'flat sides are the size apart');
  assert.throws(() => pull(m, [{ kind: 'slot', x: 0, y: 0, length: 4, width: 5 }]), /longer/);
  assert.throws(() => pull(m, [{ kind: 'polygon', x: 0, y: 0, sides: 2, size: 5 }]), /3 to 12/);
});

test('pattern: drawings in a row, a grid and a circle, cut in one go', () => {
  const hole = (repeat, x = -20, y = -10) => [{ kind: 'circle', x, y, diameter: 4, repeat }];
  const one = Math.PI * 4 * 10;
  const at = (m) => m.describe(m.part(1)).faces.filter((f) => f.kind === 'round').map((f) => f.base.slice(0, 2).map((v) => Math.round(v * 100) / 100 + 0));
  const row = plate();
  pull(row, hole({ kind: 'row', count: 4, apart: 8, direction: 0 }));
  near(volume(row), 24000 - 4 * one, 'row');
  assert.deepEqual(at(row).sort((a, b) => a[0] - b[0]), [[-20, -10], [-12, -10], [-4, -10], [4, -10]]);
  const grid = plate();
  pull(grid, hole({ kind: 'grid', across: 2, up: 2, apartAcross: 40, apartUp: 20 }));
  assert.deepEqual(at(grid).sort(), [[-20, -10], [-20, 10], [20, -10], [20, 10]].sort());
  near(volume(grid), 24000 - 4 * one, 'grid');
  const ring = plate();
  pull(ring, hole({ kind: 'circle', count: 6, x: 0, y: 0 }, 12, 0));
  near(volume(ring), 24000 - 6 * one, 'circle');
  for (const [x, y] of at(ring)) near(Math.hypot(x, y), 12, 'distance from the middle');
  // Overlapping holes must count only once; turned rectangles point to the middle.
  const chain = plate();
  pull(chain, [{ kind: 'rectangle', x: -20, y: 0, width: 6, height: 6, repeat: { kind: 'row', count: 5, apart: 4, direction: 0 } }]);
  near(volume(chain), 24000 - 22 * 6 * 10, 'overlapping');
  assert.throws(() => pull(ring, hole({ kind: 'circle', count: 6, x: 0, y: 0 }, 0, 0)), /middle/);
  assert.throws(() => pull(ring, hole({ kind: 'row', count: 101, apart: 1, direction: 0 })), /100/);
  assert.throws(() => pull(ring, hole({ kind: 'row', count: 2.5, apart: 1, direction: 0 })), /whole/);
});

test('pattern: whole parts in a row, a grid and a circle', () => {
  const small = () => {
    const m = new Modeler(cad);
    m.commit({ type: 'box', width: 5, depth: 5, height: 5, x: 20 });
    return m;
  };
  const middles = (m) => m.parts.map((p) => { const d = m.describe(p); return d.min.map((v, i) => Math.round((v + d.max[i]) * 5) / 10 + 0); });
  const row = small();
  row.commit({ type: 'pattern', parts: [1], pattern: { kind: 'row', axis: 'z', count: 3, apart: 10 } });
  assert.deepEqual(middles(row), [[20, 0, 2.5], [20, 0, 12.5], [20, 0, 22.5]]);
  const grid = small();
  grid.commit({ type: 'pattern', parts: [1], pattern: { kind: 'grid', countX: 2, countY: 3, apartX: 10, apartY: -7 } });
  assert.equal(grid.parts.length, 6);
  assert.deepEqual(middles(grid).at(-1), [30, -14, 2.5]);
  const ring = small();
  ring.commit({ type: 'pattern', parts: [1], pattern: { kind: 'circle', axis: 'z', count: 4, centre: [0, 0, 0] } });
  assert.deepEqual(middles(ring), [[20, 0, 2.5], [0, 20, 2.5], [-20, 0, 2.5], [0, -20, 2.5]]);
  ring.undo();
  assert.equal(ring.parts.length, 1);
});

test('pattern: magnets in a circle with their poles by turns', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'real', real: 'magnet-6x3x0x42x0', place: { at: [14, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } });
  const pattern = { kind: 'circle', axis: 'z', count: 4, centre: [0, 0, 0] };
  const poles = () => m.parts.map((p) => Number(p.real.at(-1)));
  m.commit({ type: 'pattern', parts: [m.parts[0].id], pattern: { ...pattern, turns: true } });
  assert.deepEqual(poles(), [0, 1, 0, 1]);
  m.undo();
  m.commit({ type: 'pattern', parts: [m.parts[0].id], pattern });
  assert.deepEqual(poles(), [0, 0, 0, 0]);
  m.undo();
  m.commit({ type: 'pattern', parts: [m.parts[0].id], pattern: { kind: 'grid', countX: 2, countY: 2, apartX: 10, apartY: 10, turns: true } });
  assert.deepEqual(poles(), [0, 1, 1, 0]);
});

test('shell: walls of the right thickness, and a clear message if they do not fit', () => {
  const m = plate();
  const top = () => face(m, 1, looks(0, 0, 1)).id;
  for (const thickness of [6, 19, 25, 500]) {
    assert.throws(() => m.commit({ type: 'shell', part: 1, face: top(), thickness: thickness + 5 }), /at most 9\.9 mm/, `${thickness}`);
  }
  m.commit({ type: 'shell', part: 1, face: top(), thickness: 2 });
  near(volume(m), 24000 - 56 * 36 * 8, 'open box');
  assert.deepEqual(m.describe(m.part(1)).max, [30, 20, 10], 'the outside stays');
  m.undo();
  near(volume(m), 24000, 'undone');

  const round = plate();
  const upright = round.describe(round.part(1)).edges.filter((e) => e.length === 10).map((e) => e.id);
  round.commit({ type: 'edges', part: 1, edges: upright, style: 'round', size: 5 });
  round.commit({ type: 'shell', part: 1, face: face(round, 1, looks(0, 0, 1)).id, thickness: 2 });
  near(volume(round), (2400 - (4 - Math.PI) * 25) * 10 - (56 * 36 - (4 - Math.PI) * 9) * 8, 'rounded box');

  const tube = plate(); // with live mirror both ends open
  tube.commit({ type: 'shell', part: 1, face: face(tube, 1, looks(1, 0, 0)).id, thickness: 2, mirror: across('x') });
  near(volume(tube), 24000 - 60 * 36 * 6, 'tube');
});

test('revolve: a wheel, a part of a turn, a groove, and lines that are crossed', () => {
  const upright = flatFrame([0, 0, 0], [0, -1, 0]);
  const block = (x) => ({ kind: 'rectangle', x, y: 4, width: 15, height: 8 });
  const line = { along: 'up', at: 0 };
  const wheel = new Modeler(cad);
  wheel.commit({ type: 'revolve', frame: upright, shapes: [block(12.5)], line, angle: 360 });
  near(volume(wheel), Math.PI * (400 - 25) * 8, 'wheel');
  assert.deepEqual(wheel.describe(wheel.part(1)).max, [20, 20, 8]);
  const top = face(wheel, 1, looks(0, 0, 1));
  assert.deepEqual([top.size, top.centre], [[40, 40], [0, 0, 8]], 'round faces have an exact middle');
  // A groove for a belt, cut from the same drawing plane
  wheel.commit({ type: 'revolve', part: 1, frame: upright, shapes: [{ kind: 'rectangle', x: 19, y: 4, width: 2, height: 4 }], line, angle: 360, cuts: true });
  near(volume(wheel), Math.PI * (375 * 8 - (400 - 324) * 4), 'groove');
  for (const angle of [90, -90]) {
    const m = new Modeler(cad);
    m.commit({ type: 'revolve', frame: upright, shapes: [block(-12.5)], line, angle });
    near(volume(m), Math.PI * 375 * 2, `quarter ${angle}`);
  }
  const flat = new Modeler(cad);
  flat.commit({ type: 'revolve', frame: GROUND, shapes: [block(0)], line: { along: 'across', at: -6 }, angle: 360 });
  near(volume(flat), Math.PI * (14 ** 2 - 6 ** 2) * 15, 'around a line across');
  assert.throws(() => flat.commit({ type: 'revolve', frame: GROUND, shapes: [block(2)], line, angle: 360 }), /crosses/);
});

test('overlap keeps what parts share; measure finds distances', () => {
  const m = plate();
  m.commit({ type: 'cylinder', diameter: 20, height: 50 });
  m.commit({ type: 'overlap', parts: [1, 2] });
  near(volume(m), Math.PI * 100 * 10);
  m.commit({ type: 'box', width: 10, depth: 10, height: 10, x: 40 });
  assert.throws(() => m.commit({ type: 'overlap', parts: m.parts.map((p) => p.id) }), /overlap/);
  const id = m.parts[1].id;
  near(m.measure({ part: 1 }, { part: id }).distance, 25, 'between parts');
  const [low, high] = [looks(0, 0, -1), looks(0, 0, 1)].map((f) => face(m, id, f).id);
  const { distance, from, to } = m.measure({ part: id, face: low }, { part: id, face: high });
  near(distance, 10, 'between faces');
  near(Math.abs(from[2] - to[2]), 10, 'the points');
  const edge = m.describe(m.part(id)).edges[0].id;
  near(m.measure({ part: id, edge }, { part: id, edge }).distance, 0);
});

test('live mirror also works for patterns, slots and spinning', () => {
  const m = plate();
  const mirror = across('x');
  pull(m, [{ kind: 'circle', x: 10, y: -10, diameter: 4, repeat: { kind: 'grid', across: 2, up: 2, apartAcross: 12, apartUp: 20 } },
    { kind: 'slot', x: 15, y: 0, length: 10, width: 4, angle: 20 }], { mirror });
  near(volume(m), 24000 - 2 * 10 * (4 * Math.PI * 4 + 6 * 4 + Math.PI * 4), 'both sides');
  assertSymmetric(m, mirror, 'pattern');
  const top = frameOf(face(m, 1, looks(0, 0, 1)));
  const before = volume(m);
  m.commit({ type: 'revolve', part: 1, frame: top, shapes: [{ kind: 'rectangle', x: 27, y: 0, width: 4, height: 8 }], line: { along: 'up', at: 25 }, angle: 360, mirror });
  near(volume(m), before + 2 * Math.PI * 16 * 8 / 2, 'half a drum above the plate, on both sides');
  assertSymmetric(m, mirror, 'spin');
});

const UPRIGHT = flatFrame([0, 0, 0], [0, -1, 0]);
const pipe = (more) => ({ type: 'path', frame: UPRIGHT, points: [[0, 0], [0, 40], [40, 40]], profile: { kind: 'circle', x: 0, y: 0, diameter: 6 }, bend: 10, ...more });

test('path: pipes, hollow pipes, other shapes and sharp corners have area × length', () => {
  const long = 60 + 5 * Math.PI; // two straight pieces of 30 and a quarter circle
  const make = (more) => { const m = new Modeler(cad); m.commit(pipe(more)); return m; };
  near(volume(make({})), Math.PI * 9 * long, 'pipe');
  near(volume(make({ wall: 1 })), Math.PI * (9 - 4) * long, 'hollow pipe');
  near(volume(make({ bend: 0 })), Math.PI * 9 * 80, 'sharp corner');
  near(volume(make({ points: [[0, 0], [30, 0]] })), Math.PI * 9 * 30, 'straight');
  near(volume(make({ points: [[0, 0], [10, 0], [30, 0]] })), Math.PI * 9 * 30, 'a point on the way');
  // Lying on the ground, wide and flat: the shape's "up" is up in the room.
  const rail = make({ frame: GROUND, profile: { kind: 'rectangle', x: 0, y: 0, width: 10, height: 2 } });
  near(volume(rail), 20 * long, 'rail');
  assert.deepEqual([rail.describe(rail.part(1)).min, rail.describe(rail.part(1)).max], [[-5, 0, -1], [40, 45, 1]]);
  near(volume(make({ profile: { kind: 'polygon', x: 0, y: 0, sides: 6, size: 6, angle: 15 } })), 6 * 9 * Math.tan(Math.PI / 6) * long, 'hexagon');
});

test('path: refuses what would fold into itself, and says what fits', () => {
  const m = new Modeler(cad);
  const refused = (more, message) => assert.throws(() => m.commit(pipe(more)), message);
  refused({ bend: 2 }, /at least 3\.1 mm/);
  refused({ bend: 60 }, /at most 40 mm/);
  refused({ points: [[0, 0], [0, 40], [4, 40], [4, 0]], bend: 0 }, /too close/);
  refused({ points: [[0, 0], [40, 0], [40, 30], [20, 30], [20, -20]], bend: 5 }, /close to itself/);
  refused({ points: [[0, 0], [40, 0], [0, 0.1]] }, /straight back/);
  refused({ points: [[0, 0]] }, /two points/);
  refused({ wall: 3 }, /too thick/);
  assert.equal(m.parts.length, 0);
});

test('path: a cable guide with two bends on a base, in one piece and hollow', async () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 30, depth: 20, height: 4 });
  m.commit(pipe({ points: [[0, 4], [0, 30], [40, 30], [40, 60]], wall: 1.5, profile: { kind: 'circle', x: 0, y: 0, diameter: 8 } }));
  m.commit({ type: 'join', parts: [1, 2] });
  const long = 26 + 40 + 30 - 4 * 10 + Math.PI * 10;
  near(volume(m), 2400 + Math.PI * (16 - 6.25) * long);
  assert.deepEqual(m.describe(m.part(1)).max, [44, 10, 60]);
  // A groove along a face, on both sides
  const g = plate();
  g.commit({ type: 'path', part: 1, frame: frameOf(face(g, 1, looks(0, 0, 1))), points: [[10, -25], [10, 25]], bend: 5, cuts: true, profile: { kind: 'rectangle', x: 0, y: 0, width: 4, height: 6 }, mirror: across('x') });
  near(volume(g), 24000 - 2 * 4 * 3 * 40, 'grooves');
  assertSymmetric(g, across('x'), 'grooves');
});

test('loft: blends of two and three shapes', () => {
  const circle = (diameter) => ({ kind: 'circle', x: 0, y: 0, diameter });
  const square = { kind: 'rectangle', x: 0, y: 0, width: 20, height: 20 };
  const make = (layers, more) => { const m = new Modeler(cad); m.commit({ type: 'loft', frame: GROUND, layers, ...more }); return m; };
  near(volume(make([{ height: 0, shape: circle(20) }, { height: 20, shape: circle(10) }])), Math.PI * 20 / 3 * 175, 'cone');
  near(volume(make([{ height: 0, shape: circle(20) }, { height: 20, shape: circle(10) }, { height: 40, shape: circle(20) }])), 2 * Math.PI * 20 / 3 * 175, 'waist');
  const adapter = make([{ height: 0, shape: square }, { height: 20, shape: circle(12) }]);
  // No formula, but it can't be larger than the hull of both, nor smaller than the pyramid part.
  assert.ok(volume(adapter) > 4700 && volume(adapter) < 5020, `${volume(adapter)}`);
  for (const axis of ['x', 'y']) assertSymmetric(adapter, across(axis), 'the blend is not twisted');
  assert.deepEqual(adapter.describe(adapter.part(1)).max, [10, 10, 20]);
  const smooth = make([0, 20, 40].map((height, i) => ({ height, shape: circle([20, 10, 20][i]) })), { smooth: true });
  assert.ok(volume(smooth) < volume(make([0, 20, 40].map((height, i) => ({ height, shape: circle([20, 10, 20][i]) })))) * 1.2);
  assert.throws(() => make([{ height: 0, shape: square }, { height: 0, shape: circle(5) }]), /higher/);
  const m = plate();
  m.commit({ type: 'loft', part: 1, cuts: true, frame: frameOf(face(m, 1, looks(0, 0, 1))), layers: [{ height: 0, shape: circle(10) }, { height: 5, shape: circle(4) }] });
  near(volume(m), 24000 - Math.PI * 5 / 3 * (25 + 10 + 4), 'cut into a face');
});

test('slope: outer walls tilt, holes and the inside stay straight', () => {
  const k = Math.tan((3 * Math.PI) / 180) * 10; // how far a wall of 10 mm leans
  const frustum = (a, b, sign) => 10 / 6 * (a * b + 4 * (a - sign * k) * (b - sign * k) + (a - 2 * sign * k) * (b - 2 * sign * k));
  const all = { type: 'slope', part: 1, angle: 3, stays: 'bottom' };
  const m = plate();
  pull(m, [{ kind: 'circle', x: 0, y: 0, diameter: 8 }]);
  m.commit(all);
  near(volume(m), frustum(60, 40, 1) - Math.PI * 16 * 10, 'with a straight hole');
  near(face(m, 1, (f) => f.kind === 'round').diameter, 8);
  assert.deepEqual(m.describe(m.part(1)).max, [30, 20, 10], 'the bottom stays');
  const top = plate();
  top.commit({ ...all, stays: 'top' });
  near(volume(top), frustum(60, 40, -1), 'the top stays');
  const one = plate();
  one.commit({ ...all, face: face(one, 1, looks(1, 0, 0)).id });
  near(volume(one), 24000 - k * 10 / 2 * 40, 'one wall');
  const two = plate();
  two.commit({ ...all, face: face(two, 1, looks(1, 0, 0)).id, mirror: across('x') });
  near(volume(two), 24000 - k * 10 * 40, 'one wall and its twin');
  const open = plate();
  open.commit({ type: 'shell', part: 1, face: face(open, 1, looks(0, 0, 1)).id, thickness: 2 });
  open.commit(all);
  near(volume(open), frustum(60, 40, 1) - 56 * 36 * 8, 'an open box keeps its inside');
  assert.throws(() => plate().commit({ ...all, angle: 60 }), /45/);
  assert.throws(() => m.commit({ ...all, mirror: across('z', 5) }), /top to bottom/);
});

test('slope: adapts to rounded and bevelled edges, in any combination', () => {
  const angle = 5;
  const upright = (m) => edgesWhere(m, ([a, b]) => Math.abs(a[2] - b[2]) > 5);
  const onTop = (m) => edgesWhere(m, ([a, b]) => a[2] > 9.99 && b[2] > 9.99);
  const front = (m) => edgesWhere(m, ([a, b]) => a[2] > 9.99 && b[2] > 9.99 && a[1] < -19.99 && b[1] < -19.99);
  const cases = {
    'top edge of the wall rounded': [[front, 'round', 2]],
    'top edge of the wall bevelled': [[front, 'bevel', 2]],
    'whole top rounded': [[onTop, 'round', 2]],
    'whole top bevelled': [[onTop, 'bevel', 2]],
    'upright edges rounded': [[upright, 'round', 3]],
    'upright and top rounded': [[upright, 'round', 4], [onTop, 'round', 2]],
    'upright rounded, top bevelled': [[upright, 'round', 4], [onTop, 'bevel', 2]],
  };
  for (const [name, trims] of Object.entries(cases)) {
    // The answer must be the same as for tilting first and rounding later.
    const trim = (m) => trims.forEach(([which, style, size]) => m.commit({ type: 'edges', part: 1, edges: which(m), style, size }));
    const slope = (m, one) => m.commit({ type: 'slope', part: 1, angle, stays: 'top', face: one ? face(m, 1, looks(0, -1, 0)).id : null });
    for (const one of [true, false]) {
      const [trimmedFirst, slopedFirst] = [plate(), plate()];
      trim(trimmedFirst);
      slope(trimmedFirst, one);
      slope(slopedFirst, one);
      trim(slopedFirst);
      near(volume(trimmedFirst), volume(slopedFirst), `${name}, ${one ? 'one wall' : 'all walls'}`);
    }
  }
});

test('slope: round walls, with and without a rounded rim', () => {
  const k = Math.tan((5 * Math.PI) / 180) * 20;
  const make = () => { const m = new Modeler(cad); m.commit({ type: 'cylinder', diameter: 20, height: 20 }); return m; };
  const slope = { type: 'slope', part: 1, face: null, angle: 5, stays: 'bottom' };
  const cone = (a, b) => (Math.PI * 20 / 3) * (a * a + a * b + b * b);
  const m = make();
  m.commit(slope);
  near(volume(m), cone(10, 10 - k), 'cone');
  const wider = make();
  wider.commit({ ...slope, angle: -5 });
  near(volume(wider), cone(10, 10 + k), 'wider at the top');
  const rounded = make();
  const rim = (p) => edgesWhere(p, ([a]) => a[2] > 19.9);
  rounded.commit({ type: 'edges', part: 1, edges: rim(rounded), style: 'round', size: 2 });
  rounded.commit(slope);
  m.commit({ type: 'edges', part: 1, edges: rim(m), style: 'round', size: 2 });
  near(volume(rounded), volume(m), 'rounded rim');
  // Change your mind: the angle counts from upright, not from the last tilt.
  const again = plate();
  again.commit({ ...slope, angle: 8 });
  again.commit({ ...slope, angle: 3 });
  const once = plate();
  once.commit({ ...slope, angle: 3 });
  near(volume(again), volume(once), 'tilted twice');
});

test('slope: says how far a thin wall can go, and never turns it inside out', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 40, depth: 30, height: 20 });
  m.commit({ type: 'shell', part: 1, face: face(m, 1, looks(0, 0, 1)).id, thickness: 1 });
  assert.throws(() => m.commit({ type: 'slope', part: 1, face: null, angle: 10, stays: 'bottom' }), /At most 2\.5 degrees/);
});

test('inset: tray, raised step and rim, on every side of a box, and the largest edge that fits', () => {
  for (const [normal, w, d] of [[[0, 0, 1], 60, 40], [[0, 0, -1], 60, 40], [[1, 0, 0], 40, 10], [[0, -1, 0], 60, 10]]) {
    const inner = (w - 4) * (d - 4);
    for (const [kind, change] of [['pocket', -inner * 3], ['raise', inner * 3], ['rim', (w * d - inner) * 3]]) {
      const m = plate();
      m.commit({ type: 'inset', part: 1, face: face(m, 1, looks(...normal)).id, inset: 2, depth: 3, kind });
      near(volume(m), 24000 + change, `${kind} ${normal}`);
    }
  }
  const m = plate();
  assert.throws(() => m.commit({ type: 'inset', part: 1, face: face(m, 1, looks(0, 0, 1)).id, inset: 25, depth: 3, kind: 'pocket' }), /at most 19\.9 mm/);
  // Holes stay open when a step is raised around them.
  m.commit({ type: 'extrude', part: 1, frame: flatFrame([0, 0, 10], [0, 0, 1]), shapes: [{ kind: 'circle', x: 0, y: 0, diameter: 10 }], through: true });
  m.commit({ type: 'inset', part: 1, face: face(m, 1, looks(0, 0, 1)).id, inset: 5, depth: 2, kind: 'raise' });
  near(volume(m), 24000 + 50 * 30 * 2 - Math.PI * 25 * 12, 'hole through the step');
});

test('remove a hole or a post, also on both sides', () => {
  const m = plate();
  const hole = { type: 'extrude', part: 1, frame: flatFrame([15, 0, 10], [0, 0, 1]), shapes: [{ kind: 'circle', x: 0, y: 0, diameter: 8 }] };
  m.commit({ ...hole, distance: -6, mirror: across('x') });
  near(volume(m), 24000 - 2 * Math.PI * 16 * 6, 'two holes');
  const round = () => m.describe(m.part(1)).faces.find((f) => f.kind === 'round');
  m.commit({ type: 'fill', part: 1, face: round().id, mirror: across('x') });
  near(volume(m), 24000, 'both gone');
  assert.equal(m.describe(m.part(1)).faces.length, 6, 'a plain block again');
  m.commit({ ...hole, distance: 5 });
  m.commit({ type: 'fill', part: 1, face: round().id });
  near(volume(m), 24000, 'post gone');
});

test('split: two pieces that add up, one side only, and a cut beside the part', () => {
  const m = plate();
  const plane = across('x', 10);
  m.commit({ type: 'split', parts: [1], plane, keep: 'both' });
  assert.deepEqual(m.parts.map((p) => Math.round(m.describe(p).volume)).sort((a, b) => a - b), [8000, 16000]);
  for (const [keep, left] of [['front', 8000], ['back', 16000]]) {
    const n = plate();
    n.commit({ type: 'split', parts: [1], plane, keep });
    assert.equal(n.parts.length, 1);
    near(volume(n), left, keep);
  }
  assert.throws(() => plate().commit({ type: 'split', parts: [1], plane: across('x', 99), keep: 'both' }), /go through/);
});

test('outlines with bent sides: exact, both ways, repeated and turned', () => {
  const half = (r) => (Math.PI * r * r) / 2;
  // A 20 mm square whose sides are half circles outward or inward. Drawn counterclockwise,
  // so left is inside.
  const square = (bends) => [[0, 0], [20, 0], [20, 20], [0, 20]].map((p, i) => (bends[i] ? [...p, bends[i]] : p));
  for (const [bends, area] of [
    [[0, -10, 0, 0], 400 + half(10)], [[-10, 0, 0, 0], 400 + half(10)], [[0, 8, 0, 0], 400 - 116.8],
    [[-10, -10, -10, -10], 400 + 4 * half(10)],
  ]) {
    const m = new Modeler(cad);
    m.commit({ type: 'extrude', frame: GROUND, shapes: [{ kind: 'outline', points: square(bends) }], distance: 5 });
    if (bends[1] === 8) {
      const r = (100 + 64) / 16;
      const angle = 2 * Math.asin(10 / r);
      near(volume(m), (400 - (r * r * (angle - Math.sin(angle))) / 2) * 5, 'bent in');
    } else near(volume(m), area * 5, String(bends));
  }
  const m = new Modeler(cad);
  const shape = { kind: 'outline', points: square([0, -10, 0, 0]).map(([x, y, b]) => (b ? [x + 40, y, b] : [x + 40, y])), repeat: { kind: 'circle', count: 4, x: 0, y: 0 } };
  m.commit({ type: 'extrude', frame: GROUND, shapes: [shape], distance: 5 });
  assert.equal(m.parts.length, 4);
  for (const p of m.parts) near(m.describe(p).volume, (400 + half(10)) * 5, 'each copy');
});
