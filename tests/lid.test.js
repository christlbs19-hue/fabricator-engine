// "Close it": a lid on an opening, with what is inside left where it is.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MachineSim } from '../src/machine/machineSim.js';
import { highestIn, lidTool, openingAt } from '../src/model/lid.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { Builder } from './machineHelp.js';

const mujoco = await loadMujoco();
const near = (value, wanted, off, what) => assert.ok(Math.abs(value - wanted) <= off, `${what}: ${value} instead of ${wanted}`);
const TOP = (z) => ({ origin: [0, 0, z], x: [1, 0, 0], y: [0, 1, 0], normal: [0, 0, 1] });
const FRONT = { origin: [0, -15, 0], x: [1, 0, 0], y: [0, 0, 1], normal: [0, -1, 0] };
const box = (b, id) => { const { min, max } = b.box(id); return max.map((v, i) => v - min[i]); };
const up = (way) => (f) => f.kind === 'flat' && way.every((v, i) => Math.abs(v - f.normal[i]) < 1e-6);

/** 40 × 30 × 20, with a pocket of 30 × 20 × 15 in it, open on top. */
function tray({ shapes = [{ kind: 'rectangle', x: 0, y: 0, width: 30, height: 20, angle: 0 }], depth = 15 } = {}) {
  const b = new Builder();
  const id = b.plate(40, 30, 20);
  b.m.commit({ type: 'extrude', part: id, frame: TOP(20), shapes, distance: -depth });
  return { b, id };
}
const others = (b, id) => b.m.parts.filter((p) => p.id !== id).map((p) => b.box(p.id));
/** Like a tap and then values. */
function close(b, id, where, values = {}) {
  const tool = lidTool(id, openingAt(b.box(id), where), others(b, id));
  Object.assign(tool.values, values);
  const { parts: [lid] } = b.m.commit(tool.step());
  return { lid, tool };
}
const common = (b, one, two) => { const [x, y] = [one, two].map((i) => b.m.part(i).shape); const c = x.clone().intersect(y.clone()); return c.faces.length ? b.m.cad.measureVolume(c) : 0; };

test('the same opening from its rim, the face around it and its bottom; none on the other sides', () => {
  const { b, id } = tray();
  const picture = b.box(id);
  const face = (way, which) => picture.faces.filter(up(way)).sort((p, q) => q.centre[2] - p.centre[2]).at(which).id;
  const rim = openingAt(picture, { face: face([0, 0, 1], 0) });
  assert.equal(openingAt(picture, { edges: [rim.ids[2]] }).face, rim.face);
  assert.equal(openingAt(picture, { face: face([0, 0, 1], 1) }).face, rim.face, 'bottom');
  assert.equal(openingAt(picture, { face: face([0, 0, -1], 0) }), null);
  assert.equal(openingAt(picture, { edges: [picture.faces.find((f) => f.id === rim.face.id).outline[0]] }), null);
  assert.equal(openingAt({ ...picture, real: 'servo-sg90' }, { face: rim.face.id }), null);
});

test('a lid with a lip: as large as the side, with air around the lip, touching only the rim', () => {
  const { b, id } = tray();
  const { lid } = close(b, id, { face: openingAt(b.box(id), { face: b.box(id).faces.filter(up([0, 0, 1]))[0].id }).face.id });
  box(b, lid).forEach((v, i) => near(v, [40, 30, 4][i], 1e-6, 'size'));
  near(b.box(lid).volume, 40 * 30 * 2 + 29.6 * 19.6 * 2, 0.01, 'volume');
  near(common(b, lid, id), 0, 1e-6, 'inside each other');
  assert.deepEqual([b.m.part(lid).on, b.m.part(lid).holds], [id, [id]]);
  b.m.undo();
  assert.equal(b.m.parts.length, 1);
});

