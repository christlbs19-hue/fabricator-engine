// describe.js — everything the screen needs to know about one part: triangles, edges,
// and what each face and edge is, so a tap can say "a hole of 8 mm".

import { colorAt } from '../library/fitShape.js';
import { spotIn, spotOf, wayOf } from '../library/place.js';
import { add, cross, dot, flatFrame, fromFrame, length, sub, toFrame, unit } from './vec.js';

const FINENESS = { tolerance: 0.05, angularTolerance: 0.2 }; // mm, radians
const tidy = (v) => Math.round(v * 1e4) / 1e4; // hides rounding dust

export function describe(cad, shape) {
  const mesh = shape.mesh(FINENESS);
  const lines = withoutSeams(shape, shape.meshEdges(FINENESS));
  const faces = new Map(shape.faces.map((f) => [f.hashCode, f]));
  const edges = new Map(shape.edges.map((e) => [e.hashCode, e]));
  const shown = new Set(lines.edgeGroups.map((g) => g.edgeId));
  const [min, max] = shape.boundingBox.bounds;
  return {
    vertices: Float32Array.from(mesh.vertices),
    normals: Float32Array.from(mesh.normals),
    triangles: Uint32Array.from(mesh.triangles),
    lines: Float32Array.from(lines.lines),
    faces: mesh.faceGroups.map(({ start, count, faceId }) => ({
      id: faceId, start, count, ...describeFace(faces.get(faceId), pointsOf(mesh, start, count)),
      edges: [...new Set(faces.get(faceId).edges.map((e) => e.hashCode))].filter((id) => shown.has(id)),
      outline: outlineIds(faces.get(faceId)).filter((id) => shown.has(id)),
      openings: openingIds(faces.get(faceId)),
    })),
    edges: lines.edgeGroups.map(({ start, count, edgeId }) => ({
      id: edgeId, start, count, length: tidy(edges.get(edgeId).length),
    })),
    min: min.map(tidy),
    max: max.map(tidy),
    volume: cad.measureVolume(shape), // mm³
  };
}

/**
 * The same for a real part, much faster: picture is that of the same part at the middle of the room, and
 * only its places change. A ring gear takes a second to describe, and an actuator has many gears.
 */
export function describeAt(picture, shape, place) {
  const ids = shape.faces.map((f) => f.hashCode); // in the same order as those of the first one
  const [min, max] = shape.boundingBox.bounds;
  const all = (list, by) => { const out = new Float32Array(list.length); for (let i = 0; i < list.length; i += 3) out.set(by(list.subarray(i, i + 3)), i); return out; };
  const [spot, way] = [(p) => spotOf(place, p), (v) => wayOf(place, v)];
  const vertices = all(picture.vertices, spot);
  const faces = picture.faces.map((face, i) => {
    const { kind, centre, normal, base, axis } = face;
    const now = { ...face, id: ids[picture.order[i]], edges: [], outline: [], openings: [], ...(centre && { centre: spot(centre), normal: way(normal) }), ...(base && { base: spot(base), axis: way(axis), rims: [] }) };
    if (kind === 'flat') {
      const frame = flatFrame(now.centre, now.normal);
      const flat = pointsOf({ vertices, triangles: picture.triangles }, face.start, face.count).map((p) => toFrame(frame, p));
      const limits = [0, 1].map((k) => [Math.min, Math.max].map((f) => f(...flat.map((p) => p[k]))));
      now.size = limits.map(([a, b]) => tidy(b - a));
      now.centre = fromFrame(frame, limits.map(([a, b]) => (a + b) / 2)); // the middle as it lies now
    }
    return now;
  });
  return { ...picture, order: undefined, vertices, normals: all(picture.normals, way), lines: all(picture.lines, spot), triangles: picture.triangles.slice(), faces, min: min.map(tidy), max: max.map(tidy) };
}

/** The picture that describeAt() starts from. */
export function describeOnce(cad, shape) {
  const ids = shape.faces.map((f) => f.hashCode);
  const picture = describe(cad, shape);
  return { ...picture, order: picture.faces.map((f) => ids.indexOf(f.id)) };
}

/**
 * Round walls have a seam where the surface begins and ends. The engine calls that an edge,
 * but it is no real one: nothing to round there, and tapping it would only confuse.
 * We know it because it belongs to one face only.
 */
