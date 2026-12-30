// Do the machines to start from really do what their description says? Each one runs here with its
// own circuit and its own program, from the same file that the page loads.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { loadCad } from '../src/cad/loadCad.js';
import { readCircuit } from '../src/circuit/store.js';
import { linePoints } from '../src/machine/line.js';
import { MachineCircuit } from '../src/machine/machineCircuit.js';
import { MachineSim } from '../src/machine/machineSim.js';
import { unpackRecord } from '../src/machine/record.js';
import { Modeler } from '../src/model/modeler.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { runMachine } from './machineHelp.js';

const mj = await loadMujoco();
const read = (name) => JSON.parse(readFileSync(new URL(`../public/machines/${name}.json`, import.meta.url)));

/** each(t, now): now = { thing(id), body(name), tilt (°), sim } */
async function drive(id, seconds, each = () => {}) {
  const project = read(id);
  const { settings } = project;
  const sim = new MachineSim(mj, unpackRecord(project.record), settings);
  assert.deepEqual(sim.built.notes, [], 'the page has nothing to complain about');
  assert.ok(sim.assembled.contacts.every((c) => !c.deep), 'no parts inside each other');
  assert.equal(sim.assembled.tree.filter((t) => !t.parent).length, 1, 'one connected whole: nothing lies on it loose');
  const machine = new MachineCircuit(readCircuit(project.circuit), sim, settings.links);
  const at = (b) => [...sim.data.xipos.subarray(3 * b, 3 * b + 3)].map((v) => v * 1000);
  const bodyOf = (name) => sim.bodies.get(sim.assembled.pieces.find((p) => p.part.name === name));
  const tilt = (b) => (Math.acos(Math.min(1, sim.data.xmat[9 * b + 8])) * 180) / Math.PI;
  const now = { sim, thing: (n) => at(sim.things.get(n)), body: (name) => at(bodyOf(name)), tilt: (name) => tilt(bodyOf(name)), thingTilt: (n) => tilt(sim.things.get(n)), id: bodyOf };
  const jams = new Map();
  let looks = 0;
  const run = await runMachine(machine, seconds, (t) => {
    each(t, now);
    if (looks++ % 5) return;
    for (const { a, b, force } of sim.bumps()) if (force > 0.5) { const k = `${a.part.name} × ${b.part.name}`; jams.set(k, Math.max(force, jams.get(k) ?? 0)); }
  });
  assert.deepEqual([...jams], [], 'no part of the machine jams another');
  assert.equal(run.error ?? null, null, run.error?.text);
  assert.equal(run.state, 'running', 'the program still runs');
  assert.ok(!sim.lost);
  assert.ok(machine.circuit.parts.every((p) => !p.broken), 'nothing in the circuit broke');
  return { ...now, run };
}

test('the files belong to the newest programs, and the Model page can open them', async () => {
  const cad = await loadCad();
  for (const { id, name } of read('list')) {
    const project = read(id);
    assert.equal(project.name, name);
    const { code } = project.circuit.parts.find((p) => p.type === 'pico').values;
    let own = '';
    try { own = readFileSync(new URL(`../tools/machines/programs/${id}.py`, import.meta.url), 'utf8'); } catch { /* it uses the first program that the page writes */ }
    assert.ok(code.endsWith(own), `${id}: run tools/machines/make.mjs again`);
    const m = new Modeler(cad);
    m.load(project.model);
    assert.deepEqual(m.parts.map((p) => [p.id, p.name]), project.record.parts.map((p) => [p.id, p.name]));
  }
});

test('lift: raises half a kilogram more than 10 cm, and the tray stays level', async () => {
  const heights = [];
  let worst = 0;
  await drive('lift', 9, (t, now) => { heights.push(now.thing(1)[2]); worst = Math.max(worst, now.tilt('Tray'), now.thingTilt(1)); });
  assert.ok(Math.max(...heights) - Math.min(...heights) > 100, `${Math.min(...heights)} to ${Math.max(...heights)} mm`);
  assert.ok(worst < 2.5, `leans ${worst.toFixed(1)}°`);
});

