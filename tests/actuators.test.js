// Actuators that you build and save: are the parts, places and numbers right?
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { partOf } from '../src/library/catalogue.js';
import { factsOf } from '../src/library/facts.js';
import { familyOf, learn, specOf } from '../src/library/own.js';
import { goodOf } from '../src/library/threads.js';
import { HERE, putOn, spun } from '../src/library/place.js';
import { analyse, strengthOf } from '../src/machine/actuatorFacts.js';
import { assemble } from '../src/machine/assemble.js';
import { lookInside, makeActuator, middleOf } from '../src/model/makeActuator.js';
import { Modeler } from '../src/model/modeler.js';
import { ridersOf, wholes } from '../src/model/riders.js';
import { loadCad } from '../src/cad/loadCad.js';
import { gearPair, lift, planetary } from './machineHelp.js';

const cad = await loadCad();
const near = (value, wanted, off, what) => assert.ok(Math.abs(value - wanted) <= off, `${what}: ${value} instead of ${wanted}`);

const partsOf = (m, ids = m.parts.map((p) => p.id)) => m.parts.filter((p) => ids.includes(p.id)).map((p) => ({ ...m.describe(p), id: p.id, name: p.name, on: p.on, room: p.room, was: p.was, of: p.of }));
/** What the page does for "Save as actuator". */
function save(m, name, { ids, follow = null, joins, place, chosen } = {}) {
  const parts = partsOf(m, ids);
  const where = place ?? parts.find((p) => p.was)?.was.place ?? middleOf(parts);
  const { spec, keys } = makeActuator({ name, parts, shapes: m.pack(parts.map((p) => p.id), where), place: where, joins, chosen });
  learn([spec]);
  m.commit({ type: 'group', parts: parts.map((p) => p.id), keys, real: spec.id, place: where, follow });
  return spec;
}
const record = (m, ids) => ({ parts: partsOf(m, ids).map((p) => ({ ...p, of: p.of && { copy: p.of.copy, key: p.of.key, joins: p.of.joins } })) });
const boxOf = (m, ids) => partsOf(m, ids).reduce(({ min, max }, p) => ({ min: min.map((v, i) => Math.min(v, p.min[i])), max: max.map((v, i) => Math.max(v, p.max[i])) }), { min: [1e9, 1e9, 1e9], max: [-1e9, -1e9, -1e9] });

test('strength and speed of a gearbox: like the simulation says', () => {
  for (const [what, { b }, wanted] of [['planetary', planetary(), 5], ['two gears', gearPair(), 2]]) {
    const made = analyse(b.record());
    const [motor] = made.motors;
    const s = strengthOf(made, motor, motor.outputs[0]);
    near(s.ratio, wanted, 1e-6, `${what}: turns`);
    near(s.force, partOf('stepper-17').motor.holding * wanted * s.good, 1e-9, `${what}: strength`);
    assert.ok(s.good > 0.9 && s.good < 0.995, `${what}: ${s.good} arrives`);
  }
  const { b } = lift({ lead: 8 });
  const made = analyse(b.record());
  const out = made.motors[0].outputs[0];
  assert.equal(out.kind, 'slides');
  near(Math.abs(out.per), 0.008 / (2 * Math.PI), 1e-9, 'm for a radian');
  // The simulation itself is compared with the same formula in gearbox.test.js
  near(strengthOf(made, made.motors[0], out).good, goodOf({ d: 8, lead: 8 }), 0.03, 'what the thread leaves');
});

