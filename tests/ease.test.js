// Checks the shortcuts of the modelling page: holes, edges alike, lining up, names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCad } from '../src/cad/loadCad.js';
import { Modeler } from '../src/model/modeler.js';
import { align } from '../src/model/align.js';
import { alikeEdges } from '../src/model/alike.js';
import { holesTool } from '../src/model/holesTool.js';
import { againstTool, placeTool } from '../src/model/realTools.js';
import { boxTool, mirrorTool } from '../src/model/tools.js';
import { bottomOf, carriersOf, ridersOf, withRiders } from '../src/model/riders.js';
import { spotIn, spotOf, wayOf } from '../src/library/place.js';
import { PARTS, partOf } from '../src/library/catalogue.js';
import { electronicsFor, placeElectronics } from '../src/model/electronics.js';
import { fitsOn } from '../src/library/fits.js';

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

/** What the page gives useSpot() after a tap: on a face of a part, seen from above. */
const spotOn = (m, id, face, point) => {
  const picture = m.describe(m.part(id));
  return { hit: { point, normal: face.normal ?? [0, 0, 1] }, face, picture, part: id, eye: [0, -200, 300] };
};

test('put against: a side of one part goes flat on another one, and they can become one', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 60, depth: 40, height: 10 });
  m.commit({ type: 'box', width: 10, depth: 20, height: 30, x: 80 });
  const arm = m.describe(m.part(2));
  const left = arm.faces.find((f) => f.normal[0] < -0.99); // 20 × 30 mm
  const plateTop = top(m.describe(m.part(1)));
  const tool = againstTool(2, 'Arm', left, arm);
  assert.equal(tool.step(), null, 'nothing to do before the tap');
  assert.ok(tool.useSpot(spotOn(m, 1, plateTop, [12.2, 0.4, 10]), 1));
  m.commit(tool.step());
  const { min, max } = m.describe(m.part(2));
  near(min[2], 10, 'it lies on the plate');
  near(max[2], 20);
  near((min[0] + max[0]) / 2, 12);
  near(volume(m), 24000);
  m.undo();
  tool.values.joined = true;
  m.commit(tool.step());
  assert.equal(m.parts.length, 1);
  near(volume(m), 24000 + 6000, 'joined');
});

test('put against: the hole of an arm goes over a post, and on the shaft of a servo', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 60, depth: 40, height: 10 });
  const plateTop = top(m.describe(m.part(1)));
  m.commit({ type: 'extrude', part: 1, frame: { origin: plateTop.centre, x: [1, 0, 0], y: [0, 1, 0], normal: [0, 0, 1] }, shapes: [{ kind: 'circle', x: 10, y: 5, diameter: 6 }], distance: 12 });
  m.commit({ type: 'box', width: 50, depth: 12, height: 4, x: 90 });
  const face = top(m.describe(m.part(2)));
  m.commit({ type: 'holes', part: 2, face: face.id, spots: [[-19, 0]], diameter: 6.4, depth: null, head: null });
  const arm = m.describe(m.part(2));
  const hole = arm.faces.find((f) => f.hole);
  const post = m.describe(m.part(1)).faces.find((f) => f.kind === 'round' && !f.hole);
  const tool = againstTool(2, 'Arm', hole, arm);
  assert.ok(tool.useSpot(spotOn(m, 1, post, [13, 5, 15]), 1));
  m.commit(tool.step());
  const moved = m.describe(m.part(2));
  near(moved.min[2], 10, 'down on the plate');
  const at = moved.faces.find((f) => f.hole);
  near(at.base[0], 10);
  near(at.base[1], 5);

  m.commit({ type: 'real', real: 'servo-standard' });
  const servo = m.describe(m.parts.at(-1));
  const again = againstTool(2, 'Arm', at, moved);
  assert.ok(again.useSpot({ hit: { point: [0, 0, 80], normal: [0, 0, 1] }, face: null, picture: servo, part: 3, eye: [0, -200, 300] }, 1));
  m.commit(again.step());
  const onServo = m.describe(m.part(2)).faces.find((f) => f.hole);
  const { at: shaft } = partOf('servo-standard').moves;
  near(onServo.base[0], shaft[0]);
  near(onServo.base[1], shaft[1]);
  near(Math.min(onServo.base[2], onServo.base[2] + 4 * onServo.axis[2]), shaft[2], 'at the foot of the shaft');
});

