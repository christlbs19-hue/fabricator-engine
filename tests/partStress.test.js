// Checks the strength test for parts of any shape. Start with: npm test
// The numbers from CalculiX (the solver FreeCAD uses) are the same as in stress.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCad } from '../src/cad/loadCad.js';
import { analysePart, StrengthError } from '../src/stress/analysePart.js';
import { fillWithCubes } from '../src/stress/cubes.js';
import { judgePart, movementFor, peakOf, stressFor } from '../src/stress/partResult.js';
import { splitLargeTriangles } from '../src/stress/surfaceMesh.js';
import { MATERIALS } from '../src/parts/materials.js';

const cad = await loadCad();
const near = (actual, expected, part, what) => assert.ok(
  Math.abs(actual / expected - 1) < part, `${what}: ${actual} instead of ${expected}`);

/** Turn a point or direction like the part: first around y, then around z. */
const turn = ([x, y, z], [tilt, yaw]) => {
  const [a, b] = [tilt, yaw].map((v) => (v * Math.PI) / 180);
  const [p, q] = [Math.cos(a) * x + Math.sin(a) * z, -Math.sin(a) * x + Math.cos(a) * z];
  return [Math.cos(b) * p - Math.sin(b) * y, Math.sin(b) * p + Math.cos(b) * y, q];
};

/** Triangles of a shape. on(where) picks those whose three corners all fit. */
function partOf(shape, angles = [0, 0]) {
  const { vertices, triangles } = shape.mesh({ tolerance: 0.05, angularTolerance: 0.2 });
  const flat = Float32Array.from(vertices);
  const on = (fits) => triangles.filter((_, k) => {
    const t = 3 * Math.floor(k / 3);
    return [0, 1, 2].every((c) => fits(...flat.subarray(3 * triangles[t + c], 3 * triangles[t + c] + 3)));
  });
  const turned = [];
  for (let n = 0; n < flat.length; n += 3) turned.push(...turn(flat.subarray(n, n + 3), angles));
  return { part: { vertices: Float32Array.from(turned), triangles: Uint32Array.from(triangles), volume: cad.measureVolume(shape) }, on };
}

function read(result, direction) {
  const stress = stressFor(result.results, direction);
  const movement = movementFor(result.results, direction);
  let most = 0;
  for (let i = 0; i < movement.length; i += 3) most = Math.max(most, Math.hypot(...movement.subarray(i, i + 3)));
  return { stress, most, peak: peakOf(stress, result.near).peak };
}

test('cubes: straight walls are filled exactly, round and turned ones nearly', () => {
  const box = cad.makeBox([-40, -30, 0], [40, 30, 30]).shell(2, (f) => f.inPlane('XY', 30));
  for (const [angles, allowed] of [[[0, 0], 1e-4], [[20, 30], 0.01]]) {
    const { part } = partOf(box, angles);
    const { lines, size, cells, fill } = fillWithCubes(part, part.volume, 30000);
    let volume = 0;
    cells.forEach((n, e) => {
      const place = [n % size[0], Math.floor(n / size[0]) % size[1], Math.floor(n / (size[0] * size[1]))];
      volume += fill[e] * place.reduce((v, p, i) => v * (lines[i][p + 1] - lines[i][p]), 1);
    });
    near(volume, part.volume, allowed, `volume at ${angles}`);
  }
});

test('surface: small triangles without gaps', () => {
  const { part } = partOf(cad.makeBox([0, 0, 0], [40, 30, 3]).cut(cad.makeCylinder(4, 10, [10, 10, -2], [0, 0, 1])));
  const { triangles } = splitLargeTriangles(part, 2);
  const edges = new Map();
  for (let t = 0; t < triangles.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [triangles[t + k], triangles[t + (k + 1) % 3]];
      if (!edges.delete(`${b},${a}`)) edges.set(`${a},${b}`, 1);
    }
  }
  assert.equal(edges.size, 0, 'every edge has a triangle on both sides');
});

for (const [name, shape, inertia] of [
  ['solid beam', () => cad.makeBox([0, -5, -5], [100, 5, 5]), 10 ** 4 / 12],
  ['hollow beam with 1.5 mm walls', () => cad.makeBox([0, -5, -5], [100, 5, 5]).cut(cad.makeBox([-1, -3.5, -3.5], [101, 3.5, 3.5])), (10 ** 4 - 7 ** 4) / 12],
]) {
  test(`${name} bends like the textbook says, straight and turned`, async () => {
    for (const angles of [[0, 0], [20, 30]]) {
      const { part, on } = partOf(shape(), angles);
      const result = await analysePart(part, on((x) => x < 1e-3), on((x) => x > 100 - 1e-3), 15000);
      const { stress, most } = read(result, turn([0, 0, -1], angles));
      near(most, 100 ** 3 / (3 * inertia), 0.1, `movement at ${angles}`); // force × length³ ÷ 3EI
      // Half way along the top: moment ÷ section
      const spot = turn([50, 0, 5], angles);
      let [best, far] = [0, Infinity];
      for (let n = 0; n < stress.length; n++) {
        const d = Math.hypot(...spot.map((v, i) => result.vertices[3 * n + i] - v));
        if (d < far) [best, far] = [n, d];
      }
      const arm = 100 - turnedBack(result.vertices.subarray(3 * best, 3 * best + 3), angles);
      near(stress[best], (arm * 5) / inertia, 0.1, `stress at ${angles}`);
    }
  });
}
function turnedBack([x, y, z], [tilt, yaw]) { // only the x of the part itself
  const [a, b] = [tilt, yaw].map((v) => (v * Math.PI) / 180);
  return Math.cos(a) * (Math.cos(b) * x + Math.sin(b) * y) - Math.sin(a) * z;
}

test('a loose piece, or nothing to hold, gives a clear message', async () => {
  const two = cad.makeCompound([cad.makeBox([0, 0, 0], [10, 10, 10]), cad.makeBox([20, 0, 0], [30, 10, 10])]);
  const { part, on } = partOf(two);
  await assert.rejects(analysePart(part, on((x) => x < 1e-3), on((x) => x > 29.99), 2000), StrengthError);
});

test('a thin wall is noticed', async () => {
  const { part, on } = partOf(cad.makeBox([0, 0, 0], [100, 100, 0.4]));
  const thin = await analysePart(part, on((x) => x < 1e-3), on((x) => x > 99.99), 3000);
  assert.ok(thin.thin > 0.9);
});

test('the verdict only says safe with extra margin, and stopping works', async () => {
  const judge = (peak) => judgePart({ peak, most: 0.001, size: 100, force: 1, material: MATERIALS.pla }).state;
  assert.equal(judge(35 / 2 - 0.1), 'careful', 'a factor of 2 is not enough here');
  assert.equal(judge(35 / 2.5), 'good');
  assert.equal(judge(33), 'bad', 'already counts as too much');
  const { part, on } = partOf(cad.makeBox([0, 0, 0], [30, 10, 10]));
  assert.equal(await analysePart(part, on((x) => x < 1e-3), on((x) => x > 29.99), 3000, async () => true), null);
});
