// cubes.js — fills any shape with small blocks, so that its strength can be calculated.
//
// WHY blocks in a plain grid: they work for every shape, without a special mesh for each.
// The price is a staircase on slanted and round sides. To soften that, every block knows
// which part of it is really filled, and counts for that much.

const SMALLEST_FILL = 0.05; // blocks with less than this don't matter and slow things down
const RAYS = 6;             // per block and direction, to measure how full it is

/** Corners of a block, in the order that brick.js wants. */
export const CORNERS = [
  [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
];

/**
 * Where to cut along one direction. WHY not simply every so many mm: a 2 mm wall must be
 * exactly two whole blocks, not two and a bit. So we cut at every big flat face first.
 */
function cutLines(axis, { vertices, triangles }, wanted) {
  const at = (n, i) => vertices[3 * n + i];
  let [low, high] = [Infinity, -Infinity];
  for (let n = axis; n < vertices.length; n += 3) {
    low = Math.min(low, vertices[n]);
    high = Math.max(high, vertices[n]);
  }
  const [p, q] = [(axis + 1) % 3, (axis + 2) % 3];
  const flat = new Map(); // height → area of the flat faces there
  let most = 0;
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = triangles.subarray(t, t + 3);
    const h = at(a, axis);
    if (Math.abs(at(b, axis) - h) + Math.abs(at(c, axis) - h) > 1e-4) continue;
    const area = Math.abs((at(b, p) - at(a, p)) * (at(c, q) - at(a, q)) - (at(c, p) - at(a, p)) * (at(b, q) - at(a, q))) / 2;
    const key = Math.round(h * 1000) / 1000;
    flat.set(key, (flat.get(key) ?? 0) + area);
    most = Math.max(most, flat.get(key));
  }
  const stops = [low, high];
  // The biggest faces choose first. Very thin slices would only make the sums harder.
  for (const [h, area] of [...flat].sort((x, y) => y[1] - x[1])) {
    if (area > 0.01 * most && stops.every((s) => Math.abs(s - h) > 0.4 * wanted)) stops.push(h);
  }
  stops.sort((x, y) => x - y);
  return Float64Array.from(stops.slice(1).reduce((lines, to) => {
    const from = lines.at(-1);
    const parts = Math.max(1, Math.round((to - from) / wanted));
    for (let i = 1; i <= parts; i++) lines.push(from + ((to - from) * i) / parts);
    return lines;
  }, [low]));
}

/**
 * vertices, triangles: the closed outside of the part, in mm. count: about how many filled
 * blocks to make. Returns the grid:
 *   lines: where the cuts are in x, y and z; size: how many blocks in each direction
 *   cells: number of each filled block, fill: how full it is (0 … 1)
 */
export function fillWithCubes(mesh, volume, count) {
  const { vertices, triangles } = mesh;
  const wanted = Math.cbrt(volume / count);
  const lines = [0, 1, 2].map((axis) => cutLines(axis, mesh, wanted));
  const size = lines.map((l) => l.length - 1);
  const all = new Float32Array(size[0] * size[1] * size[2]);

  // Shine straight rays up through the part. Between going in and coming out it is solid.
  // The odd numbers shift them a tiny bit, or they would run exactly along edges.
  const [raysX, raysY] = [0, 1].map((axis) => Float64Array.from({ length: size[axis] * RAYS }, (_, r) => {
    const [from, to] = lines[axis].subarray(Math.floor(r / RAYS));
    return from + ((to - from) * ((r % RAYS) + (axis ? 0.4998 : 0.5003))) / RAYS;
  }));
  const [columnsX, columnsY] = [raysX.length, raysY.length];
  const hits = Array.from({ length: columnsX * columnsY }, () => null);
  const at = (n, i) => vertices[3 * n + i];
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [triangles[t], triangles[t + 1], triangles[t + 2]];
    const [ax, ay, bx, by, cx, cy] = [at(a, 0), at(a, 1), at(b, 0), at(b, 1), at(c, 0), at(c, 1)];
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-12) continue;
    const [fromX, toX] = [firstAfter(raysX, Math.min(ax, bx, cx)), firstAfter(raysX, Math.max(ax, bx, cx))];
    const toY = firstAfter(raysY, Math.max(ay, by, cy));
    for (let j = firstAfter(raysY, Math.min(ay, by, cy)); j < toY; j++) {
      const y = raysY[j];
      for (let i = fromX; i < toX; i++) {
        const x = raysX[i];
        const u = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area;
        const v = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        (hits[i + j * columnsX] ??= []).push(u * at(a, 2) + v * at(b, 2) + (1 - u - v) * at(c, 2));
      }
    }
  }
  const share = 1 / (RAYS * RAYS);
  hits.forEach((ray, r) => {
    if (!ray || ray.length % 2) return; // a ray along a wall: its neighbours know better
    ray.sort((p, q) => p - q);
    const column = Math.floor((r % columnsX) / RAYS) + size[0] * Math.floor(Math.floor(r / columnsX) / RAYS);
    for (let k = 0; k < ray.length; k += 2) {
      const [z0, z1] = [ray[k], ray[k + 1]];
      for (let layer = Math.max(0, firstAfter(lines[2], z0) - 1); layer < size[2] && lines[2][layer] < z1; layer++) {
        const [bottom, top] = [lines[2][layer], lines[2][layer + 1]];
        const part = (Math.min(z1, top) - Math.max(z0, bottom)) / (top - bottom);
        if (part > 0) all[column + layer * size[0] * size[1]] += part * share;
      }
    }
  });
  const cells = [];
  all.forEach((f, n) => { if (f >= SMALLEST_FILL) cells.push(n); });
  return { lines, size, cells: Int32Array.from(cells), fill: Float64Array.from(cells, (n) => Math.min(1, all[n])) };
}

/** Position of the first number that is larger than value, in a sorted list. */
export function firstAfter(list, value) {
  let [low, high] = [0, list.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (list[middle] > value) high = middle;
    else low = middle + 1;
  }
  return low;
}

/**
 * How thick is the part? For every block we take the shortest way through the part, in x, y
 * or z. Returns the middle value of that, in mm, and the share of the blocks in walls that
 * are only one block thick: bending in those is less certain.
 */
export function wallThickness({ lines, size, cells }) {
  const spot = new Map();
  cells.forEach((n, e) => spot.set(n, e));
  const shortest = new Float64Array(cells.length).fill(Infinity);
  const single = new Uint8Array(cells.length);
  [1, size[0], size[0] * size[1]].forEach((jump, axis) => {
    const place = (n) => Math.floor(n / jump) % size[axis];
    for (const first of cells) {
      if (place(first) > 0 && spot.has(first - jump)) continue; // not the start of a row
      const row = [];
      for (let n = first; spot.has(n); n += jump) {
        row.push(spot.get(n));
        if (place(n) === size[axis] - 1) break;
      }
      const long = lines[axis][place(first) + row.length] - lines[axis][place(first)];
      for (const e of row) {
        shortest[e] = Math.min(shortest[e], long);
        if (row.length === 1) single[e] = 1;
      }
    }
  });
  return { typical: shortest.sort()[cells.length >> 1], thin: single.reduce((a, b) => a + b, 0) / cells.length };
}