test('a servo that is put on a plate cuts its own pocket and screw holes', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 90, depth: 60, height: 8 });
  const before = volume(m);
  const tool = placeTool({ id: 'servo-standard', free: { point: [0, 0, 0], normal: [0, 0, 1] } });
  assert.ok(tool.useSpot(spotOn(m, 1, top(m.describe(m.part(1))), [0, 0, 8]), 1));
  assert.equal(tool.values.room, true);
  m.commit(tool.step());
  assert.equal(m.parts.length, 2);
  assert.ok(before - volume(m) > 40 * 20 * 8, 'the body goes through');
  assert.equal(m.describe(m.part(1)).faces.filter((f) => f.hole).length, 4, 'four screw holes');
  m.undo();
  assert.equal(m.parts.length, 1, 'one undo takes back both');
  near(volume(m), before);
  // Standing on its wheels: nothing to cut.
  const wheel = placeTool({ id: 'wheel-65', free: { point: [0, 0, 0], normal: [0, 0, 1] } });
  assert.equal(wheel.step().room, undefined);
});

test('trying things out uses up no numbers, and a new servo stands on the floor', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 20, depth: 20, height: 10 });
  for (let width = 5; width < 10; width++) m.preview({ type: 'box', width, depth: 20, height: 10, x: 50 });
  m.preview({ type: 'cylinder', diameter: 5, height: 5, x: 50 });
  m.commit({ type: 'cylinder', diameter: 6, height: 5, x: 50 });
  assert.deepEqual(m.parts.map((p) => p.name), ['Box 1', 'Cylinder 2']);
  m.undo();
  m.commit({ type: 'box', width: 20, depth: 20, height: 10, x: 50 });
  assert.equal(m.parts[1].id, 3, 'an id is never used twice');
  const { place } = placeTool({ id: 'servo-sg90', free: { point: [0, 0, 0], normal: [0, 0, 1] } });
  assert.equal(place.at[2], 0);
});

test('every real part can be put on the bare floor, and on a plate', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 200, depth: 200, height: 5 });
  const floor = { hit: { point: [50, 20, 0], normal: [0, 0, 1] }, face: { kind: 'flat', centre: [0, 0, 0], normal: [0, 0, 1] }, picture: null, part: null, eye: [0, -200, 300] };
  const plate = spotOn(m, 1, top(m.describe(m.part(1))), [20, 10, 5]);
  for (const { id } of PARTS) {
    for (const spot of [floor, plate]) {
      const tool = placeTool({ id, free: { point: [0, 0, 0], normal: [0, 0, 1] } });
      assert.ok(tool.useSpot(spot, 1), id);
      const { place, on } = tool.step();
      assert.ok(Object.values(place).flat().every(Number.isFinite), id);
      assert.equal(on, spot === floor ? undefined : 1, id);
    }
  }
});

test('what fits: every offer really goes on the shaft or into the holes', () => {
  assert.deepEqual(fitsOn(partOf('motor-tt')).slice(0, 1), ['wheel-65']);
  assert.ok(fitsOn(partOf('servo-sg90')).includes('horn-micro'));
  assert.ok(!fitsOn(partOf('motor-37')).some((id) => id.startsWith('horn')), 'the arms of servos have teeth');
  for (const card of PARTS) {
    for (const id of fitsOn(card)) assert.ok(partOf(id), `${card.id}: ${id}`);
  }
});

