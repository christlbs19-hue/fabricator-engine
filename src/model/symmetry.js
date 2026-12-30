// symmetry.js — mirror planes, and the question "is this the same on both sides?"
// A plane is { origin, normal }.

import { add, dot, length, sub } from './vec.js';

const CLOSE = 0.02; // mm

export const mirrorPoint = ({ origin, normal }, p) => add(p, normal, -2 * dot(sub(p, origin), normal));

export const reflect = (shape, { origin, normal }) => shape.clone().mirror(normal, origin);

/**
 * WHY faces and not only volume and middle: a Z-shaped part has its middle on the plane
 * too, but its two sides differ. Comparing size and middle of every face finds that out,
 * and is much quicker than cutting shapes out of each other.
 */
const known = new WeakMap();
function facesOf(cad, shape) {
  if (!known.has(shape)) {
    known.set(shape, shape.faces.map((face) => {
      const { area, centerOfMass } = cad.measureShapeSurfaceProperties(face);
      return { size: area, middle: centerOfMass };
    }));
  }
  return known.get(shape);
}

/** Is b the mirror image of a? With a === b: is a the same on both sides? */
export function areTwins(cad, a, b, plane) {
  const left = [...facesOf(cad, b)];
  if (left.length !== facesOf(cad, a).length) return false;
  return facesOf(cad, a).every(({ size, middle }) => {
    const wanted = mirrorPoint(plane, middle);
    const n = left.findIndex((f) => Math.abs(f.size - size) < CLOSE + 1e-4 * size && length(sub(f.middle, wanted)) < CLOSE);
    if (n < 0) return false;
    left.splice(n, 1);
    return true;
  });
}

/** The face on the other side that belongs to this one. */
export function twinFace(cad, faces, face, plane) {
  const mine = cad.measureShapeSurfaceProperties(face);
  const wanted = mirrorPoint(plane, mine.centerOfMass);
  return faces.find((f) => {
    const { area, centerOfMass } = cad.measureShapeSurfaceProperties(f);
    return Math.abs(area - mine.area) < CLOSE + 1e-4 * area && length(sub(centerOfMass, wanted)) < CLOSE;
  });
}

/** The edge on the other side that belongs to this one. */
export function twinEdge(edges, edge, plane) {
  const marks = (e) => {
    const n = e.isClosed ? 8 : 2; // a closed edge may start anywhere, so take its middle
    const points = Array.from({ length: n + 1 }, (_, i) => e.pointAt(i / n).toTuple());
    if (!e.isClosed) return { ends: [points[0], points[2]], middle: points[1] };
    const middle = points.slice(0, n).reduce((sum, p) => add(sum, p, 1 / n), [0, 0, 0]);
    return { ends: [], middle };
  };
  const mine = marks(edge);
  const goal = mirrorPoint(plane, mine.middle);
  const ends = mine.ends.map((p) => mirrorPoint(plane, p));
  return edges.find((e) => {
    if (e.isClosed !== edge.isClosed || Math.abs(e.length - edge.length) > CLOSE) return false;
    const other = marks(e);
    return length(sub(other.middle, goal)) < CLOSE
      && ends.every((p) => other.ends.some((q) => length(sub(p, q)) < CLOSE));
  });
}
