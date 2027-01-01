// Coils with a rectangular or oval hole, and sizes that are free: they warn, and only refuse what can't exist.
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadCad } from '../src/cad/loadCad.js';
import { partOf, SIZED_CHOICES, solidsOf } from '../src/library/catalogue.js';
import { fitShape } from '../src/library/fitShape.js';
import { coated, windingOf } from '../src/library/magnetics.js';
import { rounded } from '../src/library/outline.js';
import { volumeOf } from '../src/library/solids.js';
import { whyNot } from '../src/library/warnings.js';
import { coilNumbers, coilValues } from '../src/circuit/movers.js';
import { airInductance, loopInductance, Magnetic, Magnets } from '../src/machine/magnets.js';

const near = (a, b, share, what = 'value') => assert.ok(Math.abs(a - b) <= share * Math.abs(b), `${what}: ${a} instead of ${b}`);
const size = { hole: 6, length: 6, turns: 200, wire: 0.1 };
const round = () => new Magnetic({ kind: 'coil', ...windingOf(size) });
const box = (more) => new Magnetic({ kind: 'coil', ...windingOf({ ...size, deep: 6, corner: 3, ...more }) });
const put = (thing, at, axis = [0, 0, 1], long = null) => Object.assign(thing, { at: at.map((v) => v / 1000), axis }, long && { long });
const pulled = (list, amps = 0.3) => { const m = new Magnets(list); m.reset(); for (const c of m.coils) { c.amps = amps; c.strength[0] = amps; } m.magnetise(); m.pull(); return m; };

test('with corners so round that it is a circle, it does what the round coil does', () => {
  const [a, b] = [windingOf(size), windingOf({ ...size, deep: 6, corner: 3 })];
  for (const key of ['ohms', 'wound', 'grams', 'mostAmps', 'outside']) near(b[key], a[key], 1e-9, key);
  near(loopInductance(box()), airInductance({ hole: 0.006, outside: a.outside / 1000, length: 0.006, turns: 200 }), 0.025, 'inductance');
  for (const kind of ['magnet', 'iron']) for (const at of [[0, 0, 5], [0, 0, 3], [2, 0, 5]]) {
    const [x, y] = [round(), box()].map((c) => { const t = put(new Magnetic({ kind, d: 4, length: 4, hole: 0, tesla: 1.3 }), at); pulled([put(c, [0, 0, 0]), t]); return t.force; });
    near(y[2], x[2], 0.02, `${kind} at ${at}`);
    assert.ok(Math.hypot(x[0] - y[0], x[1] - y[1]) < 0.03 * Math.hypot(...x), `${kind} at ${at}, sideways: ${x} and ${y}`);
  }
  const force = (A, B) => { const t = put(B, [3, 0, 8]); pulled([put(A, [0, 0, 0]), t]); return t.force; };
  const [x, y, z] = [force(round(), round()), force(box(), round()), force(box(), box())];
  for (const f of [y, z]) near(Math.hypot(...f), Math.hypot(...x), 0.03, 'two coils');
});

test('a rectangular coil has the field of its straight wires, one by one', () => {
  const spec = windingOf({ hole: 12, deep: 5, corner: 0, length: 4, turns: 200, wire: 0.1 });
  const c = put(new Magnetic({ kind: 'coil', ...spec }), [0, 0, 0]);
  const m = new Magnets([c, put(new Magnetic({ kind: 'magnet', d: 4, length: 4, hole: 0, tesla: 1.3 }), [0, 0, 20])]);
  // Biot and Savart: every layer, every turn, every bit of its wire
  const field = (p) => {
    const sum = [0, 0, 0];
    const turns = 50;
    for (let layer = 0; layer < 8; layer++) for (let n = 0; n < turns; n++) {
      const z = ((n + 0.5) / turns - 0.5) * 4;
      const loop = rounded(...[12, 5].map((v) => v + ((2 * layer + 1) / 8) * spec.build), ((layer + 0.5) / 8) * spec.build, 3);
      loop.forEach(([x, y], i) => {
        const [u, v] = loop[(i + 1) % loop.length];
        const parts = Math.max(1, Math.round(Math.hypot(u - x, v - y) / 0.25));
        for (let k = 0; k < parts; k++) {
          const [dx, dy] = [(u - x) / parts, (v - y) / parts];
          const r = [p[0] - x - (k + 0.5) * dx, p[1] - y - (k + 0.5) * dy, p[2] - z];
          const f = 200 / turns / 8 / (4 * Math.PI * Math.hypot(...r) ** 3);
          sum[0] += f * dy * r[2]; sum[1] -= f * dx * r[2]; sum[2] += f * (dx * r[1] - dy * r[0]);
        }
      });
    }
    return sum.map((v) => v * 1000); // mm → m
  };
  m.reset(); m.pull(); c.strength[0] = 1;
  for (const p of [[0, 0, 0], [4, 1, 0.5], [0, 0, 5], [6, 2, 4], [9, 0, 1], [3, 6, -3]]) {
    const [want, got] = [field(p), [...m.fieldOf(c, ...p.map((v) => v / 1000))]];
    const off = Math.hypot(...want.map((v, i) => v - got[i]));
    assert.ok(off < 0.02 * Math.hypot(...want), `at ${p}: ${got} instead of ${want}`);
  }
});

