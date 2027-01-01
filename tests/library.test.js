// Checks the library of real parts: the facts, the fit shapes, and using them in the modeller.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { loadCad } from '../src/cad/loadCad.js';
import { PARTS as CIRCUIT_PARTS } from '../src/circuit/parts.js';
import { findParts, findSized, GROUPS, hasPicture, PARTS, partOf, SIZED_CHOICES, sizedKind, sizeOf, solidsOf, SOURCES } from '../src/library/catalogue.js';
import { gearDistance, gearOutline } from '../src/library/gears.js';
import { BEARINGS, SCREWS } from '../src/library/mechanics.js';
import { HERE, axisAngle, putOn, spotIn, spotOf, spun, turned, wayOf } from '../src/library/place.js';
import { distanceTo, limitsOfAll } from '../src/library/solids.js';
import { assemble } from '../src/machine/assemble.js';
import { recordOf } from '../src/machine/record.js';
import { goalFor } from '../src/model/goals.js';
import { Modeler } from '../src/model/modeler.js';
import { placeTool, roomTool, sizeTool } from '../src/model/realTools.js';

const cad = await loadCad();
const near = (a, b, within = 1e-3, what = 'value') => assert.ok(Math.abs(a - b) <= within, `${what}: ${a} instead of ${b}`);
const nearAll = (a, b, within, what) => a.forEach((v, i) => near(v, b[i], within, `${what} ${i}`));
const volume = (part) => cad.measureVolume(part.shape);
const defaults = Object.entries(SIZED_CHOICES).map(([, { fields, write }]) => write(...fields.map((f) => f.value)));
const all = [...PARTS, ...defaults.map(partOf)];

test('library: every card is complete and says where it comes from', () => {
  assert.equal(new Set(PARTS.map((p) => p.id)).size, PARTS.length, 'no id twice');
  for (const p of all) {
    assert.ok(p.name && p.about && p.words, p.id);
    assert.ok(GROUPS[p.group], `${p.id}: group`);
    assert.ok(SOURCES[p.from], `${p.id}: source`);
    assert.ok(p.from === 'own' || p.by, `${p.id}: who made the model`);
    assert.ok(p.mass > 0 || p.print, `${p.id}: weight`);
    assert.ok(p.puts.length, `${p.id}: a way to put it on something`);
    for (const h of [...p.holes, ...p.puts, ...p.bores]) near(Math.hypot(...h.dir), 1, 1e-9, `${p.id}: direction`);
    for (const h of p.holes) assert.ok(SCREWS[h.screw] && h.d > 0 && h.length > 0, `${p.id}: hole`);
    // A screw must enter at the surface: a little inside is material, a little outside is air.
    for (const h of p.holes) {
      const at = (far) => Math.min(...solidsOf(p).map((s) => distanceTo(s, h.at.map((v, i) => v + h.dir[i] * far))));
      assert.ok(at(-0.2) < 0 && at(0.15) > 0 || h.sunk, `${p.id}: hole at ${h.at}`);
    }
  }
});

test('library: the fit shapes are as large as the maker’s files', () => {
  // What the maker's file has and the fit shape leaves out on purpose
  const smaller = { 'servo-standard': 2.4, 'servo-round': 4.1, 'motor-tt': 2.1, 'motor-37': 4, pump: 9.1, 'pi-4': 4.6, 'pi-camera': 1.8, 'driver-l298n': 1.5, relay: 3.5, potentiometer: 4.7, 'line-tcrt': 1.6, 'holder-18650': 3.7, 'terminal-2': 3.9, 'screen-lcd': 2.7 };
  for (const p of PARTS.filter(hasPicture)) {
    const data = zlib.gunzipSync(fs.readFileSync(new URL(`../public/library/${p.id}.part`, import.meta.url)));
    const head = JSON.parse(data.subarray(4, 4 + data.readUInt32LE(0)).toString());
    const { min, max } = limitsOfAll(solidsOf(p));
    for (const [a, b] of [[min, head.min], [max, head.max]]) nearAll(a, b, smaller[p.id] ?? 1.2, p.id);
    assert.equal(head.groups.some((g) => g.moves), Boolean(p.moves), `${p.id}: the moving half is known in the picture too`);
  }
  for (const p of all) assert.ok(fs.existsSync(new URL(`../public/library/${sizedKind(p.id)?.kind ?? p.id}.webp`, import.meta.url)), `${p.id}: small picture`);
});

