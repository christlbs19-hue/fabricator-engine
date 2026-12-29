// Checks the bracket's real shape without graphics. Start with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { BRACKET, BRACKET_RANGES } from '../src/parts/brackets.js';
import { loadCad } from '../src/cad/loadCad.js';
import { buildBracket, bracketMass, bracketSTL } from '../src/cad/bracket.js';

const cad = await loadCad();

/** Volume worked out by hand: rectangle − corner bits − two holes, times thickness. */
function volumeByHand({ length, width, thickness, holeDiameter, cornerRadius }) {
  const corners = (4 - Math.PI) * cornerRadius ** 2;
  const holes = 2 * Math.PI * (holeDiameter / 2) ** 2;
  return (length * width - corners - holes) * thickness;
}

/** Every combination of smallest and largest slider value. */
function sliderCorners() {
  const { length, thickness, holeDiameter } = BRACKET_RANGES;
  const all = [];
  for (const l of [length.min, length.max])
    for (const t of [thickness.min, thickness.max])
      for (const h of [holeDiameter.min, holeDiameter.max])
        all.push({ ...BRACKET, length: l, thickness: t, holeDiameter: h });
  return all;
}

/** Read a binary STL: its size along x, y, z and the volume its triangles enclose. */
async function measureSTL(blob) {
  const view = new DataView(await blob.arrayBuffer());
  const count = view.getUint32(80, true);
  assert.equal(view.byteLength, 84 + 50 * count, 'file should be a complete binary STL');
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let volume = 0;
  for (let i = 0; i < count; i++) {
    const [a, b, c] = [0, 1, 2].map((corner) => [0, 1, 2].map((axis) => {
      const value = view.getFloat32(84 + 50 * i + 12 + 12 * corner + 4 * axis, true);
      min[axis] = Math.min(min[axis], value);
      max[axis] = Math.max(max[axis], value);
      return value;
    }));
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1])
      + a[1] * (b[2] * c[0] - b[0] * c[2])
      + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return { size: max.map((m, axis) => m - min[axis]), bottom: min[2], volume };
}

const near = (actual, expected, tolerance, what) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what}: got ${actual}, expected ${expected}`);

test('bracket: mass matches the hand calculation at every slider corner', () => {
  for (const size of [BRACKET, ...sliderCorners()]) {
    const shape = buildBracket(cad, size);
    const expected = volumeByHand(size) * size.material.density;
    near(bracketMass(cad, shape, size.material), expected, expected * 1e-6, 'mass in kg');
    shape.delete();
  }
});

test('bracket: holes always leave at least 5 mm of plastic around them', () => {
  for (const { length, width, holeDiameter, holeInset } of sliderCorners()) {
    const r = holeDiameter / 2;
    assert.ok(holeInset - r >= 0.005, 'too close to the end');
    assert.ok(width / 2 - r >= 0.005, 'too close to the side');
    assert.ok(length - 2 * holeInset - 2 * r >= 0.005, 'too close to each other');
  }
});

test('bracket: the STL is in mm, lies flat, and is a closed shape of the right volume', async () => {
  for (const size of [BRACKET, ...sliderCorners()]) {
    const shape = buildBracket(cad, size);
    const stl = await measureSTL(bracketSTL(shape));
    near(stl.size[0], size.length * 1000, 0.01, 'length in mm');
    near(stl.size[1], size.width * 1000, 0.01, 'width in mm');
    near(stl.size[2], size.thickness * 1000, 0.01, 'thickness in mm');
    near(stl.bottom, 0, 0.001, 'bottom');
    const expected = volumeByHand(size) * 1e9;
    near(stl.volume, expected, expected * 0.005, 'volume in mm³');
    shape.delete();
  }
});
