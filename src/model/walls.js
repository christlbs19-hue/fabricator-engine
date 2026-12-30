// walls.js — finds the outer walls of a part, the ones "Slope walls" may tilt.

import { circleOf } from './unround.js';
import { add, cross, dot, sub, unit } from './vec.js';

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
 * and pockets always look at another wall. Rounded corners count too, and so do walls that
 * are tilted already, so that you can change your mind. Bevels are steeper than that.
 */
const STEEPEST = 0.5; // 30 degrees

export function outerWalls(shape) {
  const mesh = shape.mesh({ tolerance: 0.1, angularTolerance: 0.3 });
  return shape.faces.filter((face) => {
    if (!['PLANE', 'CYLINDRE', 'CONE'].includes(face.geomType)) return false;
    const spot = face.pointOnSurface(0.5, 0.5);
    const normal = unit(face.normalAt(spot).toTuple());
    if (Math.abs(normal[2]) > STEEPEST) return false;
    return !hits(add(spot.toTuple(), normal, 0.01), normal, mesh);
  });
}

/**
 * Tilt a round wall that goes all the way around. The CAD engine can't do that, so we cut
 * off (or add) the ring between the old wall and the new one.
 */
export function tiltRoundWall(shape, wall, angle, level, { cad, cut, join }) {
  const rims = wall.edges.filter((e) => e.geomType === 'CIRCLE' && e.isClosed).map(circleOf)
    .sort((a, b) => a.middle[2] - b.middle[2]);
  if (rims.length !== 2) throw new Error('not a plain round wall');
  const old = rims.map(({ middle, radius }) => [radius, middle[2]]);
  const slope = (old[1][0] - old[0][0]) / (old[1][1] - old[0][1]);
  const fixed = old[0][0] + slope * (level - old[0][1]); // the radius that stays
  const tilted = old.map(([, z]) => [fixed - Math.tan((angle * Math.PI) / 180) * (z - level), z]);
  if (tilted.some(([r]) => r < 0.05)) throw new Error('nothing left at the end');
  const same = old.map(([r], i) => Math.abs(r - tilted[i][0]) < 1e-6);
  if (same.every(Boolean)) return shape;
  const outline = [old[0], old[1], ...(same[1] ? [] : [tilted[1]]), ...(same[0] ? [] : [tilted[0]])];
  const pen = outline.slice(1).reduce((p, q) => p.lineTo(q), cad.draw(outline[0]));
  const [x, y] = rims[0].middle;
  const ring = pen.close().sketchOnPlane('XZ').revolve([0, 0, 1]).translate([x, y, 0]);
  const grows = tilted[0][0] + tilted[1][0] > old[0][0] + old[1][0];
  return (grows ? join : cut)(cad, shape, ring);
}

export const isRoundWall = (face) => face.geomType !== 'PLANE' && face.edges.some((e) => e.geomType === 'CIRCLE' && e.isClosed);