test('library: main sizes and weights are those of the datasheets', () => {
  // Length × width × height in mm (any order), grams. From the makers' datasheets and shops.
  const sheet = {
    'servo-sg90': [[32.3, 11.8, 29.9], 9, 0.8], 'servo-strong': [[54, 19.7, 41.9], 55, 3], 'servo-standard': [[55.5, 20, 41.7], 37, 1], 'servo-20kg': [[54, 20, 40.5], 60, 0.5], 'servo-35kg': [[54, 20, 40.5], 60, 0.5],
    'motor-tt': [[70, 22.5, 37], 30.6, 3], 'stepper-17': [[42.3, 42.3, 55], 220, 1.1], 'stepper-28': [[42, 31, 29], 33, 1.8], 'battery-18650': [[69, 18, 18], 46, 0.6],
    pico: [[51, 21, 3.7], 3, 1.4], 'pi-4': [[88, 58, 19.5], 46, 2.6], 'distance-sound': [[45, 26, 16.5], 8.5, 1], 'wheel-65': [[65, 65, 29], 38, 0.5], 'battery-9v': [[48.5, 26.5, 17.5], 46, 0.6],
  };
  for (const [id, [size, mass, within]] of Object.entries(sheet)) {
    const p = partOf(id);
    nearAll(sizeOf(p).sort((a, b) => a - b), size.sort((a, b) => a - b), within, id);
    near(p.mass, mass, 0.5, `${id} grams`);
  }
  assert.deepEqual([BEARINGS[608].d, BEARINGS[608].D, BEARINGS[608].B], [8, 22, 7]);
  near(partOf('screw-m3x10').mass, 0.9, 0.2, 'M3 × 10 weighs just under a gram');
});

test('library: sizes in an id, and nothing for nonsense', () => {
  assert.equal(partOf('screw-m3x10').name, 'Screw M3 × 10');
  nearAll(sizeOf(partOf('bearing-608')), [22, 22, 7], 1e-9, '608');
  for (const bad of ['screw-m7x10', 'screw-m3x9000', 'gear-3x1x5x3', 'gear-20x1x6x30', 'constructor-1', 'toString', 'nut-', 'screw-m3', '', 'shaft-5x1x1x1.1.1']) assert.equal(partOf(bad), null, bad);
});

test('library: a part that has a twin on the Circuit page names one that exists', () => {
  for (const { id, circuit } of all) if (circuit) assert.ok(CIRCUIT_PARTS[circuit], `${id}: ${circuit}`);
});

test('library: search finds parts by what people call them', () => {
  assert.equal(findParts('micro servo')[0].id, 'servo-sg90');
  assert.ok(findParts('imu').some((p) => p.id === 'balance-bno085'));
  assert.ok(findParts('ultrasonic').some((p) => p.id === 'distance-sound'));
  assert.deepEqual(findSized('bolt'), ['screw']);
  assert.ok(findSized('', 'gears').includes('gear'));
  assert.equal(findParts('banana').length, 0);
  assert.equal(findParts('').length, PARTS.length);
});

test('library: gears have the tooth shape that lets them mesh', () => {
  for (const [teeth, size] of [[12, 1], [20, 1], [40, 2]]) {
    const points = gearOutline(teeth, size);
    const far = points.map(([x, y]) => Math.hypot(x, y));
    near(Math.max(...far), (teeth * size) / 2 + size, 1e-6, 'tip');
    near(Math.min(...far), (teeth * size) / 2 - 1.25 * size, 1e-6, 'bottom');
  }
  // Two gears at the right distance: no point of one is inside the other, at many positions.
  const [a, b] = [gearOutline(20, 2), gearOutline(30, 2)];
  const second = { kind: 'prism', outline: b, from: 0, length: 1, bore: 0 };
  const apart = gearDistance(20, 30, 2);
  let closest = Infinity;
  for (let n = 0; n < 24; n++) {
    const angle = (2 * Math.PI * n) / 24 / 20;
    // Tooth against gap: the second gear turns the other way, 20/30 as fast.
    const other = Math.PI + (Math.PI / 30) - (angle * 20) / 30;
    for (const [x, y] of a) {
      const [u, v] = [x * Math.cos(angle) - y * Math.sin(angle) - apart, x * Math.sin(angle) + y * Math.cos(angle)];
      closest = Math.min(closest, distanceTo(second, [u * Math.cos(-other) - v * Math.sin(-other), u * Math.sin(-other) + v * Math.cos(-other), 0.5]));
    }
  }
  assert.ok(closest > -0.03 && closest < 0.15, `teeth nearly touch: ${closest}`);
});