test('a small car: the motor lies at the edge, the wheel comes along, the mirror stands in the middle', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 120, depth: 80, height: 4 });
  const free = { point: [0, 0, 0], normal: [0, 0, 1] };
  const plateTop = top(m.describe(m.part(1)));
  const motor = placeTool({ id: 'motor-tt', free });
  assert.ok(motor.useSpot(spotOn(m, 1, plateTop, [45, -25, 4]), 1));
  m.commit(motor.step());
  const placed = m.part(2);
  assert.equal(placed.on, 1);
  const shaft = partOf('motor-tt').moves;
  const at = spotOf(placed.place, shaft.at);
  near(at[0], 45, 'the shaft is where you tapped');
  assert.ok([shaft, shaft.also].some((s) => wayOf(placed.place, s.axis)[1] < -0.99), 'it points out over the near edge');
  assert.ok(m.describe(placed).min[0] < 0, 'the motor lies inward');
  near(volume(m), 120 * 80 * 4, 'nothing is shaved off the plate for a motor that only lies on it');
  const wheel = placeTool({ id: 'wheel-65', free });
  assert.ok(wheel.useSpot({ hit: { point: [45, -80, 15], normal: [0, 0, 1] }, face: null, picture: m.describe(placed), part: 2, eye: [45, -200, 40] }, 1));
  m.commit(wheel.step());
  assert.equal(m.part(3).on, 2);
  assert.ok(m.describe(m.part(3)).max[1] < -39.9, 'the wheel stays beside the plate');

  const parts = new Map(m.parts.map((p) => [p.id, p]));
  assert.deepEqual(ridersOf(parts, [1]).sort(), [2, 3]);
  assert.deepEqual(ridersOf(parts, [2]), [3]);
  assert.equal(bottomOf(parts, 3), 1);
  assert.equal(bottomOf(parts, 1), null);
  const box = (id) => m.describe(m.part(id));
  const mirror = withRiders(mirrorTool([2], box(2), { name: 'Plate', box: box(1) }), ridersOf(parts, [2]));
  assert.equal(mirror.values.axis, 'y', 'across the short way, because the motor lies at that side');
  m.commit(mirror.step());
  assert.equal(m.parts.length, 5);
  const [motor2, wheel2] = m.parts.slice(-2);
  assert.equal(motor2.on, 1, 'it sits on the same plate');
  assert.equal(wheel2.on, motor2.id, 'and the wheel on the new motor');
  near(m.describe(wheel2).max[1], -box(3).min[1]);

  assert.deepEqual(carriersOf(parts, 3, (id) => Boolean(parts.get(id).real)), [2], 'a wheel belongs to its motor, but not to the plate');

  // Everything on the plate moves with it, also after saving and opening.
  const again = new Modeler(cad);
  again.load(m.save());
  const all = ridersOf(new Map(again.parts.map((p) => [p.id, p])), [1]);
  assert.equal(all.length, 4);
  const before = again.describe(again.part(3)).min[2];
  assert.deepEqual(again.commit({ type: 'move', parts: [1], along: all, x: 0, y: 0, z: 30 }).parts, [1]);
  near(again.describe(again.part(3)).min[2], before + 30);
});

test('a caster goes under the plate, and a mirrored servo gets its own pocket', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 160, depth: 80, height: 6 });
  const free = { point: [0, 0, 0], normal: [0, 0, 1] };
  const plate = () => m.describe(m.part(1));
  const caster = placeTool({ id: 'caster-ball', free });
  assert.ok(caster.useSpot(spotOn(m, 1, top(plate()), [-60, 0, 6]), 1));
  m.commit(caster.step());
  const { min, max } = m.describe(m.part(2));
  near(max[2], 0);
  near((min[0] + max[0]) / 2, -60);
  caster.values.side = 'this';
  caster.changed('side');
  assert.ok(caster.step().place.at[2] > 5.9, 'or on top, if you want that');
  const start = volume(m);
  const servo = placeTool({ id: 'servo-sg90', free });
  assert.ok(servo.useSpot(spotOn(m, 1, top(plate()), [40, 20, 6]), 1));
  m.commit(servo.step());
  const one = start - volume(m);
  assert.ok(one > 0);
  m.commit({ type: 'mirror', parts: [3], plane: { origin: [0, 0, 0], normal: [1, 0, 0] }, keep: 'both', room: true });
  near(start - volume(m), 2 * one);
  assert.equal(m.parts.length, 4);
  m.undo();
  near(start - volume(m), one);
});