function withoutSeams(shape, { lines, edgeGroups }) {
  const faces = new Map();
  for (const face of shape.faces) {
    for (const id of new Set(face.edges.map((e) => e.hashCode))) faces.set(id, (faces.get(id) ?? 0) + 1);
  }
  const kept = { lines: [], edgeGroups: [] };
  for (const { start, count, edgeId } of edgeGroups) {
    if (faces.get(edgeId) === 1) continue;
    kept.edgeGroups.push({ start: kept.lines.length / 3, count, edgeId });
    for (let i = 3 * start; i < 3 * (start + count); i++) kept.lines.push(lines[i]);
  }
  return kept;
}

/** The edges around the outside of a flat face, without the rims of its holes. */
const outlineIds = (face) => (face.geomType === 'PLANE' ? face.clone().outerWire().edges.map((e) => e.hashCode) : []);

/** The rims of the holes and pockets in a flat face: a list of edges for each. */
const openingIds = (face) => (face.geomType === 'PLANE' ? face.clone().innerWires().map((w) => w.edges.map((e) => e.hashCode)) : []);

function pointsOf({ vertices, triangles }, start, count) {
  const used = new Set(triangles.slice(start, start + count));
  return [...used].map((n) => vertices.slice(3 * n, 3 * n + 3));
}

/** Flat faces and full round ones can be pushed and pulled. Others can only be looked at. */
export function describeFace(face, points) {
  if (face.geomType === 'PLANE') {
    const normal = face.normalAt().toTuple().map(tidy);
    // The middle of the outline, not of the material: a new hole must not move it.
    const rough = flatFrame(points[0], normal);
    const flat = [...points.map((p) => toFrame(rough, p)), ...circleLimits(face, rough)];
    const [u, v] = [0, 1].map((i) => flat.map((p) => p[i]));
    const [u0, u1, v0, v1] = [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)];
    const origin = fromFrame(rough, [(u0 + u1) / 2, (v0 + v1) / 2]).map((x) => Math.round(x * 100) / 100);
    // Rounding may lift the middle off the face: put it back.
    const centre = add(origin, rough.normal, dot(sub(points[0], origin), rough.normal));
    return { kind: 'flat', centre, normal: rough.normal, size: [tidy(u1 - u0), tidy(v1 - v0)] };
  }
  const round = face.geomType === 'CYLINDRE' && describeRound(face);
  return round || { kind: 'other' };
}

/** The triangles cut the corners of circles a little. Their outermost points, exactly. */
function circleLimits(face, frame) {
  return face.edges.filter((e) => e.geomType === 'CIRCLE' && e.isClosed).flatMap((e) => {
    const [a, b] = [0, 0.5].map((t) => toFrame(frame, e.pointAt(t).toTuple()));
    const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const r = Math.hypot(a[0] - b[0], a[1] - b[1]) / 2;
    return [[x - r, y], [x + r, y], [x, y - r], [x, y + r]];
  });
}

function describeRound(face) {
  const at = (u, v) => face.pointOnSurface(u, v).toTuple();
  if (length(sub(at(0, 0), at(1, 0))) > 1e-3) return null; // not all the way round
  // Opposite points on the rim: the axis runs through their middle.
  const [a, b] = [at(0, 0), at(0.5, 0)];
  const base = add(a, b).map((v) => v / 2);
  const height = length(sub(at(0, 1), a));
  const spot = face.pointOnSurface(0.25, 0.5);
  const normal = unit(face.normalAt(spot).toTuple());
  const centre = spot.toTuple();
  return {
    kind: 'round', centre, normal, base, height,
    axis: unit(sub(at(0, 1), a)),
    rims: face.edges.map((e) => e.hashCode), // easier to hit with a finger than the wall itself
    diameter: tidy(length(sub(a, b))),
    hole: dot(normal, sub(centre, base)) < 0, // its surface looks inward
  };
}

/** A real part without a maker's picture is drawn with its fit shape: the colour of each face. */
export function faceColors(card, { vertices, triangles, faces }, place) {
  return faces.map(({ start, count }) => {
    // The middle of the largest triangle lies on the face, and not at a border.
    let best = { area: -1 };
    for (let t = start; t < start + count; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => vertices.slice(3 * triangles[t + k], 3 * triangles[t + k] + 3));
      const area = length(cross(sub(b, a), sub(c, a)));
      if (area > best.area) best = { area, middle: [0, 1, 2].map((i) => (a[i] + b[i] + c[i]) / 3) };
    }
    return colorAt(card, spotIn(place, best.middle));
  });
}
