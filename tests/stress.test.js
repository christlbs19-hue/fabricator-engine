// Checks the stress calculation against textbook formulas and against CalculiX, the
// solver FreeCAD uses. Start with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { analysePlate } from '../src/stress/analysePlate.js';
import { DETAIL, meshPlate } from '../src/stress/plateMesh.js';
import { judge } from '../src/stress/verdict.js';
import { BRACKET, BRACKET_RANGES } from '../src/parts/brackets.js';
import { MATERIALS } from '../src/parts/materials.js';

const near = (actual, expected, part, what) => assert.ok(
  Math.abs(actual / expected - 1) < part, `${what}: ${actual} instead of ${expected}`);
const size = (length, thickness, holeDiameter) => ({ ...BRACKET, length, thickness, holeDiameter });
const long = await analysePlate(size(0.12, 0.004, 0.005), DETAIL.fine);

function nodeAt(nodes, x, y, z) {
  let best = 0;
  let distance = Infinity;
  for (let n = 0; n < nodes.length / 3; n++) {
    const d = Math.hypot(nodes[3 * n] - x, nodes[3 * n + 1] - y, nodes[3 * n + 2] - z);
    if (d < distance) [best, distance] = [n, d];
  }
  return best;
}

test('bending stress in the middle matches the textbook formula within 5%', () => {
  const n = nodeAt(long.nodes, 0, 0, 0.004);
  const arm = 0.05 - long.nodes[3 * n];                 // from the force to this spot
  const formula = (arm * 6) / (0.020 * 0.004 ** 2);     // moment ÷ section, for 1 N
  near(long.results.down.stress[n], formula, 0.05, 'stress');
});

test('pulling stress in the middle is force ÷ area within 5%', () => {
  const n = nodeAt(long.nodes, 0, 0, 0.004);
  near(long.results.pull.stress[n], 1 / (0.020 * 0.004), 0.05, 'stress');
});

test('twice as thick has about a quarter of the stress', async () => {
  const thick = await analysePlate(size(0.12, 0.008, 0.005), DETAIL.fine);
  const middle = (a, t) => a.results.down.stress[nodeAt(a.nodes, 0, 0, t)];
  near(middle(thick, 0.008) / middle(long, 0.004), 0.25, 0.05, 'ratio');
});

// Calculated with CalculiX on a different mesh (curved second-order tetrahedra).
// Highest stress for 10 N in MPa, movement in mm for a stiffness of 2.6 GPa.
const CALCULIX = [
  [0.060, 0.004, 0.005, { down: [7.30, 0.815], sideways: [1.18, 0.061], pull: [0.36] }],
  [0.120, 0.010, 0.008, { down: [2.71, 0.753], sideways: [1.29, 0.221], pull: [0.13] }],
  [0.100, 0.004, 0.003, { down: [17.17, 6.967], sideways: [3.09, 0.551], pull: [0.45] }],
];
for (const [length, thickness, hole, expected] of CALCULIX) {
  test(`${length * 1000} × ${thickness * 1000} mm plate agrees with CalculiX within 10%`, async () => {
    const { results } = await analysePlate(size(length, thickness, hole), DETAIL.fine);
    for (const [direction, [peak, moves]] of Object.entries(expected)) {
      const got = judge(results[direction], 10, { ...MATERIALS.pla, stiffness: 2.6e9 }, length);
      near(got.stress / 1e6, peak, 0.1, `${direction} stress`);
      if (moves) near(got.bending * 1000, moves, 0.1, `${direction} movement`);
    }
  });
}

test('the mesh fills the exact shape for every combination of slider ends', () => {
  const { length, thickness, holeDiameter } = BRACKET_RANGES;
  for (const l of [length.min, 0.041, length.max]) {
    for (const t of [thickness.min, thickness.max]) {
      for (const h of [holeDiameter.min, holeDiameter.max]) {
        const { nodes, triangles } = meshPlate(size(l, t, h), DETAIL.fine);
        let volume = 0; // each outside triangle makes a pyramid with the origin
        for (let i = 0; i < triangles.length; i += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => nodes.subarray(3 * triangles[i + k], 3 * triangles[i + k] + 3));
          volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2])
            + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
        }
        const exact = (l * 0.020 - (4 - Math.PI) * 0.004 ** 2 - (Math.PI * h ** 2) / 2) * t;
        near(volume, exact, 0.005, `volume of ${l} × ${t}, hole ${h}`);
      }
    }
  }
});

test('the smallest and biggest slider values can all be calculated', async () => {
  for (const l of [0.040, 0.120]) for (const t of [0.002, 0.010]) for (const h of [0.002, 0.008]) {
    const { results } = await analysePlate(size(l, t, h), DETAIL.rough);
    for (const r of Object.values(results)) assert.ok(r.peak > 0 && Number.isFinite(r.peak));
  }
});

test('the verdict changes with force and material', () => {
  const r = long.results.down;
  const text = (force, material) => judge(r, force, MATERIALS[material], 0.12).state;
  assert.equal(text(2, 'pla'), 'good');
  assert.equal(text(200, 'pla'), 'bad');
  const ask = (material) => judge(r, 20, MATERIALS[material], 0.12);
  assert.ok(ask('aluminium').factor > 5 * ask('pla').factor);
  assert.ok(ask('aluminium').bending < ask('pla').bending / 20);
});

test('a newer question stops an older calculation', async () => {
  assert.equal(await analysePlate(BRACKET, DETAIL.fine, async () => true), null);
});