test('arm: takes the block, puts it down 60° further, and brings it back', async () => {
  let high = 0;
  const lying = [];
  const { thing } = await drive('arm', 14.5, (t, now) => { const [x, y, z] = now.thing(1); high = Math.max(high, z); if (z < 16) lying.push((Math.atan2(y, x) * 180) / Math.PI); });
  assert.ok(high > 50, `lifted to ${high.toFixed(0)} mm`);
  assert.ok(lying.some((a) => Math.abs(a - 60) < 5), 'it lay on the other place');
  const [x, y, z] = thing(1);
  assert.ok(Math.hypot(x - 97, y) < 8 && z < 16, `back at ${x.toFixed(0)}, ${y.toFixed(0)}, ${z.toFixed(0)}`);
});

test('car that sees walls: drives around for 20 s and touches nothing', async () => {
  let [far, touched] = [0, 0];
  let last = null;
  await drive('rover', 20, (t, { sim, body }) => {
    const p = body('Deck');
    if (last) far += Math.hypot(p[0] - last[0], p[1] - last[1]);
    last = p;
    for (const b of sim.things.values()) touched = Math.max(touched, sim.pressOn(b));
  });
  assert.ok(far > 1200, `drove ${far.toFixed(0)} mm`);
  assert.ok(touched < 0.01, `pushed something with ${touched.toFixed(1)} N`);
});

test('car that follows a line: goes round once without losing it', async () => {
  const line = read('liner').settings.things[0];
  const points = linePoints(line);
  const seen = new Set();
  let worst = 0;
  await drive('liner', 14, (t, { body }) => {
    const all = ['Line sensor TCRT1000'].map((n) => body(n))[0];
    const [x, y] = all;
    worst = Math.max(worst, Math.min(...points.map(([a, b], i) => { const [c, d] = points[(i + 1) % points.length]; const k = Math.min(1, Math.max(0, ((x - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2 || 1))); return Math.hypot(x - a - k * (c - a), y - b - k * (d - b)); })));
    seen.add(`${x > line.at[0]}${y > line.at[1]}`);
  });
  assert.equal(seen.size, 4, 'it was in all four corners');
  assert.ok(worst < 45, `${worst.toFixed(0)} mm from the line`);
});

test('walker: walks forward on four legs and doesn’t fall', async () => {
  let worst = 0;
  const feet = ['Front left', 'Back left', 'Back right', 'Front right'].map((name) => ({ name: `${name} leg`, up: false, steps: 0 }));
  const { body } = await drive('walker', 8, (t, { tilt, sim, id }) => {
    worst = Math.max(worst, tilt('Body'));
    for (const foot of feet) {
      // It is up when nothing presses on it for a moment
      const up = sim.pressOn(id(foot.name)) < 0.01;
      if (up && !foot.up) foot.steps += 1;
      foot.up = up;
    }
  });
  for (const { name, steps } of feet) assert.ok(steps >= 8, `${name} went up ${steps} times`);
  const [x, y] = body('Body');
  assert.ok(x > 350, `${x.toFixed(0)} mm forward`);
  assert.ok(Math.abs(y) < 0.25 * x, `${y.toFixed(0)} mm to the side`);
  assert.ok(worst < 12, `leans ${worst.toFixed(1)}°`);
});

test('balancing robot: stays up, also after a push', async () => {
  let [worst, far] = [0, 0];
  await drive('balancer', 10, (t, { sim, id, body, tilt }) => {
    sim.data.xfrc_applied[6 * id('Body')] = t > 3 && t < 3.1 ? 0.7 : 0;
    worst = Math.max(worst, tilt('Body'));
    far = Math.max(far, Math.hypot(...body('Body').slice(0, 2)));
  });
  assert.ok(worst < 15, `leans ${worst.toFixed(1)}°`);
  assert.ok(far < 350, `${far.toFixed(0)} mm away`);
});

test('balancing robot: without its program it falls', () => {
  const { record, settings } = read('balancer');
  const sim = new MachineSim(mj, unpackRecord(record), settings);
  sim.advance(1.5);
  const b = sim.bodies.get(sim.assembled.pieces[0]);
  assert.ok(sim.data.xmat[9 * b + 8] < 0.5);
});
