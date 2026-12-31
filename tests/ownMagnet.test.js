// Own shapes as magnets and iron: are they as strong as the real thing, and do they move like it?
import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanMagnet, ownMagnetics, rodsOf } from '../src/library/ownMagnet.js';
import { packRecord, unpackRecord } from '../src/machine/record.js';
import { MachineSim } from '../src/machine/machineSim.js';
import { MU0 } from '../src/machine/magnetField.js';
import { Magnetic, Magnets } from '../src/machine/magnets.js';
import { swapped } from '../src/machine/measure.js';
import { massOfPiece } from '../src/machine/machineModel.js';
import { HERE } from '../src/library/place.js';
import { learn } from '../src/library/own.js';
import { listOf, makeActuator } from '../src/model/makeActuator.js';
import { Modeler } from '../src/model/modeler.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { abc, Builder } from './machineHelp.js';

const mj = await loadMujoco();
const UP = [0, 0, 1];
const near = (a, b, share, what = 'value') => assert.ok(Math.abs(a - b) <= share * Math.abs(b), `${what}: ${a} instead of ${b}`);
const make = (b, parts, kind = 'magnet', way = UP) => b.m.commit({ type: 'magnet', parts: [parts].flat(), magnet: { kind, grade: 42, way } });
const partIn = (b, id) => b.record().parts.find((p) => p.id === id);
const wayOf = (b, id) => b.m.part(id).magnet?.way.map((v) => Math.round(v * 1e6) / 1e6 + 0);

/** Upward force on the first list of things, in N. */
function pull(mine, others) {
  const things = [mine, others].map((list) => list.map(({ spec, at, axis }) => Object.assign(new Magnetic(spec), { at: at.map((v) => v / 1000), axis })));
  new Magnets(things.flat(), { together: (a, b) => things.some((l) => l.includes(a) && l.includes(b)) }).update(1e-4);
  return things[0].reduce((s, t) => s.map((v, i) => v + t.force[i]), [0, 0, 0]);
}

/** Two equal blocks above each other, magnetised upwards: the charge on their ends pulls, summed up in small steps. mm, T. */
function blocks(w, l, h, gap, tesla) {
  const sheet = (z) => { // the pull of two charged rectangles at a distance z
    const n = 400;
    let sum = 0;
    for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) {
      const [u, v] = [((i + 0.5) * w) / n, ((k + 0.5) * l) / n];
      sum += (4 * (w - u) * (l - v) * z * w * l) / n / n / (u * u + v * v + z * z) ** 1.5;
    }
    return sum;
  };
  return ((tesla ** 2 / (4 * Math.PI * MU0)) * (sheet(gap) + sheet(gap + 2 * h) - 2 * sheet(gap + h)) * 1e-6);
}

test('a round shape is exactly the magnet from the library', () => {
  const b = new Builder();
  const [own, ring] = [b.round(6, 3), b.round(12, 2, [30, 0, 0], undefined, [[0, 0, 4]])];
  make(b, [own, ring]);
  const [rod, ...more] = rodsOf(partIn(b, own));
  assert.equal(more.length, 0);
  assert.deepEqual([rod.d, rod.length, rod.hole].map((v) => Math.round(v * 1e4) / 1e4), [6, 3, 0]);
  assert.deepEqual(rod.at.map((v) => Math.round(v * 1e4) / 1e4), [0, 0, 1.5]);
  assert.equal(Math.round(rodsOf(partIn(b, ring))[0].hole * 1e4) / 1e4, 4);
  const real = b.real('magnet-6x3x0x42x0');
  const record = b.record();
  const masses = [own, real].map((id) => new MachineSim(mj, record, { stand: 'free' }).assembled.pieces.find((p) => p.part.id === id)).map((p) => massOfPiece(p).mass);
  near(masses[0], masses[1], 0.01, 'weight');
});

test('blocks pull each other as strongly as they should', () => {
  for (const [w, l, h] of [[10, 10, 10], [20, 10, 3], [30, 5, 2], [15, 10, 3], [8, 8, 2]]) for (const gap of [1, 3, 10]) {
    const b = new Builder();
    const ids = [b.plate(w, l, h), b.plate(w, l, h, { at: [0, 0, h + gap] })];
    make(b, ids);
    const [low, high] = ids.map((id) => ownMagnetics(partIn(b, id)));
    const volume = low.reduce((s, { spec }) => s + (Math.PI / 4) * spec.d ** 2 * spec.length, 0);
    near(volume, w * l * h, 1e-3, 'as much material');
    const [x, y, z] = pull(low, high);
    near(z, blocks(w, l, h, gap, 1.3), 0.08, `${w} × ${l} × ${h}, ${gap} mm apart`);
    assert.ok(Math.hypot(x, y) < 0.01 * Math.abs(z), 'straight up');
  }
});

