// surfaceMesh.js — makes the triangles of a part small enough to colour.
//
// A flat side is often just two large triangles, with colours only at their corners. We split
// every long edge in the middle. WHY by edge: the two triangles beside it then always agree,
// so no gaps appear when the picture bends.

export function splitLargeTriangles({ vertices, triangles }, longest) {
  const points = [];
  const known = new Map();
  // The CAD engine gives every face its own points. Here faces must hang together.
  const add = (x, y, z) => {
    const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    if (!known.has(key)) {
      known.set(key, points.length / 3);
      points.push(x, y, z);
    }
    return known.get(key);
  };
  let list = Array.from(triangles, (n) => add(vertices[3 * n], vertices[3 * n + 1], vertices[3 * n + 2]));
  const middles = new Map();
  const middle = (a, b) => {
    const [p, q] = a < b ? [a, b] : [b, a];
    const far = Math.hypot(points[3 * p] - points[3 * q], points[3 * p + 1] - points[3 * q + 1], points[3 * p + 2] - points[3 * q + 2]);
    if (far <= longest) return -1;
    const key = p * 2 ** 26 + q;
    if (!middles.has(key)) middles.set(key, add(...[0, 1, 2].map((i) => (points[3 * p + i] + points[3 * q + i]) / 2)));
    return middles.get(key);
  };
  const done = [];
  while (list.length) {
    const next = [];
    for (let t = 0; t < list.length; t += 3) {
      let [a, b, c] = list.slice(t, t + 3);
      if (a === b || b === c || c === a) continue;
      let m = [middle(a, b), middle(b, c), middle(c, a)];
      const split = m.filter((n) => n >= 0).length;
      if (!split) { done.push(a, b, c); continue; }
      // Turn the triangle until its pattern starts at the first edge.
      while (split === 1 ? m[0] < 0 : split === 2 && m[2] >= 0) [a, b, c, m] = [b, c, a, [m[1], m[2], m[0]]];
      const [ab, bc, ca] = m;
      if (split === 1) next.push(a, ab, c, ab, b, c);
      else if (split === 2) next.push(ab, b, bc, a, ab, bc, a, bc, c);
      else next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }
    list = next;
  }
  return { vertices: Float32Array.from(points), triangles: Uint32Array.from(done) };
}
