// Projects: several machines on one device, and none may ever get lost or mixed up.
// The browser's storage is played by a few lines here; the real one is used in the page itself.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const texts = new Map();
globalThis.localStorage = { getItem: (k) => texts.get(k) ?? null, setItem: (k, v) => { texts.set(k, String(v)); }, removeItem: (k) => texts.delete(k) };
const things = new Map();
let full = false;
globalThis.indexedDB = {
  open() {
    const request = {};
    const answer = (result) => ({ result });
    const db = {
      close() {},
      transaction() {
        const now = new Map(things); // all or nothing, like the real one
        const t = { error: null, objectStore: () => ({
          get: (k) => answer(structuredClone(now.get(k))), count: () => answer(now.size), delete: (k) => { now.delete(k); return answer(); },
          put: (v, k) => { if (full) t.error = new Error('No room left'); now.set(k, structuredClone(v)); return answer(k); },
        }) };
        queueMicrotask(() => queueMicrotask(() => { if (t.error) return t.onerror(); things.clear(); for (const e of now) things.set(...e); t.oncomplete(); }));
        return t;
      },
    };
    queueMicrotask(() => { request.result = db; request.onsuccess(); });
    return request;
  },
};

const p = await import('../src/projects/projects.js');
const { actuatorSpec, keptSpecs } = await import('../src/library/own.js');
const { forgetPart, keepPart, read, saveModel, saveRecord } = await import('../src/model/storage.js');
const { loadSettings, saveSettings } = await import('../src/machine/store.js');
const { keep, keepChange, keptCircuits, lastCircuit, openKept, takeAway, forget: forgetCircuit } = await import('../src/circuit/store.js');
const example = (id) => p.fromFile(readFileSync(new URL(`../public/machines/${id}.json`, import.meta.url), 'utf8'));
const names = async () => (await p.projects()).map((x) => x.name);

const start = () => { texts.clear(); things.clear(); full = false; };
/** Someone's own machine from before there were projects. */
async function ownWork() {
  await saveModel('my model');
  await saveRecord({ version: 1, saved: 5, parts: [] });
  keep({ name: 'My lamp', parts: [{ id: 'R1', type: 'resistor', x: 0, y: 0, turn: 0, values: { ohms: 220 } }], wires: [] });
  saveSettings({ ...loadSettings(), circuit: 'My lamp', slope: 7 });
}

test('a machine that comes with the page never replaces your own one', async () => {
  start();
  await ownWork();
  assert.deepEqual(await names(), ['My machine']);
  await p.add('Lift', example('lift'), 'lift');
  assert.deepEqual(await names(), ['Lift', 'My machine']);
  assert.notEqual(await read('current'), 'my model');
  assert.equal(loadSettings().slope, 0, 'the slope belonged to the other machine');
  assert.equal(loadSettings().circuit, 'Lift');
  assert.equal(lastCircuit().name, 'Lift', 'the Circuit page shows it');
  assert.ok(openKept('My lamp'), 'your circuit is still there');
  await p.open('first');
  assert.equal(await read('current'), 'my model');
  assert.equal(loadSettings().slope, 7);
  assert.equal(loadSettings().circuit, 'My lamp');
  assert.deepEqual(await names(), ['My machine', 'Lift']);
});

test('changes stay with the project they were made in', async () => {
  start();
  const lift = await p.add('Lift', example('lift'), 'lift');
  const second = await p.add('Lift', example('lift'), 'lift');
  assert.equal(second.name, 'Lift 2');
  assert.deepEqual(keptCircuits().map((c) => c.name).sort(), ['Lift', 'Lift 2'], 'each has its own circuit');
  const circuit = openKept('Lift 2');
  circuit.parts.find((c) => c.type === 'pico').values.code = 'print("mine")';
  keepChange(circuit);
  saveSettings({ ...loadSettings(), grip: 0.3 });
  await saveModel('changed');
  await p.open(lift.id);
  assert.equal(loadSettings().grip, 1);
  assert.notEqual(openKept(loadSettings().circuit).parts.find((c) => c.type === 'pico').values.code, 'print("mine")');
  await p.open(second.id);
  assert.equal(loadSettings().grip, 0.3);
  assert.equal(await read('current'), 'changed');
  assert.equal(openKept(loadSettings().circuit).parts.find((c) => c.type === 'pico').values.code, 'print("mine")');
});

