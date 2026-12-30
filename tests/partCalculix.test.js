// Compares the strength test for own parts with CalculiX, for plates that lie straight and
// plates that are turned and tilted, so that the cubes make a staircase.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCad } from '../src/cad/loadCad.js';
import { analysePart, PART_DETAIL } from '../src/stress/analysePart.js';
import { movementFor, peakOf, stressFor } from '../src/stress/partResult.js';

const cad = await loadCad();
// [length, thickness, hole, { direction: [highest stress in MPa, movement in mm] }], 10 N, 2.6 GPa
const PLATES = [
  [60, 4, 5, { down: [7.30, 0.815], sideways: [1.18, 0.061] }],
  [120, 10, 8, { down: [2.71, 0.753], sideways: [1.29, 0.221] }],
  [100, 4, 3, { down: [17.17, 6.967], sideways: [3.09, 0.551] }],
];
const DIRECTIONS = { down: [0, 0, -1], sideways: [0, 1, 0] };
const turn = ([x, y, z], [tilt, yaw]) => {
  const [a, b] = [tilt, yaw].map((v) => (v * Math.PI) / 180);
  const [p, q] = [Math.cos(a) * x + Math.sin(a) * z, -Math.sin(a) * x + Math.cos(a) * z];
  return [Math.cos(b) * p - Math.sin(b) * y, Math.sin(b) * p + Math.cos(b) * y, q];
};

for (const [length, thickness, hole, expected] of PLATES) {
  const at = length / 2 - 10;
  const drill = (x) => cad.makeCylinder(hole / 2, thickness + 4, [x, 0, -2], [0, 0, 1]);
  const shape = cad.drawRoundedRectangle(length, 20, 4).sketchOnPlane('XY').extrude(thickness).cut(drill(at)).cut(drill(-at));
  const mesh = shape.mesh({ tolerance: 0.05, angularTolerance: 0.2 });
  const points = Array.from(mesh.vertices);
  const onHole = (x) => mesh.triangles.filter((_, k) => [0, 1, 2].every((c) => {
    const n = 3 * mesh.triangles[3 * Math.floor(k / 3) + c];
    return Math.abs(Math.hypot(points[n] - x, points[n + 1]) - hole / 2) < 0.06;
  }));
  const [held, pushed] = [onHole(-at), onHole(at)];
  // The bolt's washers: rings on both sides, twice as wide as the hole.
  const ring = (z) => Array.from({ length: 24 }, (_, i) => i).forEach((i) => {
    const point = (r, n) => points.push(-at + r * Math.cos((n * Math.PI) / 12), r * Math.sin((n * Math.PI) / 12), z) / 3 - 1;
    const [a, b, c, d] = [point(hole / 2, i), point(hole, i), point(hole, i + 1), point(hole / 2, i + 1)];
    held.push(a, b, c, a, c, d);
  });
  ring(0);
  ring(thickness);

  for (const angles of [[0, 0], [20, 30]]) {
    test(`${length} × ${thickness} mm plate at ${angles} degrees: bending within 10%, highest stress within 15%`, async () => {
      const vertices = new Float32Array(points.length);
      for (let n = 0; n < points.length; n += 3) vertices.set(turn(points.slice(n, n + 3), angles), n);
      const part = { vertices, triangles: Uint32Array.from(mesh.triangles), volume: cad.measureVolume(shape) };
      const result = await analysePart(part, held, pushed, PART_DETAIL.fine);
      for (const [name, [stress, moves]] of Object.entries(expected)) {
        const direction = turn(DIRECTIONS[name], angles);
        const { peak } = peakOf(stressFor(result.results, direction), result.near);
        const movement = movementFor(result.results, direction);
        let most = 0;
        for (let i = 0; i < movement.length; i += 3) most = Math.max(most, Math.hypot(...movement.subarray(i, i + 3)));
        const close = (got, wanted, part_, what) => assert.ok(Math.abs(got / wanted - 1) < part_, `${name} ${what}: ${got} instead of ${wanted}`);
        close(peak * 10, stress, 0.15, 'stress');
        close((most * 10) / 2600, moves, 0.1, 'movement');
      }
    });
  }
}

// Shapes with walls. Here a mistake in the solver once made the stress 20% too low, and all the plates
// above were still fine. Numbers for 1 N evenly over the far end, held at x = 0, stiffness 1 MPa.
const box = (a, b) => cad.makeBox(a, b);
const WALLED = [
  ['a tube with walls of 1.5 mm', () => box([0, 0, 0], [80, 20, 20]).cut(box([-1, 1.5, 1.5], [81, 18.5, 18.5])), 0.186, 36.03],
  ['an angle with a hole', () => box([0, 0, 0], [60, 40, 4]).fuse(box([0, 0, 0], [4, 40, 50])).cut(cad.makeCylinder(3, 10, [40, 20, -1], [0, 0, 1])), 0.6385, 289.6],
  ['a sheet of 1.2 mm', () => box([0, 0, 0], [100, 60, 1.2]), 7.02, 36189],
];
for (const [name, make, stress, moves] of WALLED) {
  test(`${name}: bending within 1.5%, highest stress within 15%`, async () => {
    const shape = make();
    const { vertices, triangles } = shape.mesh({ tolerance: 0.05, angularTolerance: 0.2 });
    const end = Math.max(...vertices.filter((_, i) => i % 3 === 0));
    const at = (x) => triangles.filter((_, k) => [0, 1, 2].every((c) => Math.abs(vertices[3 * triangles[3 * Math.floor(k / 3) + c]] - x) < 1e-3));
    const part = { vertices: Float32Array.from(vertices), triangles: Uint32Array.from(triangles), volume: cad.measureVolume(shape) };
    const result = await analysePart(part, at(0), at(end), 30000);
    const { peak } = peakOf(stressFor(result.results, [0, 0, 1]), result.near);
    const most = movementFor(result.results, [0, 0, 1]).reduce((a, b) => Math.max(a, Math.abs(b)), 0);
    assert.ok(Math.abs(peak / stress - 1) < 0.15, `stress: ${peak} instead of ${stress}`);
    assert.ok(Math.abs(most / moves - 1) < 0.015, `movement: ${most} instead of ${moves}`);
  });
}