test('library: turning and placing sums', () => {
  const place = spun(spun(HERE, [0, 0, 1], 90, [10, 0, 0]), [1, 0, 0], 30, [0, 0, 0]);
  nearAll(spotIn(place, spotOf(place, [1, 2, 3])), [1, 2, 3], 1e-9, 'there and back');
  for (const [axis, angle] of [[[0, 0, 1], 180], [[1, 0, 0], 180], [[0.6, 0.8, 0], 180], [[0, 1, 0], 75], [[0, 0, 1], 0]]) {
    const way = axisAngle({ at: [0, 0, 0], x: turned([1, 0, 0], axis, angle), y: turned([0, 1, 0], axis, angle), z: turned([0, 0, 1], axis, angle) });
    for (const v of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) nearAll(turned(v, way.axis, way.angle), turned(v, axis, angle), 1e-6, `${axis} ${angle}`);
  }
});

const PLATE = { type: 'box', width: 80, depth: 40, height: 5 };
const servo = partOf('servo-sg90');

test('real parts: a servo sinks into a plate, and “Make room” cuts exactly what it needs', () => {
  const m = new Modeler(cad);
  m.commit(PLATE);
  const place = putOn(servo.puts[0], { point: [0, 0, 5], normal: [0, 0, 1] });
  nearAll(wayOf(place, [0, 0, 1]), [0, 0, 1], 1e-9, 'shaft up');
  const { parts: [id] } = m.commit({ type: 'real', real: servo.id, place });
  const [, body] = m.parts;
  const box = m.describe(body);
  near(box.max[2], 5 + 29.9 - 15.9, 0.02, 'the shaft ends as high as it should above the plate');
  m.commit({ type: 'room', parts: [id], space: 0.2, screws: 'through', wires: false });
  const holes = 2 * Math.PI * 1.2 ** 2 * 5; // M2 slides through 2.4 mm
  near(80 * 40 * 5 - volume(m.parts[0]), (22.5 + 0.4) * (11.8 + 0.4) * 5 + holes, 1.5, 'pocket and two holes');
  const round = m.describe(m.parts[0]).faces.filter((f) => f.kind === 'round' && f.hole);
  assert.deepEqual(round.map((f) => f.diameter), [2.4, 2.4]);
  near(cad.measureVolume(m.parts[0].shape.clone().intersect(m.parts[1].shape.clone())), 0, 0.01, 'they no longer overlap');
  assert.equal(m.parts.length, 2);
});

test('real parts: other ways to make room', () => {
  const start = () => {
    const m = new Modeler(cad);
    m.commit(PLATE);
    m.commit({ type: 'real', real: servo.id, place: putOn(servo.puts[0], { point: [0, 0, 5], normal: [0, 0, 1] }) });
    return m;
  };
  const holes = (m) => m.describe(m.parts[0]).faces.filter((f) => f.hole).map((f) => f.diameter);
  let m = start();
  m.commit({ type: 'room', parts: [2], space: 0.2, screws: 'bite' });
  assert.deepEqual(holes(m), [1.7, 1.7], 'M2 cuts its thread into 1.7 mm');
  m = start();
  m.commit({ type: 'room', parts: [2], space: 0.2, screws: 'none' });
  assert.deepEqual(holes(m), []);
  m.commit({ type: 'move', parts: [2], x: 0, y: 200, z: 0 });
  assert.throws(() => m.commit({ type: 'room', parts: [2], space: 0.2, screws: 'none' }), /touches nothing/);
  assert.throws(() => m.commit({ type: 'room', parts: [2], space: 9, screws: 'none' }), /between 0 and 5/);
  // A motor with threads in its front: the screws come through your plate from the other side.
  m = new Modeler(cad);
  m.commit({ type: 'box', width: 60, depth: 60, height: 4 });
  const stepper = partOf('stepper-17');
  m.commit({ type: 'real', real: 'stepper-17', place: putOn(stepper.puts[0], { point: [0, 0, 0], normal: [0, 0, -1] }) });
  m.commit({ type: 'room', parts: [2], space: 0.2, screws: 'through' });
  const found = holes(m).sort((a, b) => a - b);
  nearAll(found.slice(0, 4), [3.4, 3.4, 3.4, 3.4], 1e-3, 'four M3 holes');
  assert.ok(found.includes(22.4) && found.length === 6, `the round collar and the shaft: ${found}`);
});