test('what is inside stays there: the lip is only as long as there is room', () => {
  for (const [high, fit, lip] of [[10, 'lip', 2], [13.8, 'lip', 1], [14.8, 'flat', 0]]) {
    const { b, id } = tray();
    const inside = b.plate(20, 10, high, { at: [0, 0, 5] });
    const before = b.box(inside);
    const { lid, tool } = close(b, id, { face: b.box(id).faces.filter(up([0, 0, 1])).sort((p, q) => q.centre[2] - p.centre[2])[0].id });
    assert.equal(tool.values.fit, fit, `${high}`);
    near(tool.step().lip, lip, 1e-6, `lip over ${high}`);
    assert.equal(tool.warnings.length, fit === 'flat' ? 1 : 0, `${tool.warnings}`);
    near(common(b, lid, inside), 0, 1e-6, `${high}: in the component`);
    assert.deepEqual(b.box(inside).min, before.min);
  }
  const { b, id } = tray();
  b.plate(20, 10, 18, { at: [0, 0, 5] });
  const opening = openingAt(b.box(id), { face: b.box(id).faces.filter(up([0, 0, 1])).sort((p, q) => q.centre[2] - p.centre[2])[0].id });
  near(highestIn(opening, others(b, id)), 3, 1e-4, 'sticks out');
  assert.match(lidTool(id, opening, others(b, id)).warnings[0], /sticks out by 3 mm/);
});

test('a window in a side wall gets a small lid around it; round, tiny and posts too', () => {
  const { b, id } = tray();
  b.m.commit({ type: 'extrude', part: id, frame: FRONT, shapes: [{ kind: 'rectangle', x: 0, y: 10, width: 12, height: 4, angle: 0 }], distance: -5 });
  const { lid, tool } = close(b, id, { face: b.box(id).faces.find(up([0, -1, 0])).id });
  assert.equal(tool.values.cover, 'opening');
  const wide = tool.values.edge;
  const size = box(b, lid);
  near(size[0], 12 + 2 * wide, 1e-3, 'width'); near(size[2], 4 + 2 * wide, 1e-3, 'height');
  near(common(b, lid, id), 0, 1e-6, 'inside each other');

  const round = tray({ shapes: [{ kind: 'circle', x: 0, y: 0, diameter: 16 }] });
  const on = close(round.b, round.id, { face: openingAt(round.b.box(round.id), { face: round.b.box(round.id).faces.filter(up([0, 0, 1])).sort((p, q) => q.centre[2] - p.centre[2])[0].id }).face.id }, { cover: 'opening', edge: 2 });
  near(box(round.b, on.lid)[0], 20, 1e-3, 'round');

  const tiny = new Builder();
  const small = tiny.plate(4, 4, 3);
  tiny.m.commit({ type: 'extrude', part: small, frame: TOP(3), shapes: [{ kind: 'rectangle', x: 0, y: 0, width: 2, height: 2, angle: 0 }], distance: -2 });
  const t = close(tiny, small, { face: tiny.box(small).faces.filter(up([0, 0, 1])).sort((p, q) => q.centre[2] - p.centre[2])[0].id });
  near(common(tiny, t.lid, small), 0, 1e-6, 'tiny');

  const post = tray();
  post.b.m.commit({ type: 'extrude', part: post.id, frame: TOP(5), shapes: [{ kind: 'circle', x: 0, y: 0, diameter: 5 }], distance: 15 });
  const over = close(post.b, post.id, { face: post.b.box(post.id).faces.filter(up([0, 0, 1])).sort((p, q) => q.centre[2] - p.centre[2] || q.openings.length - p.openings.length).find((f) => f.openings.length).id });
  near(common(post.b, over.lid, post.id), 0, 1e-6, 'around the post');
});

test('on the Machine page it stays on, round ones too, also turned upside down', () => {
  for (const shapes of [undefined, [{ kind: 'circle', x: 0, y: 0, diameter: 16 }]]) for (const turn of [0, 180]) {
    const { b, id } = tray({ shapes });
    const { lid } = close(b, id, { face: b.box(id).faces.filter(up([0, 0, 1])).sort((p, q) => q.centre[2] - p.centre[2])[0].id });
    if (turn) b.m.commit({ type: 'rotate', parts: [id, lid], axis: 'x', angle: turn });
    const sim = new MachineSim(mujoco, b.record(), { stand: 'free' });
    assert.equal(sim.assembled.joints.length, 0);
    assert.equal(sim.assembled.groups.length, 1, 'one piece');
    sim.delete();
  }
});

test('sizes that can’t be say why', () => {
  const { b, id } = tray();
  const step = lidTool(id, openingAt(b.box(id), { face: b.box(id).faces.filter(up([0, 0, 1])).sort((p, q) => q.centre[2] - p.centre[2])[0].id }), []).step();
  assert.throws(() => b.m.preview({ ...step, air: 12 }), /too small for a lip/);
  assert.throws(() => b.m.preview({ ...step, air: -1 }), /less than 0/);
  assert.throws(() => b.m.preview({ ...step, edge: 1 }), /gone/);
  assert.throws(() => b.m.preview({ ...step, thickness: 0 }));
});