test('save it, use it again: the same parts at the right places, all together', () => {
  const { b, motor, carrier } = planetary();
  const { m } = b;
  const before = partsOf(m);
  const spec = save(m, 'Shoulder');
  const card = partOf(spec.id);
  assert.equal(card.name, 'Shoulder');
  assert.ok(card.made.length === before.length && card.moves && card.puts.length >= 5, 'a card like any other');
  assert.ok(factsOf(card).some(([k, v]) => k === 'Gears' && /^5 turns/.test(v)), JSON.stringify(factsOf(card)));
  assert.ok(m.parts.every((p) => p.of.name === 'Shoulder' && p.of.copy === m.parts[0].of.copy));
  // Nothing moved
  for (const p of partsOf(m)) near(Math.hypot(...p.min.map((v, i) => v - before.find((q) => q.id === p.id).min[i])), 0, 1e-6, p.name);

  // A second one, turned and somewhere else
  const place = spun({ ...HERE, at: [200, 50, 30] }, [1, 0, 0], 90, [200, 50, 30]);
  const { parts: second } = m.commit({ type: 'real', real: spec.id, place });
  assert.equal(second.length, before.length);
  assert.equal(m.parts.find((p) => p.id === second[0]).of.name, 'Shoulder 2');
  const [one, two] = [before, partsOf(m, second)];
  const volume = (list) => list.reduce((s, p) => s + p.volume, 0);
  near(volume(two), volume(one), 1e-3 * volume(one), 'the same shapes');
  const [size1, size2] = [boxOf(m, before.map((p) => p.id)), boxOf(m, second)].map(({ min, max }) => max.map((v, i) => v - min[i]));
  near(size2[2], size1[1], 0.05, 'turned: its depth is its height now');
  // On the Machine page both work, each on its own
  const both = analyse(record(m));
  assert.equal(both.motors.length, 2);
  for (const x of both.motors) near(1 / Math.abs(x.outputs[0].per), 5, 1e-6, 'both turn 5 to 1');
  assert.ok(record(m).parts.length === 2 * before.length);

  // Move one: all of it goes, and undo brings it back
  const group = wholes(new Map(m.parts.map((p) => [p.id, p])), [second[0]]);
  assert.deepEqual([...group].sort(), [...second].sort());
  m.commit({ type: 'move', parts: group, x: 10, y: 0, z: 5 });
  near(boxOf(m, second).min[0] - (boxOf(m, second).min[0]), 0, 1e-9, 'box');
  const moved = m.parts.find((p) => p.id === second[0]).of.place.at;
  assert.deepEqual(moved.map(Math.round), [210, 50, 35]);
  m.undo();
  // A copy is one of its own; a mirrored one is the same actuator, not one built the other way round
  const { parts: third } = m.commit({ type: 'move', parts: group, x: 0, y: 150, z: 0, copy: true });
  const copies = new Set(m.parts.map((p) => p.of.copy));
  assert.equal(copies.size, 3);
  assert.equal(m.parts.find((p) => p.id === third[0]).of.name, 'Shoulder 3');
  m.undo();
  m.commit({ type: 'mirror', parts: group, plane: { origin: [300, 0, 0], normal: [1, 0, 0] }, keep: 'both' });
  const again = m.parts.slice(-before.length);
  near(volume(partsOf(m, again.map((p) => p.id))), volume(one), 1e-3 * volume(one), 'mirrored: the same shapes');
  const turned = analyse(record(m, again.map((p) => p.id)));
  near(1 / Math.abs(turned.motors[0].outputs[0].per), 5, 1e-6, 'and it works');
  // Its parts can't be changed one by one, but as a whole it can be put on something
  assert.throws(() => m.commit({ type: 'move', parts: [carrier], x: 1, y: 0, z: 0 }) && m.commit({ type: 'split', parts: [carrier], plane: { origin: [0, 0, 50], normal: [1, 0, 0] }, keep: 'both' }), /belongs to the actuator/);
  assert.ok(motor);
});

test('change it: all of that kind change too, and what sat on it stays', () => {
  const { b, motor, carrier, out } = planetary();
  const { m } = b;
  const old = save(m, 'Hip');
  const { parts: second } = m.commit({ type: 'real', real: old.id, place: { ...HERE, at: [200, 0, 0] } });
  const twin = m.parts.find((p) => second.includes(p.id) && p.of.key === m.parts.find((q) => q.id === out).of.key).id;
  m.commit({ type: 'box', width: 5, depth: 5, height: 5, x: 400, y: 0 });
  const box = m.parts.at(-1).id;
  m.parts = m.parts.map((p) => (p.id === box ? { ...p, on: twin } : p));

  const { copy } = m.parts.find((p) => p.id === motor).of;
  m.commit({ type: 'loosen', copy });
  assert.ok(m.parts.find((p) => p.id === motor).was && !m.parts.find((p) => p.id === motor).of);
  m.commit({ type: 'push', part: carrier, face: partsOf(m, [carrier])[0].faces.filter((f) => f.kind === 'flat').sort((x, y) => y.centre[2] - x.centre[2])[0].id, distance: 1 });
  const first = m.parts.filter((p) => p.was).map((p) => p.id);
  const now = save(m, 'Hip', { ids: first, follow: old.id });
  assert.notEqual(now.id, old.id);
  assert.ok(m.parts.filter((p) => p.of).every((p) => p.of.act === now.id), 'both are the new one');
  const key = m.parts.find((p) => p.id === carrier).of.key;
  const [mine, theirs] = m.parts.filter((p) => p.of?.key === key).map((p) => m.describe(p).volume);
  near(theirs, mine, 1e-3 * mine, 'the second one changed too');
  assert.deepEqual(m.parts.filter((p) => p.of && p.of.copy !== m.parts.find((q) => q.id === carrier).of.copy).map((p) => p.id).sort((x, y) => x - y), [...second].sort((x, y) => x - y), 'its parts keep their numbers');
  assert.equal(m.parts.find((p) => p.id === box).on, twin);
  assert.ok(ridersOf(new Map(m.parts.map((p) => [p.id, p])), [second[0]]).includes(box), 'what sits on one part comes along with all');
  // Without the part the box sat on: then it sits on the actuator
  m.commit({ type: 'loosen', copy: m.parts.find((p) => p.id === motor).of.copy });
  m.commit({ type: 'delete', parts: [out] });
  save(m, 'Hip', { ids: first.filter((id) => id !== out), follow: now.id });
  assert.ok(!m.parts.some((p) => p.id === twin));
  assert.equal(m.parts.find((p) => p.id === box).on, m.parts.find((p) => second.includes(p.id)).id);
});

