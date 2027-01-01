// contours.js — the outline of a part as you see it from one side, for the flat views.
//
// A part only has lines where two faces meet. A round one seen from the side has none at its left and right,
// and then two parts in front of each other melt into one. So here: every edge between a triangle that looks
// at you and one that looks away.

const MOST = 40000; // triangles: more would make the picture stutter
const known = new WeakMap(); // picture → its edges: [from x, y, z, to x, y, z, normal of both sides]

function edgesOf({ vertices, triangles }) {
  const ids = new Map(); // the same corner is there once for each face
  const corner = Array.from({ length: vertices.length / 3 }, (_, i) => {
    const key = `${Math.round(vertices[3 * i] * 2e3)},${Math.round(vertices[3 * i + 1] * 2e3)},${Math.round(vertices[3 * i + 2] * 2e3)}`;
    if (!ids.has(key)) ids.set(key, i);
    return ids.get(key);
  });
  const at = (i) => [vertices[3 * i], vertices[3 * i + 1], vertices[3 * i + 2]];
  const open = new Map();
  const edges = [];
  for (let t = 0; t < triangles.length; t += 3) {
    const three = [0, 1, 2].map((k) => corner[triangles[t + k]]);
    const [a, b, c] = three.map(at);
    const [u, v] = [b, c].map((p) => p.map((x, i) => x - a[i]));
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const size = Math.hypot(...normal);
    if (!(size > 0)) continue;
    normal.forEach((x, i) => { normal[i] = x / size; });
    for (let k = 0; k < 3; k++) {
      const [p, q] = [three[k], three[(k + 1) % 3]];
      const key = p < q ? `${p}-${q}` : `${q}-${p}`;
      if (open.has(key)) { edges.push([...at(p), ...at(q), ...open.get(key), ...normal]); open.delete(key); } else open.set(key, normal);
    }
  }
  return edges;
}

/** back: from the part to you, 1 long. Gives [x, y, z, x, y, z, …], two points for each line. */
export function contourOf(picture, [x, y, z]) {
  if (picture.triangles.length / 3 > MOST) return [];
  if (!known.has(picture)) known.set(picture, edgesOf(picture));
  const lines = [];
  for (const e of known.get(picture)) {
    const [one, other] = [e[6] * x + e[7] * y + e[8] * z, e[9] * x + e[10] * y + e[11] * z];
    if ((one > 1e-4) !== (other > 1e-4)) lines.push(e[0], e[1], e[2], e[3], e[4], e[5]);
  }
  return lines;
}