test('other shapes: the material is where it belongs', () => {
  const b = new Builder();
  const corner = b.plate(0, 0, 4, { outline: [[0, 0], [20, 0], [20, 6], [6, 6], [6, 20], [0, 20]] });
  make(b, corner);
  const part = partIn(b, corner);
  const rods = rodsOf(part);
  const middle = [0, 1, 2].map((i) => rods.reduce((s, r) => s + r.at[i] * r.d ** 2 * r.length, 0) / rods.reduce((s, r) => s + r.d ** 2 * r.length, 0));
  // Its real middle: 20 × 6 at (10, 3) and 6 × 14 at (3, 13)
  const real = (120 * 10 + 84 * 3) / 204;
  near(middle[0], real, 0.03); near(middle[1], real, 0.03); near(middle[2], 2, 1e-3);
  make(b, corner, 'iron');
  assert.equal(rodsOf(partIn(b, corner)).length, 1);
  const bar = b.plate(30, 4, 3, { at: [0, 60, 0] });
  make(b, bar, 'iron');
  const [rod] = rodsOf(partIn(b, bar));
  assert.ok(Math.abs(rod.axis[0]) > 0.999 && Math.abs(rod.length - 30) < 1e-6, 'iron is one rod along the bar');
});

test('its north side goes along when you turn, mirror, copy, cut and save it', () => {
  const b = new Builder();
  const id = b.plate(10, 6, 2);
  make(b, id);
  b.m.commit({ type: 'rotate', parts: [id], axis: 'x', angle: 90 });
  assert.deepEqual(wayOf(b, id), [0, -1, 0]);
  const { parts: [copy] } = b.m.commit({ type: 'move', parts: [id], x: 20, y: 0, z: 0, copy: true });
  assert.deepEqual(wayOf(b, copy), [0, -1, 0]);
  const { parts: halves } = b.m.commit({ type: 'split', parts: [copy], keep: 'both', plane: { origin: [20, 0, 0], normal: [1, 0, 0] } });
  assert.deepEqual(halves.map((h) => wayOf(b, h)), [[0, -1, 0], [0, -1, 0]]);
  const { parts: [image] } = b.m.commit({ type: 'mirror', parts: [id], keep: 'mirrored', plane: { origin: [0, 5, 0], normal: [0, 1, 0] } });
  assert.deepEqual(wayOf(b, image), [0, 1, 0]);
  const again = new Modeler(b.m.cad);
  again.load(b.m.save());
  assert.deepEqual(again.parts.map((p) => p.magnet), b.m.parts.map((p) => p.magnet));
  const record = unpackRecord(JSON.parse(JSON.stringify(packRecord(b.record()))));
  assert.deepEqual(record.parts.map((p) => p.magnet), b.m.parts.map((p) => p.magnet));
  b.m.undo();
  assert.deepEqual(wayOf(b, id), [0, -1, 0]);
  b.m.commit({ type: 'magnet', parts: [id], magnet: null });
  assert.equal(b.m.part(id).magnet, undefined);
  assert.equal(b.m.describe(b.m.part(id)).colors, undefined);
});

test('it never becomes one part with plastic, and isn’t printed with the rest', async () => {
  const b = new Builder();
  const [a, c] = [b.plate(10, 10, 4), b.plate(10, 10, 4, { at: [0, 0, 4] })];
  const all = (await b.m.exportSTL().arrayBuffer()).byteLength;
  make(b, c);
  assert.throws(() => b.m.commit({ type: 'join', parts: [a, c] }), /can’t become one part/);
  assert.ok((await b.m.exportSTL().arrayBuffer()).byteLength < all);
  assert.ok((await b.m.exportSTL([c]).arrayBuffer()).byteLength > 100, 'chosen: then it is saved');
  make(b, a);
  b.m.commit({ type: 'join', parts: [a, c] });
  assert.deepEqual(b.m.part(a).magnet.way, UP);
});