test('electronics: the right parts, on free places, not in each other, and with one undo', () => {
  assert.equal(electronicsFor(['wheel-65']), null, 'nothing drives it');
  const car = electronicsFor(['motor-tt', 'motor-tt', 'wheel-65']);
  assert.deepEqual(car.parts, ['driver-l298n', 'pico', 'converter-lm2596']);
  assert.deepEqual(electronicsFor(['servo-sg90', 'pico', 'battery-2s']).parts, ['converter-lm2596', 'converter-lm2596']);
  assert.deepEqual(electronicsFor(['stepper-17']).batteries[0], ['battery-3s']);

  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 180, depth: 110, height: 4 });
  m.commit({ type: 'box', width: 6, depth: 60, height: 30, x: 20 }); // a wall that stands on the plate
  m.commit({ type: 'move', parts: [2], x: 0, y: 0, z: 4 });
  m.commit({ type: 'holes', part: 1, face: top(m.describe(m.part(1))).id, spots: [[-50, 0]], diameter: 30, depth: null, head: null });
  const motor = placeTool({ id: 'motor-tt', free: { point: [0, 0, 0], normal: [0, 0, 1] } });
  motor.useSpot(spotOn(m, 1, top(m.describe(m.part(1))), [60, -40, 4]), 1);
  m.commit(motor.step());
  const pictures = () => new Map(m.parts.map((p) => [p.id, { picture: m.describe(p) }]));
  const before = m.parts.length;
  const { list, left } = placeElectronics(pictures(), electronicsFor(['motor-tt']));
  assert.deepEqual(left, []);
  m.commit({ type: 'electronics', list, room: { space: 0.2, screws: 'through', wires: true } });
  assert.equal(m.parts.length, before + list.length);
  const boxes = [...pictures()].map(([id, { picture }]) => ({ id, ...picture }));
  for (const { on, id } of m.parts.slice(before)) {
    const a = boxes.find((b) => b.id === id);
    assert.equal(on, 1);
    assert.ok(a.min[2] > 3.9, 'on top: below, it would touch the floor');
    for (const b of boxes) {
      if (b.id === id || b.id === 1) continue;
      assert.ok([0, 1, 2].some((i) => a.min[i] >= b.max[i] || b.min[i] >= a.max[i]), `${m.part(id).name} is not inside ${m.part(b.id).name}: ${a.min} ${a.max} / ${b.min} ${b.max}`);
    }
    if (a.min[2] > 3) { // on the top: not over the big hole
      const [x, y] = [0, 1].map((i) => Math.max(a.min[i] - [-50, 0][i], [-50, 0][i] - a.max[i], 0));
      assert.ok(Math.hypot(x, y) >= 14.5, 'not over the hole');
    }
  }
  m.undo();
  assert.equal(m.parts.length, before);
  // Far too small: it says what doesn't fit.
  const tiny = new Modeler(cad);
  tiny.commit({ type: 'box', width: 20, depth: 20, height: 4 });
  tiny.commit({ type: 'real', real: 'motor-tt', place: { at: [0, 0, 5], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } });
  assert.ok(placeElectronics(new Map(tiny.parts.map((p) => [p.id, { picture: tiny.describe(p) }])), electronicsFor(['motor-tt'])).left.length > 0);
});

test('holes can be dragged with every kind of head', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 40, depth: 40, height: 10 });
  const picture = m.describe(m.part(1));
  const tool = holesTool(1, top(picture), picture, [5, 5, 10], () => 1);
  for (const head of ['none', 'sunk', 'slanted']) {
    tool.values.head = head;
    assert.equal(tool.arrows().length, 1, head);
    assert.deepEqual(tool.arrows()[0].onDrag([-8, 3, 10], 0).spots, [[-8, 3]]);
  }
});

