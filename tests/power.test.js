// Battery, wires and fuse on their own: just numbers, no robot. Start with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { PowerSupply, restingVolts } from '../src/electronics/powerSupply.js';
import { BATTERIES, WIRING } from '../src/parts/power.js';

function supply(settings = {}) {
  const power = new PowerSupply();
  Object.assign(power, settings);
  power.reset();
  return power;
}
function run(power, amps, seconds) {
  for (let t = 0; t < seconds; t += 0.005) power.step(0.005, amps);
  return power;
}

test('battery: full is 8.4 V, and the voltage only ever falls as it empties', () => {
  assert.equal(restingVolts(1), 8.4);
  for (let c = 0; c < 1; c += 0.01) assert.ok(restingVolts(c + 0.01) > restingVolts(c));
});

test('battery: 1.5 Ah at 1.5 A lasts one hour', () => {
  const power = supply({ battery: 'medium', fuse: 10 });
  for (let s = 0; s < 1800; s++) power.step(1, 1.4); // plus 0.1 A for the Pico
  assert.ok(Math.abs(power.charge - 0.5) < 0.01, `${power.charge}`);
});

test("wires: the voltage lost follows Ohm's law", () => {
  const power = run(supply({ wiring: 'shared' }), 5, 0.1);
  const lost = 5.1 * (BATTERIES.medium.resistance + WIRING.shared.wireResistance);
  assert.ok(Math.abs(8.4 - lost - power.motorVolts) < 0.01, `${power.motorVolts}`);
});

test('fuse: survives a short peak, melts under a lasting overload, and a new one works', () => {
  const power = supply({ fuse: 5 });
  run(power, 15, 0.1);
  assert.ok(!power.fuseBlown, '3 × overload for 0.1 s is fine');
  run(power, 4.9, 30);
  assert.ok(!power.fuseBlown, 'just under its rating is fine for ever');
  run(power, 10, 3);
  assert.ok(power.fuseBlown && power.strength === 0);
  assert.ok(power.picoOn, 'with separate wiring the Pico stays on');
  power.reset();
  assert.ok(power.strength > 1);
});

test('fuse: with shared wiring it takes the Pico down too', () => {
  assert.ok(!run(supply({ wiring: 'shared', fuse: 2 }), 6, 3).picoOn);
});

test('flat battery: everything stops', () => {
  const power = run(supply({ charge: 0.0001 }), 5, 5);
  assert.ok(power.flat && !power.picoOn && power.strength === 0);
});