test('real parts: they move, turn, copy, repeat and mirror as a whole', () => {
  const m = new Modeler(cad);
  m.commit({ type: 'real', real: 'servo-sg90', place: { ...HERE, at: [20, 0, 0] } });
  const size = volume(m.parts[0]);
  m.commit({ type: 'rotate', parts: [1], axis: 'x', angle: 40 });
  m.commit({ type: 'move', parts: [1], x: 3, y: 4, z: 5, copy: true });
  m.commit({ type: 'pattern', parts: [1], pattern: { kind: 'circle', axis: 'z', count: 3, centre: [0, 0, 0] } });
  m.commit({ type: 'mirror', parts: [1], plane: { origin: [0, 0, 0], normal: [1, 0, 0] }, keep: 'both' });
  assert.equal(m.parts.length, 5);
  for (const p of m.parts) {
    assert.equal(p.name, servo.name);
    near(volume(p), size, 0.01, 'same shape');
    const tip = spotOf(p.place, [5.1, 0, 29.9]); // end of its shaft
    const { min, max } = m.describe(p);
    assert.ok(tip.every((v, i) => v > min[i] - 0.01 && v < max[i] + 0.01), 'place and shape belong together');
  }
  // The mirrored one looks like a mirror image of the first
  const image = m.parts[0].shape.clone().mirror([1, 0, 0], [0, 0, 0]);
  near(cad.measureVolume(image.intersect(m.parts[4].shape.clone())), size, 0.5, 'mirror image');
  const { x, y, z } = m.parts[4].place;
  near(x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0]), 1, 1e-9, 'not inside out');
});

test('real parts: they can’t be changed by accident, aren’t printed, and stay after a cut', async () => {
  const m = new Modeler(cad);
  m.commit(PLATE);
  m.commit({ type: 'real', real: 'servo-sg90' });
  const top = m.describe(m.parts[1]).faces.find((f) => f.kind === 'flat').id;
  for (const step of [{ type: 'push', part: 2, face: top, distance: 3 }, { type: 'shell', part: 2, face: top, thickness: 1 }, { type: 'join', parts: [1, 2] }, { type: 'overlap', parts: [1, 2] }, { type: 'split', parts: [2], plane: { origin: [0, 0, 5], normal: [0, 0, 1] }, keep: 'both' }]) {
    assert.throws(() => m.commit(step), /real part/, step.type);
  }
  m.commit({ type: 'cut', parts: [2, 1] }); // whichever was tapped first
  assert.deepEqual(m.parts.map((p) => Boolean(p.real)), [false, true]);
  assert.ok(volume(m.parts[0]) < 80 * 40 * 5 - 1000);
  const triangles = async (blob) => new DataView(await blob.arrayBuffer()).getUint32(80, true);
  assert.equal(await triangles(m.exportSTL()), await triangles(m.exportSTL([1])), 'only your own part');
  assert.throws(() => m.exportSTL([2]), /buy/);
  m.commit({ type: 'real', real: 'gear-20x1x6x5' });
  assert.ok(await triangles(m.exportSTL([3])) > 200, 'but a gear is printed');
});

