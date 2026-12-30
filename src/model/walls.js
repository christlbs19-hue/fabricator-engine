// walls.js — finds the outer walls of a part, the ones "Slope walls" may tilt.

import { add, cross, dot, sub } from './vec.js';

/** Does a ray from this point hit any triangle? */
function hits(from, direction, { vertices, triangles }) {
  const corner = (n) => Array.from(vertices.slice(3 * n, 3 * n + 3));
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => corner(triangles[t + k]));
    const [ab, ac] = [sub(b, a), sub(c, a)];
    const h = cross(direction, ac);
    const size = dot(ab, h);
    if (Math.abs(size) < 1e-9) continue; // the ray runs along this triangle
    const s = sub(from, a);
    const u = dot(s, h) / size;
    const q = cross(s, ab);
    const v = dot(direction, q) / size;
    if (u >= 0 && v >= 0 && u + v <= 1 && dot(ac, q) / size > 0) return true;
  }
  return false;
}

/**
 * Upright faces that look outward with nothing of the part in front of them. Walls of holes
 * and pockets always look at another wall. Rounded corners count too.
 */
export function outerWalls(shape) {
  const mesh = shape.mesh({ tolerance: 0.1, angularTolerance: 0.3 });
  return shape.faces.filter((face) => {
    if (!['PLANE', 'CYLINDRE'].includes(face.geomType)) return false;
    const spot = face.pointOnSurface(0.5, 0.5);
    const normal = face.normalAt(spot).toTuple();
    if (Math.abs(normal[2]) > 1e-3) return false;
    return !hits(add(spot.toTuple(), normal, 0.01), normal, mesh);
  });
}
