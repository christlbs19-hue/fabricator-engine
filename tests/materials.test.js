// The library of materials: do parts really weigh, slide, bounce, and get pulled by magnets like what they are made of?
import assert from 'node:assert/strict';
import test from 'node:test';
import { cardOf, cleanMaterial, GROUPS, MATERIALS, materialOf, numbersOf } from '../src/parts/materials.js';
import { bounceOf, dampingFor, FLOORS, floorOf, gripOf } from '../src/parts/touch.js';
import { MachineSim } from '../src/machine/machineSim.js';
import { packRecord, unpackRecord } from '../src/machine/record.js';
import { nameOf } from '../src/model/stepNames.js';
import { HERE } from '../src/library/place.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { Modeler } from '../src/model/modeler.js';
import { Builder } from './machineHelp.js';

const mj = await loadMujoco();
const near = (a, b, off, what) => assert.ok(Math.abs(a - b) <= off, `${what}: ${a.toFixed(3)} instead of ${b.toFixed(3)}`);
const made = (b, id, material) => b.m.commit({ type: 'material', parts: [id].flat(), material });

/** A cube of 30 mm in this material. */
function cube(material, settings = {}) {
  const b = new Builder();
  made(b, b.plate(30, 30, 30), material);
  return new MachineSim(mj, b.record(), { stand: 'free', ...settings });
}
const speedOf = (sim) => Math.hypot(...Array.from(sim.data.qvel).slice(0, 3));