test('real parts: saving keeps them, and old models still open', () => {
  const m = new Modeler(cad);
  m.commit(PLATE);
  m.commit({ type: 'real', real: 'bearing-608', place: { ...HERE, at: [1, 2, 3] } });
  m.commit({ type: 'delete', parts: [1] });
  m.commit({ type: 'box', width: 10, depth: 10, height: 10 });
  const other = new Modeler(cad);
  other.load(m.save());
  assert.deepEqual(other.parts.map((p) => p.id), [2, 3], 'the same ids');
  assert.deepEqual(other.parts[0].place.at, [1, 2, 3]);
  near(volume(other.parts[0]), volume(m.parts[0]), 0.01);
  assert.equal(other.newPart(other.parts[1].shape, 'x').id, 4);
  const old = JSON.stringify({ version: 1, parts: [{ name: 'Box 1', shape: m.parts[1].shape.serialize() }] });
  other.load(old);
  assert.equal(other.parts.length, 1);
  assert.throws(() => other.load(JSON.stringify({ version: 3, parts: [] })), /newer version/);
});

test('real parts: put on a wall it stands upright, turned as asked', () => {
  const put = servo.puts[2]; // on its side
  const wall = { point: [0, -20, 30], normal: [0, -1, 0] };
  const place = putOn(put, wall);
  nearAll(place.z, [0, 0, 1], 1e-9, 'its top is up');
  nearAll(spotOf(place, put.at), wall.point, 1e-9, 'it touches there');
  const quarter = putOn(put, wall, { turn: 90, across: 5, up: 2, distance: 1 });
  near(Math.abs(quarter.z[0]), 1, 1e-9, 'now it lies');
  near(spotOf(quarter, put.at)[1], -21, 1e-9, '1 mm away from the wall');
});

test('put on: a tap finds the right place for each kind of part', () => {
  const m = new Modeler(cad);
  const eye = [100, -300, 400];
  const spot = (part, face, point) => ({ hit: { point, normal: face.normal ?? [0, 0, 1] }, face, picture: m.describe(part), eye });
  const placeOf = (card, s, more) => {
    const found = goalFor(card, s);
    return { ...found, name: card.puts[found.put].name, place: putOn(card.puts[found.put], found.goal, { ...found, ...more }) };
  };
  m.commit(PLATE);
  // On a flat face: where you tapped, in whole mm from the middle
  const top = m.describe(m.parts[0]).faces.find((f) => f.kind === 'flat' && f.normal[2] > 0.9);
  let put = placeOf(servo, spot(m.parts[0], top, [12.3, 4.4, 5]));
  assert.deepEqual([put.name, put.across, put.up], ['Sunk in', 12, 4]);
  nearAll(spotOf(put.place, [0, 0, 15.9]), [12, 4, 5], 1e-6, 'under the ears');

  // An arm goes on the shaft of a servo, wherever you tap the servo
  m.commit({ type: 'real', real: 'servo-sg90', place: put.place });
  const horn = partOf('horn-micro');
  put = placeOf(horn, spot(m.parts[1], { kind: 'flat', centre: [0, 0, 0], normal: [0, 0, 1] }, [0, 0, 10]));
  nearAll(spotOf(put.place, [0, 0, 0]), spotOf(m.parts[1].place, [5.1, 0, 27.3]), 1e-6, 'just above the servo');
  nearAll(put.place.z, m.parts[1].place.z, 1e-9, 'same axis');

  // The yellow motor has a shaft on both sides: the one near your finger counts
  m.commit({ type: 'real', real: 'motor-tt' });
  const [motor, wheel] = [m.parts[2], partOf('wheel-65')];
  for (const side of [1, -1]) {
    put = placeOf(wheel, spot(motor, { kind: 'other' }, [19, side * 9, 11]));
    near(spotOf(put.place, [0, 0, 0])[1] * side > 30, true, 0, 'the wheel is outside');
    nearAll(put.place.z, [0, -side, 0], 1e-9, 'its hub looks at the motor');
  }

  // A screw enters a hole from the side you look at; a bearing goes into a hole too
  m.commit({ type: 'extrude', part: 1, frame: { origin: [0, 0, 5], x: [1, 0, 0], y: [0, 1, 0], normal: [0, 0, 1] }, shapes: [{ kind: 'circle', x: -20, y: 0, diameter: 3.4 }], distance: 0, through: true });
  const hole = m.describe(m.parts[0]).faces.find((f) => f.hole);
  const screw = partOf('screw-m3x10');
  put = placeOf(screw, spot(m.parts[0], hole, [-20, 0, 5]));
  nearAll(spotOf(put.place, [0, 0, 10]), [-20, 0, 5], 1e-3, 'the head sits on top');
  put = placeOf(screw, { ...spot(m.parts[0], hole, [-20, 0, 0]), eye: [0, 0, -300] });
  nearAll(spotOf(put.place, [0, 0, 10]), [-20, 0, 0], 1e-3, 'from below');
  // On a board the nearest screw hole counts
  m.commit({ type: 'real', real: 'pico' });
  put = placeOf(partOf('screw-m2x6'), spot(m.parts[3], { kind: 'other' }, [23, 4, 1]));
  nearAll(spotOf(put.place, [0, 0, 6]), [24.1, 5.7, 1], 1e-6, 'nearest hole');

  // The carriage only fits on its rail
  m.commit({ type: 'real', real: 'rail-mgn12', place: spun(HERE, [0, 0, 1], 30, [0, 0, 0]) });
  put = placeOf(partOf('slide-mgn12'), spot(m.parts[4], { kind: 'other' }, [8.66, 5, 8]));
  near(put.across, 10, 1e-9, 'along the rail');
  nearAll(put.place.x, m.parts[4].place.x, 1e-9, 'same direction');
  near(put.place.at[2], 3, 1e-9, '13 mm high together');

  // A post of your own: against the end where it grows out of the plate
  m.commit({ type: 'extrude', part: 1, frame: { origin: [0, 0, 5], x: [1, 0, 0], y: [0, 1, 0], normal: [0, 0, 1] }, shapes: [{ kind: 'circle', x: -30, y: 10, diameter: 8 }], distance: 20 });
  const post = m.describe(m.parts[0]).faces.find((f) => f.kind === 'round' && !f.hole);
  put = placeOf(partOf('bearing-608'), spot(m.parts[0], post, [-26, 10, 20]));
  assert.equal(put.name, 'On a shaft');
  nearAll(spotOf(put.place, [0, 0, 0]), [-30, 10, 5.3], 1e-3, 'down on the plate');
});