test('a new box stays beside the others while you make it larger, until you move it', () => {
  const beside = (size) => 50 + size / 2;
  const tool = boxTool(beside);
  tool.values.width = 90;
  tool.changed('width');
  assert.equal(tool.values.x, 95);
  tool.values.x = 10;
  tool.changed('x');
  tool.values.width = 20;
  tool.changed('width');
  assert.equal(tool.values.x, 10);
});

test('what sits on a part comes along when you put that part somewhere else', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 60, depth: 40, height: 10 });
  m.commit({ type: 'box', width: 80, depth: 30, height: 6, x: 120 });
  const free = { point: [0, 0, 0], normal: [0, 0, 1] };
  const servo = placeTool({ id: 'servo-sg90', free });
  servo.useSpot(spotOn(m, 1, top(m.describe(m.part(1))), [0, 0, 10]), 1);
  m.commit(servo.step());
  const horn = placeTool({ id: 'horn-disc', free });
  horn.useSpot({ hit: { point: [0, 0, 60], normal: [0, 0, 1] }, face: null, picture: m.describe(m.part(3)), part: 3, eye: [0, -200, 300] }, 1);
  m.commit(horn.step());
  /** Where the horn is, as seen from the servo. */
  const seen = () => spotIn(m.part(3).place, m.part(4).place.at);
  const before = seen();
  const parts = () => new Map(m.parts.map((p) => [p.id, p]));

  // The whole box, with its left side on the other plate
  const picture = m.describe(m.part(1));
  const side = picture.faces.find((f) => f.normal?.[0] < -0.99);
  const tool = againstTool(1, 'Box', side, picture, ridersOf(parts(), [1]));
  tool.useSpot(spotOn(m, 2, top(m.describe(m.part(2))), [120, 0, 6]), 1);
  assert.deepEqual(tool.step().along, [3, 4]);
  m.commit(tool.step());
  near(m.describe(m.part(1)).min[2], 6);
  seen().forEach((v, i) => near(v, before[i]));
  // The servo still sits in its pocket: they don't overlap
  near(cad.measureVolume(m.part(1).shape.clone().intersect(m.part(3).shape.clone())), 0);

  // The servo alone, back on the plate: its horn stays on it
  const again = placeTool({ id: 'servo-sg90', part: 3, along: ridersOf(parts(), [3]) });
  again.useSpot(spotOn(m, 2, top(m.describe(m.part(2))), [90, 0, 6]), 1);
  m.commit(again.step());
  seen().forEach((v, i) => near(v, before[i]));
});

test('electronics don’t go on an arm that moves', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 60, depth: 40, height: 10 });
  m.commit({ type: 'real', real: 'servo-sg90', on: 1, place: { at: [0, 0, 30], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } });
  m.commit({ type: 'box', width: 200, depth: 100, height: 4, y: 200 });
  const parts = new Map(m.parts.map((p) => [p.id, { on: p.on, picture: m.describe(p) }]));
  parts.get(3).on = 2;
  assert.ok(placeElectronics(parts, electronicsFor(['servo-sg90'])).list.every((p) => p.on === 1));
});

test('put against: the end of an arm that you tapped lands on the place, and near the middle it is the middle', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'box', width: 60, depth: 60, height: 10 });
  m.commit({ type: 'box', width: 90, depth: 20, height: 5, x: 100 });
  const picture = m.describe(m.part(2));
  const tool = againstTool(2, 'Arm', top(picture), picture, [], [100 - 35.2, 1.7, 5]);
  tool.useSpot(spotOn(m, 1, top(m.describe(m.part(1))), [0, 0, 10]), 1);
  m.commit(tool.step());
  const { min, max } = m.describe(m.part(2));
  near(min[1], -10, 'on its middle line');
  near(Math.min(Math.abs(min[0]), max[0]), 10, 'its end is 10 mm from the place');
  near(min[2], 10);
});
