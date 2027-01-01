// "Attach": something goes along with the core of an actuator of your own.
import { before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { MachineSim } from '../src/machine/machineSim.js';
import { assemble } from '../src/machine/assemble.js';
import { Modeler } from '../src/model/modeler.js';
import { listOf, lookInside, makeActuator } from '../src/model/makeActuator.js';
import { cleanActuator } from '../src/library/ownActuator.js';
import { HERE } from '../src/library/place.js';
import { learn } from '../src/library/own.js';
import { abc, Builder } from './machineHelp.js';

const groupOf = (found, id) => found.groups.find((g) => g.some((p) => p.part.id === id)).map((p) => p.part.id);
const attach = (b, step) => b.m.commit({ type: 'attach', ...step });
const rodIn = (m) => m.parts.find((p) => p.name.startsWith('Rod '));

/** A–B–C with its core hidden in the tube, and a block beside it. */
function beside(made = abc({ gap: 3 })) {
  const block = made.b.plate(10, 10, 6, { at: [20, 0, 11] });
  return { ...made, block };
}

describe('attach', () => {
  let mj;
  before(async () => { mj = await loadMujoco(); });

  test('a rod through the side of the tube gets a slot as long as the core travels', () => {
    const { b, C, tube, block } = beside();
    const was = b.m.cad.measureVolume(b.m.part(tube).shape);
    attach(b, { parts: [block], to: C, rod: 1.5 });
    const rod = rodIn(b.m);
    assert.ok(rod, 'a rod was made');
    assert.ok(b.m.cad.measureVolume(b.m.part(tube).shape) < was - 5, 'the tube has a slot');
    for (const id of [C, block]) assert.ok(b.m.measure({ part: rod.id }, { part: id }).distance < 0.01, 'it touches both');
    const found = assemble(b.record(), { stand: 'table' });
    assert.deepEqual(groupOf(found, C).sort(), [C, block, rod.id].sort());
    const joint = found.joints.find((j) => j.glides);
    assert.ok(joint.range[1] - joint.range[0] > 5, `still slides ${joint.range}`);
  });

  test('the coil really moves what is attached', () => {
    const { b, C, block } = beside();
    attach(b, { parts: [block], to: C, rod: 1.5 });
    const sim = new MachineSim(mj, b.record(), { stand: 'table' });
    const arm = sim.assembled.pieces.find((p) => p.part.id === block);
    const core = sim.magnets.sliders[0].thing;
    assert.equal(core.piece.part.id, C);
    const armHigh = () => sim.pointOf(sim.bodies.get(arm), [0, 0, 0])[2] * 1000;
    Object.assign(sim.settings.rhythm, { volts: 3, speed: 10 });
    const seen = [];
    for (let t = 0; t < 0.3; t += 0.001) { sim.advance(0.001); seen.push([core.at[2] * 1000, armHigh()]); }
    const way = (k) => Math.max(...seen.map((x) => x[k])) - Math.min(...seen.map((x) => x[k]));
    assert.ok(way(0) > 1.5, `the core moves only ${way(0)} mm`);
    assert.ok(Math.abs(way(0) - way(1)) < 0.05, `core ${way(0)}, arm ${way(1)}`);
  });

  test('a rod straight ahead goes through a hole in the lid', () => {
    const b = new Builder();
    b.plate(30, 30, 3);
    const tube = b.round(10, 20, [0, 0, 3], undefined, [[0, 0, 4.4]]);
    const lid = b.round(10, 2, [0, 0, 23]);
    const core = b.real('iron-4x8x0', { at: [0, 0, 6], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] });
    const top = b.round(16, 2, [0, 0, 34]);
    attach(b, { parts: [top], to: core, rod: 2 });
    const found = assemble(b.record(), { stand: 'table' });
    assert.deepEqual(groupOf(found, core).sort(), [core, top, rodIn(b.m).id].sort());
    assert.ok(groupOf(found, lid).includes(tube), 'the lid stays on the tube');
    assert.ok(found.joints.some((j) => j.glides));
  });

  test('without a rod they go together too, and it says that nothing connects them', () => {
    const { b, C, block } = beside();
    attach(b, { parts: [block], to: C });
    const found = assemble(b.record(), { stand: 'table' });
    assert.ok(groupOf(found, C).includes(block));
    assert.match(found.contacts.find((c) => c.tied).why, /nothing connects/);
    attach(b, { parts: [block], to: null });
    assert.ok(!groupOf(assemble(b.record(), { stand: 'table' }), C).includes(block));
  });

  test('moves along, survives saving, copies to copies, and lives in a saved actuator', () => {
    const { b, C, block } = beside();
    attach(b, { parts: [block], to: C, rod: 1.5 });
    const { m } = b;
    const rod = rodIn(m);
    const again = new Modeler(m.cad);
    again.load(m.save());
    assert.deepEqual(again.part(block).holds, [rod.id]);
    const ids = m.parts.map((p) => p.id);
    const parts = listOf(m, ids);
    const { spec } = makeActuator({ name: 'Arm', parts, shapes: m.pack(ids, HERE), place: HERE, found: lookInside(parts) });
    const clean = cleanActuator(JSON.parse(JSON.stringify(spec)));
    learn([{ ...clean, id: 'mine-test1234' }]);
    const key = (id) => clean.parts[ids.indexOf(id)].key;
    assert.deepEqual(clean.parts[ids.indexOf(block)].holds, [key(rod.id)]);
    m.commit({ type: 'move', parts: [C, rod.id, block], x: 0, y: 100, z: 0, copy: true });
    const copies = m.parts.filter((p) => !ids.includes(p.id));
    assert.ok(copies.some((p) => p.holds));
    assert.ok(copies.filter((p) => p.holds).every((p) => p.holds.every((id) => copies.some((q) => q.id === id))));
  });

  test('a saved actuator opens when the rod needs a slot in it', () => {
    const { b, C, tube } = beside();
    const { m } = b;
    const ids = m.parts.map((p) => p.id).slice(0, 5);
    const parts = listOf(m, ids);
    const { spec, keys } = makeActuator({ name: 'Arm', parts, shapes: m.pack(ids, HERE), place: HERE, found: lookInside(parts) });
    learn([{ ...cleanActuator(spec), id: 'mine-test5678' }]);
    m.commit({ type: 'group', parts: ids, keys, real: 'mine-test5678', place: HERE });
    const block = m.parts.at(-1).id;
    assert.ok(m.part(tube).of);
    attach(b, { parts: [block], to: C });
    assert.ok(m.part(tube).of, 'without a rod nothing changes in it');
    attach(b, { parts: [block], to: C, rod: 1.5 });
    assert.ok(!m.part(tube).of && m.part(tube).was);
  });

  test('a coil in the way is said, and nothing changes', () => {
    const { b, C } = beside();
    const above = b.plate(10, 10, 6, { at: [20, 0, 4] });
    const before = b.m.parts;
    const blocked = () => attach(b, { parts: [above], to: C, rod: 5 });
    try { blocked(); } catch (error) { assert.match(error.message, /go through/); assert.equal(b.m.parts, before); }
  });
});