test('put on: the tool gives the steps the modeller understands', () => {
  const m = new Modeler(cad);
  m.commit(PLATE);
  const free = { point: [60, 0, 0], normal: [0, 0, 1] };
  for (const { id } of [...PARTS, ...Object.keys(SIZED_CHOICES).map((k) => ({ id: k }))]) {
    const tool = placeTool({ id, free });
    const step = tool.step();
    assert.ok(step.place && partOf(step.real), id);
    const { min } = limitsOfAll(solidsOf(partOf(step.real)).map((s) => s)); // it stands on the ground, not in it
    assert.ok(Number.isFinite(min[2]), id);
  }
  const tool = placeTool({ id: 'gear', free });
  tool.values.size0 = 3; // impossible
  assert.equal(tool.step(), null);
  tool.values.size0 = 24;
  const { parts: [id] } = m.commit(tool.step());
  assert.equal(m.part(id).real, 'gear-24x1x6x5');
  const other = sizeTool(id, m.part(id).real, m.part(id).place);
  assert.equal(other.step(), null, 'nothing changed yet');
  other.values.size0 = 30;
  m.commit(other.step());
  assert.equal(m.part(id).real, 'gear-30x1x6x5');
  const room = roomTool([id], ['servo-sg90']);
  assert.deepEqual(room.step(), { type: 'room', parts: [id], space: 0.2, screws: 'through', wires: true });
});