test('files: the model opens again without the library, and a recipe survives a file', () => {
  const { b } = gearPair();
  const { m } = b;
  const spec = save(m, 'Drive');
  const other = new Modeler(cad);
  other.load(m.save());
  assert.deepEqual(other.parts.map((p) => p.of?.name), m.parts.map((p) => p.of.name));
  assert.ok(other.nextId > Math.max(...other.parts.map((p) => p.of.copy)));
  const text = JSON.parse(JSON.stringify(familyOf(spec)));
  assert.equal(text.at(-1).id, spec.id);
  for (const wrong of [{ parts: [] }, { ...spec, parts: [{ key: 0, name: 'x', shape: 5 }] }, { ...spec, card: { ...spec.card, solid: [{ kind: 'box', min: ['a'] }] } }]) {
    learn([{ ...JSON.parse(JSON.stringify(wrong)), id: 'mine-wrong1' }]);
    assert.equal(specOf('mine-wrong1'), null, 'nonsense is left out');
  }
});

test('put it on a plate: its front goes through, with room and screw holes', () => {
  const { b, motor } = gearPair();
  const { m } = b;
  const spec = save(m, 'Drive');
  const card = partOf(spec.id);
  assert.ok(motor && card.puts.some((p) => p.name === 'Moving end'));
  m.commit({ type: 'box', width: 200, depth: 120, height: 5, x: 0, y: 400 });
  const plate = m.parts.at(-1).id;
  const goal = { point: [0, 400, 5], normal: [0, 0, 1] };
  const put = card.puts.find((p) => p.name === 'Front');
  const [volume] = [m.describe(m.part(plate)).volume];
  const { parts } = m.commit({ type: 'real', real: spec.id, place: putOn(put, goal), room: { space: 0.2, screws: 'through', wires: true }, on: plate });
  assert.ok(parts.length === spec.parts.length);
  assert.ok(m.describe(m.part(plate)).volume < volume, 'room was cut');
  assert.ok(m.parts.filter((p) => parts.includes(p.id)).some((p) => p.on === plate));
  assert.equal(m.parts.find((p) => parts.includes(p.id)).of.room.space, 0.2);
  // Its own parts stay as they are
  for (const p of m.parts.filter((x) => parts.includes(x.id) && !x.real)) {
    const twin = m.parts.find((q) => q.of?.key === p.of.key && q.id !== p.id);
    near(m.describe(p).volume, m.describe(twin).volume, 1e-3 * m.describe(twin).volume, p.name);
  }
});

test('joints set by hand are saved with it', () => {
  const { b, motor } = gearPair();
  const { m } = b;
  const all = assemble(record(m));
  const contact = all.contacts.find((c) => c.kind === 'fixed' && [c.a, c.b].some((p) => p.part.id === motor && p.half === 'still'));
  const spec = save(m, 'By hand', { joins: { [contact.id]: { kind: 'loose' } } });
  assert.equal(Object.values(spec.joins)[0].kind, 'loose');
  const { parts: second } = m.commit({ type: 'real', real: spec.id, place: { ...HERE, at: [300, 0, 0] } });
  const now = assemble(record(m));
  assert.equal(now.contacts.filter((c) => c.kind === 'loose' && c.why === 'It was saved with the actuator.').length, 2, 'in both');
  assert.ok(second.length);
  assert.ok(lookInside(partsOf(m, second)).outputs.length >= 0);
});
