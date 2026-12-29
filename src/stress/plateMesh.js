// plateMesh.js — cuts the bracket into small bricks for the stress calculation.
//
// WHY not simple cubes: stress is highest at the edge of a hole, and cubes would turn
// that edge into a staircase. These bricks follow the holes and rounded corners.
//
//   ┌────────┬───────────┬────────┐   Around each hole: rings that start as a circle
//   │  (O)   │  straight │   (O)  │   and end as the square outline. In between: a
//   └────────┴───────────┴────────┘   plain grid.

// Rings around a hole: under the washer, just outside it, and from there to the outline.
// The stress changes fastest just outside the washer. With a single ring there, it came
// out 28% too high, and smaller bricks elsewhere didn't help.
export const DETAIL = {
  rough: { perSide: 4, washerRings: 1, nearRings: 2, outerRings: 2, layers: 2 },
  fine:  { perSide: 8, washerRings: 2, nearRings: 3, outerRings: 3, layers: 4 },
};
const WASHER = 2; // the washer is twice as wide as the hole

// Next to the washer the calculated stress has no real answer: a perfectly stiff, perfectly
// sharp edge gives infinite stress, so smaller bricks only give a higher number. Engineers
// read the stress a little further away. We skip half a thickness.
const SKIP_NEAR_WASHER = 0.5;

/** All sizes in metres. The bolted hole is at -x, the loaded hole at +x. */
export function meshPlate({ length, width, thickness, holeDiameter, cornerRadius, holeInset }, detail) {
  const { perSide, washerRings, nearRings, outerRings, layers } = detail;
  const half = width / 2;
  if (Math.abs(half - holeInset) > 1e-9) throw new Error('the mesh needs holes centred in a square');
  const radius = holeDiameter / 2;
  const holeX = length / 2 - holeInset;

  // ---- First a flat mesh of four-sided tiles -------------------------------
  const flat = []; // [x, y]
  const found = new Map();
  const node = (x, y) => { // the same place always gives the same number
    const key = `${Math.round(x * 1e8)},${Math.round(y * 1e8)}`;
    if (!found.has(key)) {
      found.set(key, flat.length);
      flat.push([x, y]);
    }
    return found.get(key);
  };
  const tiles = [];

  const aroundHole = (centreX, outward) => {
    const outline = []; // points on the square, counter-clockwise
    for (let side = 0; side < 4; side++) {
      for (let i = 0; i < perSide; i++) {
        const t = -half + (width * i) / perSide;
        const [x, y] = [[half, t], [-t, half], [-half, -t], [t, -half]][side];
        outline.push(roundCorner(x, y, half, cornerRadius, outward));
      }
    }
    const rings = washerRings + nearRings + outerRings;
    const point = (k, ring) => {
      const [x, y] = outline[k % outline.length];
      const far = Math.hypot(x, y);
      const washer = radius * WASHER;
      const near = washer + Math.min(SKIP_NEAR_WASHER * thickness, (half - washer) / 2);
      let distance;
      if (outward > 0) { // the loaded hole: thin rings at its edge, where the stress is
        distance = radius + (far - radius) * (ring / rings) ** 1.8;
      } else if (ring <= washerRings) {
        distance = radius + ((washer - radius) * ring) / washerRings;
      } else if (ring <= washerRings + nearRings) {
        distance = washer + ((near - washer) * (ring - washerRings)) / nearRings;
      } else {
        distance = near + ((far - near) * (ring - washerRings - nearRings)) / outerRings;
      }
      return node(centreX + (x / far) * distance, (y / far) * distance);
    };
    for (let k = 0; k < outline.length; k++) {
      for (let ring = 0; ring < rings; ring++) {
        tiles.push([point(k, ring), point(k, ring + 1), point(k + 1, ring + 1), point(k + 1, ring)]);
      }
    }
  };
  aroundHole(-holeX, -1);
  const straight = length - 2 * width;
  if (straight > 1e-6) {
    const columns = Math.max(1, Math.round(straight / (width / perSide)));
    const at = (i, j) => node(-straight / 2 + (straight * i) / columns, -half + (width * j) / perSide);
    for (let i = 0; i < columns; i++) {
      for (let j = 0; j < perSide; j++) tiles.push([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
    }
  }
  aroundHole(holeX, 1);

  // ---- Then stack it in layers ----------------------------------------------
  const perLayer = flat.length;
  const id = (n, layer) => n * (layers + 1) + layer; // neighbours in height sit side by side
  const nodes = new Float64Array(3 * perLayer * (layers + 1));
  const fixed = [];
  const loaded = [];
  const nearBolt = new Uint8Array(perLayer * (layers + 1));
  const skip = radius * WASHER + SKIP_NEAR_WASHER * thickness;
  flat.forEach(([x, y], n) => {
    const toBolt = Math.hypot(x + holeX, y);
    const toLoad = Math.hypot(x - holeX, y);
    for (let layer = 0; layer <= layers; layer++) {
      nodes.set([x, y, (thickness * layer) / layers], 3 * id(n, layer));
      const surface = layer === 0 || layer === layers;
      const underWasher = surface && toBolt < radius * WASHER * 1.001;
      if (toBolt < radius * 1.001 || underWasher) fixed.push(id(n, layer));
      if (toBolt < skip * 0.999) nearBolt[id(n, layer)] = 1;
      if (toLoad < radius * 1.001) loaded.push(id(n, layer));
    }
  });
  const bricks = [];
  tiles.forEach((tile) => {
    for (let layer = 0; layer < layers; layer++) {
      bricks.push([...tile.map((n) => id(n, layer)), ...tile.map((n) => id(n, layer + 1))]);
    }
  });

  // ---- The outside, as triangles for the picture -----------------------------
  const triangles = [];
  const quad = (a, b, c, d) => triangles.push(a, b, c, a, c, d);
  const edges = new Map();
  for (const tile of tiles) {
    const [a, b, c, d] = tile;
    quad(id(a, layers), id(b, layers), id(c, layers), id(d, layers));
    quad(id(d, 0), id(c, 0), id(b, 0), id(a, 0));
    tile.forEach((from, i) => {
      const to = tile[(i + 1) % 4];
      // An edge shared by two tiles runs both ways and cancels; what's left is the outline.
      if (!edges.delete(`${to},${from}`)) edges.set(`${from},${to}`, [from, to]);
    });
  }
  for (const [from, to] of edges.values()) {
    for (let layer = 0; layer < layers; layer++) {
      quad(id(from, layer), id(to, layer), id(to, layer + 1), id(from, layer + 1));
    }
  }
  return { nodes, bricks, fixed, loaded, nearBolt, triangles };
}

/** Pull a point on the square inward where the plate's own corner is rounded. */
function roundCorner(x, y, half, r, outward) {
  const c = half - r;
  if (x * outward <= c || Math.abs(y) <= c) return [x, y];
  // Where does the line from the hole's centre to (x, y) cross the corner's circle?
  const far = Math.hypot(x, y);
  const along = (Math.abs(x) + Math.abs(y)) * c / far;
  const t = along + Math.sqrt(along * along - 2 * c * c + r * r);
  // Points on the straight edge near the corner can miss the circle
  const px = (Math.abs(x) / far) * t;
  const py = (Math.abs(y) / far) * t;
  if (px < c || py < c) return [x, y];
  return [(x / far) * t, (y / far) * t];
}
