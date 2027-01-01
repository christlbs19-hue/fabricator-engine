// The size you work in: how large new things start, and that each part keeps its own.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { boxTool, cylinderTool, extrudeTool, loftTool, moveTool, pathTool, patternTool, shellTool } from '../src/model/tools.js';
import { least, Ranges, RANGES, sized, upTo, weightText, workIn } from '../src/model/range.js';
import { Builder } from './machineHelp.js';

afterEach(() => workIn('cm'));
const GROUND = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], normal: [0, 0, 1] };

test('new things start in the chosen size, and can be built', () => {
  for (const [key, wide] of [['mm', 4], ['cm', 40], ['m', 1000]]) {
    workIn(key);
    const k = wide / 40;
    const box = boxTool(() => 0);
    assert.deepEqual([box.values.width, box.values.depth, box.values.height], [wide, wide, wide / 2]);
    assert.equal(cylinderTool(() => 0).values.diameter, 20 * k);
    const b = new Builder();
    const size = (id) => { const { min, max } = b.box(id); return max.map((v, i) => Math.round((v - min[i]) * 1000) / 1000); };
    const { parts: [id] } = b.m.commit(box.step());
    assert.deepEqual(size(id), [wide, wide, wide / 2]);
    const top = b.box(id).faces.find((f) => f.normal?.[2] > 0.99).id;
    b.m.commit(shellTool(id, top).step());
    b.m.commit(cylinderTool(() => 5 * wide).step());
    const circle = { kind: 'circle', x: 0, y: 0, diameter: 10 * k };
    for (const tool of [extrudeTool(GROUND, null, [circle]), loftTool(GROUND, null, [circle, { ...circle, diameter: 5 * k }]), pathTool(GROUND, null, [[0, 0], [50 * k, 0], [50 * k, 50 * k]])]) b.m.commit(tool.step());
    assert.equal(b.m.parts.length, 5, key);
    b.m.commit(patternTool([id], b.box(id)).step());
    assert.equal(b.m.parts.length, 7, key);
    const copy = moveTool([id], b.box(id), true).values.x;
    assert.ok(Math.abs(copy - wide - 10 * k) < 1e-9, `${key}: ${copy}`);
  }
});

test('steps and smallest sizes', () => {
  for (const { steps, usual } of Object.values(RANGES)) assert.ok(steps.some(([step]) => step === usual));
  workIn('mm');
  assert.deepEqual([sized(3), least(0.2), upTo(4.01), upTo(4.1)], [0.3, 0.02, 4.1, 4.1]);
  workIn('m');
  assert.deepEqual([least(0.2), upTo(26)], [0.2, 50]);
  workIn('cm');
  assert.deepEqual([sized(3), least(0.2), upTo(4.01)], [3, 0.2, 5]);
  assert.deepEqual([0, 0.0397, 3.94, 121736.7].map(weightText), ['0.0 g', '40 mg', '3.9 g', '121.7 kg']);
  workIn('constructor');
  assert.equal(sized(1), 1);
});

test('each part keeps the range it was made in, also after saving', () => {
  const r = new Ranges('m');
  r.keep(new Set(), [1], 'm');
  r.set('mm');
  r.keep(new Set([1]), [1, 2], 'mm');
  assert.deepEqual([r.of(), r.of([1]), r.of([2]), r.of([1, 2]), r.of([9])], ['mm', 'm', 'mm', 'mm', 'mm']);
  r.set('cm', [2]);
  assert.deepEqual([r.of(), r.of([2])], ['mm', 'cm'], 'only for that part');
  const b = new Builder();
  b.plate(4, 4, 2);
  const text = b.m.save(r.toJSON([1, 2]));
  const back = new Ranges();
  back.load(JSON.parse(text).ranges);
  assert.deepEqual([back.of(), back.of([1]), back.of([2])], ['mm', 'm', 'cm']);
  new Builder().m.load(text);
  back.load({ general: 'km', parts: [[1, 'toString'], ['x', 'mm'], 7] });
  assert.deepEqual([back.of(), back.parts.size], ['mm', 0]);
  back.load(undefined);
});