test('in a saved actuator it stays a magnet, also when that is turned', () => {
  const b = new Builder();
  const [plate, id] = [b.plate(20, 20, 3), b.plate(8, 5, 2, { at: [0, 0, 3] })];
  make(b, id, 'magnet', [1, 0, 0]);
  const parts = listOf(b.m, [plate, id]);
  const { spec, keys } = makeActuator({ name: 'Foot', parts, shapes: b.m.pack([plate, id], HERE), place: HERE });
  learn([spec]);
  b.m.commit({ type: 'group', parts: [plate, id], keys, real: spec.id, place: HERE });
  const { parts: made } = b.m.commit({ type: 'real', real: spec.id, place: { at: [50, 0, 0], x: [0, 1, 0], y: [-1, 0, 0], z: UP } });
  assert.deepEqual(wayOf(b, made[1]), [0, 1, 0]);
});

test('files of others: only what makes sense', () => {
  assert.equal(cleanMagnet({ kind: 'gold', way: UP }), null);
  assert.equal(cleanMagnet({ kind: 'magnet', way: [0, 0, 0] }), null);
  assert.equal(cleanMagnet({ kind: 'magnet', way: ['a', 0, 1] }), null);
  assert.deepEqual(cleanMagnet({ kind: 'magnet', way: [0, 0, 2], grade: 99, more: 1 }), { kind: 'magnet', grade: 42, way: UP });
});

test('an own round magnet between two coils moves like the one from the library', () => {
  const far = (own) => {
    const made = abc();
    const { b } = made;
    if (own) {
      const old = b.m.parts.find((p) => p.real?.startsWith('magnet'));
      const { at } = old.place;
      b.m.commit({ type: 'delete', parts: [old.id] });
      const card = b.round(4, 4, at);
      make(b, card);
    }
    const sim = new MachineSim(mj, b.record(), { stand: 'table' });
    const [s] = sim.magnets.sliders;
    assert.equal(s.thing.kind, 'magnet');
    Object.assign(sim.settings.rhythm, { how: 'both', volts: 1.5, speed: 40 });
    let [low, high] = [Infinity, -Infinity];
    for (let t = 0; t < 0.1; t += 0.0005) { sim.advance(0.0005); const z = s.thing.at[2] * 1000; [low, high] = [Math.min(low, z), Math.max(high, z)]; }
    return { low, high, swap: swapped(sim) };
  };
  const [real, own] = [far(false), far(true)];
  assert.ok(Math.abs(real.low - own.low) < 0.1 && Math.abs(real.high - own.high) < 0.1, JSON.stringify([real, own].map(({ low, high }) => [low, high])));
  assert.equal(own.swap.parts.find((p) => p.magnet).magnet.kind, 'iron');
});

test('a block in a slot slides by itself, and a coil at its end pushes and pulls it', () => {
  const b = new Builder();
  const base = b.plate(40, 14, 6);
  b.m.commit({ type: 'extrude', part: base, frame: { origin: [0, 0, 6], x: [1, 0, 0], y: [0, 1, 0], normal: UP }, shapes: [{ kind: 'rectangle', x: 0, y: 0, width: 16, height: 6.3, angle: 0 }], distance: -4 });
  const id = b.plate(8, 6, 3, { at: [0, 0, 2] });
  make(b, id, 'magnet', [1, 0, 0]);
  assert.equal(rodsOf(partIn(b, id)).length, 2);
  b.real('coil-2x4x200x0.1x0', { at: [9.5, 0, 8], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] });
  const sim = new MachineSim(mj, b.record(), { stand: 'table' });
  const joint = sim.assembled.joints.find((j) => j.glides);
  assert.ok(joint, 'it slides');
  assert.ok(Math.abs(joint.axis[0]) > 0.999);
  near(joint.range[1] - joint.range[0], 8, 0.02, 'as far as the slot goes');
  const [s] = sim.magnets.sliders;
  assert.equal(s.thing.kind, 'magnet');
  const ends = [1, -1].map((level) => {
    sim.reset();
    Object.assign(sim.magnets.rhythm.settings, { how: 'hand', volts: 6, hand: { [sim.magnets.coils[0].id]: level } });
    sim.advance(0.15);
    return s.thing.at[0] * 1000;
  });
  assert.ok(Math.abs(ends[0] - ends[1]) > 6, `from ${ends[0]} to ${ends[1]} mm`);
});