test('every material has numbers that can be true', () => {
  const all = Object.values(MATERIALS);
  assert.ok(all.length >= 150, `${all.length} materials`);
  assert.equal(new Set(all.map((m) => m.name)).size, all.length, 'every name only once');
  for (const m of all) {
    assert.ok(GROUPS[m.group] && m.fails && m.hardness && /^#[0-9a-f]{6}$/.test(m.color), m.id);
    assert.ok(m.density >= 10 && m.density < 23000, `${m.id} density`);
    assert.ok(m.stiffness >= 1e4 && m.stiffness < 1.2e12, `${m.id} stiffness`);
    assert.ok(m.limit >= 1e3 && m.limit < 3e9, `${m.id} limit`);
    assert.ok(m.grip > 0 && m.grip <= 1.5 && m.bounce >= 0 && m.bounce < 0.95, `${m.id} touch`);
  }
  // Against numbers that somebody else collected: density, stiffness, the strength at which it gives way
  const others = { aluminium: [2700, 68.9, 276], 'al-7075': [2810, 71.7, 503], 'ti-64': [4430, 114, 910], steel: [7800, 210, 235], 'steel-c45': [7800, 210, 340], stainless: [7800, 200, 210], copper: [8960, 119, 46], invar: [8150, 140, 276], pom: [1410, 2.66, 59.8], ptfe: [2070, 0.564, 20.5], peek: [1340, 3.88, 97], pp: [916, 1.47, 32.8], acrylic: [1170, 2.93, 60.5], pa6: [1150, 2.93, 70.5], pet: [1380, 3.15, 62.8], abs: [1060, 2.3, 44.1] };
  for (const [id, [density, gpa, mpa]] of Object.entries(others)) {
    const m = MATERIALS[id];
    near(m.density / density, 1, 0.06, `${id} density`);
    near(m.stiffness / 1e9 / gpa, 1, 0.16, `${id} stiffness`);
    near(m.limit / 1e6 / mpa, 1, id === 'copper' ? 0.6 : 0.3, `${id} limit`);
  }
});

test('the same cube weighs what its material weighs', () => {
  for (const id of ['pla', 'balsa', 'aluminium', 'steel', 'tungsten']) {
    const sim = cube(id);
    near(sim.weight / 9.81, 27e-6 * MATERIALS[id].density, 1e-4, id);
    sim.delete();
  }
});

test('dropped, it jumps back as much as its material does, and then lies still', () => {
  for (const [id, floor] of [['pla', 'wood'], ['rubber', 'wood'], ['rubber', 'steel'], ['steel', 'rubber'], ['steel-bearing', 'steel'], ['lead', 'wood'], ['butyl', 'concrete']]) {
    const sim = cube(id, { floor });
    sim.data.qpos[2] += 0.1;
    let [down, up] = [0, 0];
    for (let t = 0; t < 0.4; t += 0.001) { sim.advance(0.001); const v = sim.data.qvel[2]; if (!up) down = Math.min(down, v); up = Math.max(up, v); }
    const wanted = bounceOf(MATERIALS[id], floorOf(floor));
    near(up / -down, Math.max(0.14, wanted), 0.04, `${id} on ${floor}`);
    sim.advance(2.5);
    assert.ok(speedOf(sim) < 1e-3, `${id} on ${floor} still moves with ${speedOf(sim)} m/s`);
    near(sim.data.qpos[2], 0.015, 2e-4, `${id} sinks in`);
    sim.delete();
  }
});

test('the softer one decides how it bounces', () => {
  const { steel, rubber, lead } = MATERIALS;
  near(bounceOf(steel, rubber), rubber.bounce, 0.01, 'steel on rubber');
  near(bounceOf(rubber, steel), rubber.bounce, 0.01, 'rubber on steel');
  near(bounceOf(lead, steel), lead.bounce, 0.1, 'lead on steel');
  assert.ok(dampingFor(0.9) < dampingFor(0.5) && dampingFor(0) === 1);
});

test('on a slope it slides as soon as its grip is too small, on every floor', () => {
  for (const [id, floor] of [['pla', 'wood'], ['ptfe', 'wood'], ['tpu-95', 'wood'], ['steel', 'ice'], ['pla', 'rubber'], ['oak', 'steel']]) {
    const edge = (Math.atan(gripOf(MATERIALS[id], floorOf(floor))) * 180) / Math.PI;
    for (const [off, slides] of [[-2.5, false], [2.5, true]]) {
      const sim = cube(id, { floor });
      sim.setSlope(edge + off);
      sim.advance(0.8);
      const gone = Math.hypot(sim.data.qpos[0], sim.data.qpos[1]) * 1000;
      assert.equal(gone > 15, slides, `${id} on ${floor}, ${(edge + off).toFixed(1)}° of ${edge.toFixed(1)}°: ${gone.toFixed(1)} mm`);
      sim.delete();
    }
  }
});

test('a pair has its own grip: teflon slides on rubber, though rubber grips everything else', () => {
  const on = (mine, thing) => {
    const sim = cube(mine, { things: [{ id: 1, kind: 'box', size: [200, 200, 10], grams: 1000, still: true, at: [0, 0], material: thing }] });
    sim.data.qpos[2] += 0.0101;
    sim.advance(0.3);
    const pairs = Array.from({ length: sim.data.ncon }, (_, i) => { const c = sim.data.contact.get(i); const two = [c.geom1, c.geom2].sort().join(); c.delete?.(); return two; });
    assert.ok(pairs.length <= 4 && new Set(pairs).size === 1, `each corner pushes once, not twice: ${pairs}`);
    sim.setSlope(20);
    const from = sim.data.qpos[0];
    sim.advance(0.5);
    const gone = Math.abs(sim.data.qpos[0] - from) * 1000;
    sim.delete();
    return gone;
  };
  const slow = on('rubber-tyre', 'rubber-tyre');
  const fast = on('ptfe', 'rubber-tyre'); // grip 0.27, and 20° is 0.36
  const faster = on('ptfe', 'ptfe');
  assert.ok(slow < 1, `rubber on rubber: ${slow.toFixed(1)} mm`);
  assert.ok(fast > 30, `teflon on rubber: ${fast.toFixed(1)} mm`);
  assert.ok(faster > fast + 50, `teflon on teflon: ${faster.toFixed(1)} mm`);
});

test('a magnet pulls a part of steel, but not one of aluminium or stainless steel', () => {
  const pull = (material) => {
    const b = new Builder();
    made(b, b.round(20, 6, [0, 0, 0]), material);
    b.real('magnet-10x5x0x42x0', { ...HERE, at: [0, 0, 8] });
    const sim = new MachineSim(mj, b.record(), { stand: 'free' });
    sim.advance(0.0004);
    const magnet = sim.magnets.things.find((t) => t.kind === 'magnet');
    const force = Math.abs(magnet.force[2]);
    sim.delete();
    return force;
  };
  const [steel, nickel, aluminium, stainless] = ['steel', 'nickel', 'aluminium', 'stainless'].map(pull);
  assert.ok(steel > 1, `steel: ${steel.toFixed(2)} N`);
  assert.ok(nickel <= steel * 1.001, `nickel: ${nickel.toFixed(2)} N`);
  assert.equal(aluminium, 0);
  assert.equal(stainless, 0);
});

test('steel around a magnet isn’t counted, and the machine says so', () => {
  const b = new Builder();
  const shell = b.round(20, 10, [0, 0, 0], undefined, [[0, 0, 11]]);
  made(b, shell, 'steel');
  b.real('magnet-10x5x0x42x0', { ...HERE, at: [0, 0, 2] });
  const sim = new MachineSim(mj, b.record(), { stand: 'free' });
  assert.equal(sim.magnets.things.filter((t) => t.kind === 'iron').length, 0);
  assert.ok(sim.built.notes.some((n) => /with a magnet or coil inside/.test(n)), sim.built.notes.join());
  sim.delete();
});

test('the material stays with the part: copies, halves, undo, saving, the Machine page', () => {
  const b = new Builder();
  const a = b.plate(40, 20, 10);
  made(b, a, 'oak');
  assert.equal(nameOf({ type: 'material', material: 'oak' }), 'Make it of Oak');
  b.m.commit({ type: 'move', parts: [a], x: 60, y: 0, z: 0, copy: true });
  b.m.commit({ type: 'split', parts: [a], plane: { origin: [0, 0, 0], normal: [1, 0, 0] }, keep: 'both' });
  assert.ok(b.m.parts.length === 3 && b.m.parts.every((p) => p.material === 'oak'), 'copies');
  const own = cleanMaterial({ name: 'My steel', like: 'steel', ...numbersOf(MATERIALS.steel), density: 5000 });
  made(b, a, own);
  const again = new Modeler(b.m.cad);
  again.load(b.m.save());
  assert.deepEqual(again.part(a).material, own);
  assert.equal(materialOf(again.part(a)).density, 5000);
  const { parts } = unpackRecord(JSON.parse(JSON.stringify(packRecord(b.record()))));
  assert.deepEqual(parts.find((p) => p.id === a).material, own);
  b.m.undo();
  assert.equal(b.m.part(a).material, 'oak');
});

test('two materials never become one part, but a part without one takes the other’s', () => {
  const b = new Builder();
  const [one, two, three] = [0, 20, 40].map((x) => b.plate(21, 10, 10, { at: [x, 0, 0] }));
  made(b, one, 'steel');
  made(b, three, 'oak');
  b.m.commit({ type: 'join', parts: [two, one] });
  assert.equal(b.m.part(two).material, 'steel');
  assert.throws(() => b.m.commit({ type: 'join', parts: [two, three] }), /Steel.*Oak can’t become one part/);
});

test('files of others can’t bring nonsense', () => {
  for (const bad of ['constructor', '__proto__', 'nothing', 5, {}, { like: 'pla' }, { like: 'constructor', density: 1, stiffness: 1, limit: 1, grip: 1, bounce: 0 }]) assert.equal(cleanMaterial(bad), null, JSON.stringify(bad));
  assert.equal(cardOf('constructor'), MATERIALS.pla);
  const huge = cleanMaterial({ like: 'pla', name: 'x'.repeat(500), density: 1e99, stiffness: -4, limit: 1, grip: 99, bounce: 7 });
  assert.ok(huge.name.length === 40 && huge.density <= 30000 && huge.stiffness > 0 && huge.bounce < 1);
  assert.equal(materialOf({ id: 3 }, { 3: 'aluminium' }), MATERIALS.aluminium, 'chosen on the Machine page before');
  assert.equal(materialOf({ id: 3, material: 'oak' }, { 3: 'aluminium' }), MATERIALS.oak);
  assert.ok(Object.keys(FLOORS).every((f) => floorOf(f).grip > 0));
});
