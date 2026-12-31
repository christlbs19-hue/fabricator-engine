// Checks coils, magnets and iron: the parts, the forces between them, and machines that use them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { partOf } from '../src/library/catalogue.js';
import { coated, otherKinds, windingOf } from '../src/library/magnetics.js';

const near = (a, b, share, what = 'value') => assert.ok(Math.abs(a - b) <= share * Math.abs(b), `${what}: ${a} instead of ${b}`);

test('coils: resistance and weight are those of so much wire', () => {
  // Wire tables (AWG 38 is 0.101 mm): about 2.16 Ω for a metre at 20 °C
  const coil = windingOf({ hole: 4, length: 6, turns: 200, wire: 0.1 });
  near(coil.ohms / (coil.wound / 1000), 2.19, 0.02, 'Ω per metre');
  assert.equal(coil.layers, Math.ceil(200 / Math.floor(6 / coated(0.1))));
  near(coil.wound, 200 * Math.PI * (4 + coil.outside) / 2, 1e-9, 'length of wire');
  near(partOf('coil-4x6x200x0.1x0').mass, coil.wound * (Math.PI / 4) * 0.01 * 8.96e-3, 1e-9, 'weight');
  // The coat of enamelled wire, IEC 60317-0-1 grade 1: 0.5 mm is at most 0.544, 0.1 mm at most 0.117
  near(coated(0.5), 0.54, 0.01); near(coated(0.1), 0.117, 0.03);
  for (const bad of ['coil-4x6x200.5x0.1x0', 'coil-4x6x200x0.1x2', 'coil-4x1x5x1.5x0', 'coil-4x6x200x0.1', 'magnet-4x4x4x42x0', 'magnet-4x4x0x43x0', 'iron-0.2x4x0']) assert.equal(partOf(bad), null, bad);
});

test('iron and magnet: one tap makes one out of the other, or turns the poles', () => {
  const iron = partOf('iron-4x4x0');
  const { swap } = otherKinds(iron);
  const magnet = partOf(swap.id);
  assert.deepEqual(magnet.round, iron.round);
  assert.equal(otherKinds(magnet).swap.id, 'iron-4x4x0');
  const other = partOf(otherKinds(magnet).flip.id);
  assert.equal(other.magnet.flip, true);
  assert.equal(otherKinds(other).flip.id, swap.id);
  near(magnet.mass, 7.5e-3 * Math.PI * 4 * 4, 1e-9, 'weight');
  assert.deepEqual(otherKinds(partOf('gear-20x1x6x5')), {});
});
