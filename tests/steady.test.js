// steady.test.js — live numbers must be readable, and still right.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Recent, steadyNumber } from '../src/ui/steady.js';

test('a number on the edge between two digits does not flicker', () => {
  const show = steadyNumber(1);
  const seen = new Set();
  for (let t = 0; t < 5000; t += 100) seen.add(show(41.25 + (t % 200 ? 0.02 : -0.02), t));
  assert.equal(seen.size, 1);
});

test('a real change is shown within half a second, and exactly', () => {
  const show = steadyNumber(1);
  show(2, 0);
  assert.equal(show(7.3, 100), '2.0'); // too soon after the last change
  assert.equal(show(7.3, 500), '7.3');
  assert.equal(steadyNumber(2)(-0.001, 0), '0.00');
});

test('highest: keeps the peak of a walking cycle, and one name when two are equal', () => {
  const recent = new Recent(10);
  const names = new Set();
  for (let i = 0; i < 60; i++) {
    const { value, name } = recent.add(i % 5 ? 3 : 20 + (i % 2), i % 2 ? 'left' : 'right').highest();
    if (i > 10) { names.add(name); assert.ok(value >= 20); }
  }
  assert.equal(names.size, 1);
  for (let i = 0; i < 10; i++) recent.add(1, 'back');
  assert.deepEqual(recent.highest(), { value: 1, name: 'back' });
});