test('a circuit that was deleted comes back with its project', async () => {
  start();
  const arm = await p.add('Robot arm', example('arm'), 'arm');
  await p.add('New', null);
  assert.equal(await read('current'), undefined, 'a new one is empty');
  assert.equal(loadSettings().circuit, null);
  forgetCircuit('Robot arm');
  await p.open(arm.id);
  assert.equal(openKept('Robot arm').parts.filter((c) => c.type === 'servo').length, 4);
});

test('when there is no room, nothing changes', async () => {
  start();
  await ownWork();
  const before = [...texts];
  full = true;
  await assert.rejects(p.add('Lift', example('lift'), 'lift'), /No room/);
  full = false;
  assert.deepEqual([...texts], before);
  assert.equal(await read('current'), 'my model');
  assert.deepEqual(await names(), ['My machine']);
});

test('rename, delete and the way back', async () => {
  start();
  await ownWork();
  const lift = await p.add('Lift', example('lift'), 'lift');
  await p.rename('first', '  Lamp  ');
  await p.rename(lift.id, 'My lift');
  assert.deepEqual(await names(), ['My lift', 'Lamp']);
  const back = await p.forget('first');
  assert.deepEqual(await names(), ['My lift']);
  await back();
  assert.deepEqual(await names(), ['My lift', 'Lamp']);
  await p.open('first');
  assert.equal(await read('current'), 'my model');
  assert.deepEqual(await names(), ['Lamp', 'My lift']);
});

test('a project goes into a file and comes back the same', async () => {
  start();
  const arm = await p.add('Robot arm', example('arm'), 'arm');
  const text = await p.toFile(arm);
  await p.add('New', null);
  assert.equal((await p.toFile(arm)).length, text.length, 'also when it isn’t the open one');
  const again = p.fromFile(text);
  const was = example('arm');
  assert.equal(again.name, 'Robot arm');
  assert.equal(again.model, was.model);
  assert.equal(again.circuit.parts.length, was.circuit.parts.length);
  const [a, b] = [again, was].map((c) => c.record.parts.find((x) => x.vertices));
  assert.ok(a.vertices.every((v, i) => Math.abs(v - b.vertices[i]) < 0.002));
  assert.throws(() => p.fromFile('{"parts":[]}'), /not a project/);
  assert.throws(() => p.fromFile('hello'), /not a project/);
});

test('the open machine can be deleted, and comes back as it was', async () => {
  start();
  await ownWork();
  const back = await p.forget(p.openProject().id);
  assert.deepEqual(await names(), []);
  assert.equal(await read('current'), undefined);
  assert.equal(await read('machine'), undefined);
  assert.equal(loadSettings().slope, 0);
  assert.ok(p.belongs(), 'this tab goes on with the empty one');
  assert.ok(openKept('My lamp'), 'its circuit is a file of its own');
  await back();
  assert.deepEqual(await names(), ['My machine']);
  assert.equal(await read('current'), 'my model');
  assert.equal(loadSettings().slope, 7);
  assert.equal(loadSettings().circuit, 'My lamp');
});

test('brought back after you began another one: both are there', async () => {
  start();
  await ownWork();
  const back = await p.forget(p.openProject().id);
  await p.add('Lift', example('lift'), 'lift');
  await back();
  assert.deepEqual(await names(), ['Lift', 'My machine']);
  assert.equal(p.openProject().name, 'Lift');
  await p.open((await p.projects())[1].id);
  assert.equal(await read('current'), 'my model');
});

test('a circuit can be deleted, also the open one, and comes back', async () => {
  start();
  await ownWork();
  const back = takeAway('My lamp');
  assert.equal(keptCircuits().length, 0);
  assert.equal(lastCircuit(), null);
  assert.equal(back(), true);
  assert.equal(openKept('My lamp').parts.length, 1);
  assert.equal(lastCircuit().name, 'My lamp');
});

test('an actuator of your own can be deleted and comes back whole', async () => {
  start();
  const spec = actuatorSpec({ name: 'My drive', parts: [{ key: 0, name: 'a', shape: 'x' }], card: { solid: [], puts: [], mass: 1 } });
  await keepPart(spec);
  assert.deepEqual(keptSpecs().map((s) => s.name), ['My drive']);
  await forgetPart(spec.id);
  assert.equal(keptSpecs().length, 0);
  assert.equal(await read(`actuator ${spec.id}`), undefined);
  assert.equal(await keepPart(spec), true);
  assert.equal(keptSpecs().length, 1);
  assert.equal((await read(`actuator ${spec.id}`)).at(-1).parts.length, 1);
});