test('it pushes with its long side where its long side is, and what it pushes pushes back', () => {
  const flat = () => box({ hole: 14, deep: 4, corner: 1 });
  const force = (long, at) => { const [c, t] = [put(flat(), [0, 0, 0], [0, 0, 1], long), put(new Magnetic({ kind: 'magnet', d: 4, length: 4, hole: 0, tesla: 1.3 }), at)]; pulled([c, t]); return [t.force, c.force]; };
  const [[a, back], [b]] = [force([1, 0, 0], [5, 0, 6]), force([0, 1, 0], [0, 5, 6])];
  near(b[1], a[0], 0.02, 'turned a quarter, along'); near(b[2], a[2], 0.02, 'turned a quarter, up');
  const [other] = force([0, 1, 0], [5, 0, 6]);
  assert.ok(Math.abs(other[2] - a[2]) > 0.2 * Math.abs(a[2]), 'its width matters');
  a.forEach((v, i) => assert.ok(Math.abs(v + back[i]) < 1e-9 + 1e-6 * Math.abs(v)));
});

test('as a part: size, weight and what a circuit sees', () => {
  const part = partOf('coilbox-12x5x1x4x200x0.1x0');
  const { build } = part.coil;
  near(part.coil.wound, 200 * (2 * 17 - 8 + 2 * Math.PI * (1 + build / 2)), 1e-9, 'wire');
  const copper = part.coil.wound * (Math.PI / 4) * 0.01;
  assert.ok(volumeOf(part.solid[0]) > copper && volumeOf(part.solid[0]) < 2.2 * copper, 'the wire fits in it');
  const { ohms, henry } = coilNumbers(coilValues(part.id));
  near(ohms, part.coil.ohms, 1e-9); assert.ok(henry > 2e-4 && henry < 8e-4, `${henry}`);
  assert.ok(partOf('coilbox-12x5x99x4x200x0.1x0').coil.corner === 2.5, 'rounder than an oval is an oval');
  assert.ok(partOf('coilbox-12x5x1x4x200x0.1x1').mass > part.mass + 1.5);
  assert.deepEqual(coilValues('coil-4x6x200x0.1x0'), { hole: 4, deep: 0, corner: 0, length: 6, turns: 200, wire: 0.1, core: '0' });
});

test('sizes are free: a warning for what is hard, a reason for what can’t be', () => {
  for (const id of ['coil-0.5x0.5x20x0.03x0', 'coil-4x6x9000x0.1x0', 'magnet-0.4x0.2x0x42x0', 'gear-20x0.1x1x0.5', 'shaft-0.2x5', 'magnet-60x30x0x42x0']) assert.ok(partOf(id)?.warnings?.length, id);
  for (const [kind, { fields, write }] of Object.entries(SIZED_CHOICES)) assert.ok(!partOf(write(...fields.map((f) => f.value))).warnings || kind === 'ratchet', `${kind}: what it starts with needs no warning`);
  for (const [kind, values, why] of [['coil', [4, 1, 5, 1.5, 0], /thicker than the coil is long/], ['gear', [20, 1, 5, 18], /cuts into the teeth. At most 17.4 mm/], ['magnet', [4, 4, 5, 42, 0], /hole must be smaller/], ['ring', [60, 1, 5, 60], /at least 62.7 mm/]]) {
    assert.equal(partOf(SIZED_CHOICES[kind].write(...values)), null, kind);
    assert.match(whyNot(kind, values), why);
  }
  assert.ok(partOf('gear-20x1x5x17.4') && partOf('ring-60x1x5x62.7'), 'and what the reason names does work');
  assert.ok(coated(0.01) > 0.01);
});

test('the CAD engine draws tiny, huge and quite round ones as large as the rest of the program takes them', async () => {
  const cad = await loadCad();
  const at = { at: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  for (const id of ['coilbox-12x5x1x4x200x0.1x0', 'coilbox-12x5x99x4x200x0.1x1', 'coilbox-5x5x99x4x200x0.1x0', 'coilbox-0.3x0.2x0.05x0.2x10x0.03x0', 'coilbox-300x200x0x40x500x1x0', 'gear-20x0.02x0.1x0.1', 'magnet-0.1x0.05x0x42x0']) {
    near(cad.measureVolume(fitShape(cad, partOf(id), at)), solidsOf(partOf(id)).reduce((sum, s) => sum + volumeOf(s), 0), 0.006, id);
  }
});