test('real parts: put on a plate, each of them really touches it', () => {
  // WHY: a board that floats a millimetre above its own solder points isn't joined to anything on the Machine page
  for (const part of PARTS) {
    for (const put of part.puts.filter((p) => !/shaft|rod|servo|side/i.test(p.name))) {
      const m = new Modeler(cad);
      const { parts: [plate] } = m.commit({ type: 'box', width: 200, depth: 200, height: 6 });
      m.commit({ type: 'real', real: part.id, place: putOn(put, { point: [0, 0, 6], normal: [0, 0, 1] }) });
      const { contacts } = assemble(recordOf(m.parts.map((p) => ({ id: p.id, name: p.name, ...m.describe(p) }))));
      assert.ok(contacts.some((c) => (c.a.part.id === plate) !== (c.b.part.id === plate)), `${part.id}: ${put.name}`);
    }
  }
});

test('a real part that was described before looks the same as a new one, wherever it is', async () => {
  const { describe } = await import('../src/model/describe.js');
  const m = new Modeler(cad);
  const place = spun(spun({ ...HERE, at: [12, -30, 7] }, [1, 0, 0], 90, [0, 0, 0]), [0, 0, 1], 25, [3, 4, 0]);
  for (const id of ['servo-sg90', 'gear-20x1x6x5', 'ring-30x1x6x48', 'bearing-625', 'screw-m3x10', 'motor-tt']) {
    const { parts: [part] } = m.commit({ type: 'real', real: id, place });
    const [slow, fast] = [describe(cad, m.part(part).shape), m.describe(m.part(part))];
    const close = (a, b, what, off = 0.02) => assert.ok(a.length === b.length && [...a].every((v, i) => Math.abs(v - b[i]) < off), `${id} ${what}: ${a} and ${b}`);
    close(fast.min, slow.min, 'min', 1e-3);
    close(fast.max, slow.max, 'max', 1e-3);
    assert.ok(Math.abs(fast.volume - slow.volume) < 1e-3 * slow.volume);
    assert.equal(fast.faces.length, slow.faces.length);
    for (const face of slow.faces) {
      const same = fast.faces.find((f) => f.id === face.id);
      assert.equal(same?.kind, face.kind, `${id}: every face can be tapped`);
      for (const key of ['centre', 'normal', 'base', 'axis', 'size']) if (face[key]) close(same[key], face[key], key, key === 'size' || key === 'centre' ? 0.15 : 0.02);
    }
  }
});

test('"What fits" on a loose shaft: at its nearest end, with the whole hole on it', () => {
  const place = { ...HERE, at: [10, 20, 30] };
  for (const eye of [[10, 20, 900], [10, 20, -900]]) {
    const { goal, put } = goalFor(partOf('pulley-40x7x5'), { hit: { point: eye, normal: [0, 0, 1] }, face: null, picture: { real: 'shaft-5x40', place }, eye });
    const at = putOn(partOf('pulley-40x7x5').puts[put], goal);
    const [z0, z1] = [at.at[2], at.at[2] + 9.4 * at.z[2]].sort((a, b) => a - b);
    assert.ok(Math.abs((eye[2] > 0 ? z1 - 70 : z0 - 30)) < 1e-6 && Math.hypot(at.at[0] - 10, at.at[1] - 20) < 1e-9, `${z0} to ${z1}`);
  }
});

test('a shaft goes into the hole of a bearing, also if the finger hit its ring', () => {
  const place = { at: [10, 5, 6], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  const face = { kind: 'flat', centre: [10, 5, 11], normal: [0, 0, 1], size: [16, 16] };
  const look = (id) => goalFor(partOf(id), { hit: { point: [15, 8, 11], normal: [0, 0, 1] }, face, picture: { real: 'bearing-625', place }, eye: [50, -200, 300] });
  const found = look('shaft-5x40');
  nearAll(found.goal.point, [10, 5, 11], 1e-9, 'the middle');
  assert.deepEqual([found.across, found.up, found.deep], [0, 0, 5]);
  assert.notEqual(look('shaft-8x40').deep, 5, 'too thick for this hole');
});

test('a size may be part of what you search for', () => {
  for (const [text, kind] of [['ball bearing 625', 'bearing'], ['625', 'bearing'], ['magnet 6x3', 'magnet'], ['shaft 5 mm', 'shaft'], ['screw m3 x 10', 'screw']]) assert.ok(findSized(text).includes(kind), `${text}: ${findSized(text)}`);
  assert.deepEqual(findSized('777'), []);
  assert.deepEqual(findSized('bananas 625'), []);
});
