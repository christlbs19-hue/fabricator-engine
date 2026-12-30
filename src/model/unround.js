// unround.js — takes rounded and bevelled edges off a part for a moment, and puts them back.
//
// WHY: the CAD engine can't tilt a wall that has a rounded edge. So "Slope walls" squares
// those edges off, tilts the wall, and rounds the edges again with the same size.
//
// Such an edge is a long narrow face (a "blend") between two flat faces, a and b:
//
//        a ───────•  v   The missing piece is the corner a–v–b. We fill it with a bar
//                 │      whose section is a, v, b and the point across from v. The bar
//                 • b    reaches as far as the faces at its two ends.
//
// A round edge at the end of a cylinder is the same thing, turned around the middle line.
//
// Nothing here is certain for every shape. So squareOff() checks itself: rounding its
// result again must give exactly the volume we started with.

import { add, cross, dot, length, sub, unit } from './vec.js';

const CLOSE = 1e-3; // mm
const middleOf = (edge) => edge.pointAt(0.5).toTuple();

/** A flat face as { n, d }: all points p with n · p = d. n points out of the part. */
function planeOf(face) {
  const n = face.normalAt().toTuple();
  return { n, d: dot(n, face.pointOnSurface(0.5, 0.5).toTuple()) };
}

/** The one point that lies on three planes, or null. */
function meet(p, q, r) {
  const size = dot(p.n, cross(q.n, r.n));
  if (Math.abs(size) < 1e-6) return null;
  const sum = add(add(cross(q.n, r.n).map((v) => v * p.d), cross(r.n, p.n), q.d), cross(p.n, q.n), r.d);
  return sum.map((v) => v / size);
}

/** The point of plane p on the line from a point along a direction. */
const along = (from, direction, p) => add(from, direction, (p.d - dot(p.n, from)) / dot(p.n, direction));

/** Where does a wall go when it is tilted? It keeps its line at height level. */
export function tilt({ n, d }, angle, level) {
  const flat = Math.hypot(n[0], n[1]);
  const out = [n[0] / flat, n[1] / flat, 0];
  const far = (d - n[2] * level) / flat;
  const a = (angle * Math.PI) / 180;
  return { n: [out[0] * Math.cos(a), out[1] * Math.cos(a), Math.sin(a)], d: far * Math.cos(a) + level * Math.sin(a) };
}

/** Middle and radius of a full circle. */
export function circleOf(edge) {
  const points = [0, 0.25, 0.5, 0.75].map((t) => edge.pointAt(t).toTuple());
  const middle = points.reduce((sum, p) => add(sum, p, 0.25), [0, 0, 0]);
  return { middle, radius: length(sub(points[0], middle)) };
}

// ---- Finding blends ------------------------------------------------------------------

/** Faces with their flat plane, if any, and which face is on the other side of each edge. */
function lookAt(cad, shape) {
  const faces = shape.faces.map((face) => ({
    face, id: face.hashCode, type: face.geomType, edges: face.edges,
    plane: face.geomType === 'PLANE' ? planeOf(face) : null, area: cad.measureArea(face),
  }));
  const owners = new Map();
  for (const f of faces) for (const e of f.edges) owners.set(e.hashCode, [...(owners.get(e.hashCode) ?? []), f]);
  for (const f of faces) {
    f.sides = f.edges.map((edge) => ({ edge, face: owners.get(edge.hashCode).find((g) => g !== f) })).filter((s) => s.face);
  }
  return faces;
}

/** A straight blend between two flat faces, or null. */
function straightBlend(f, isWall) {
  const long = f.sides.filter(({ edge, face }) => edge.geomType === 'LINE' && face.plane);
  let best = null;
  for (const [i, one] of long.entries()) {
    for (const two of long.slice(i + 1)) {
      const [a, b] = [one.face, two.face];
      const direction = cross(a.plane.n, b.plane.n);
      if (a === b || length(direction) < 0.02) continue;
      const u = unit(direction);
      const isAlong = ({ edge }) => length(cross(unit(sub(edge.endPoint.toTuple(), edge.startPoint.toTuple())), u)) < 1e-4;
      if (!isAlong(one) || !isAlong(two)) continue;
      const pa = middleOf(one.edge);
      const across = { n: u, d: dot(u, pa) };
      const pb = along(middleOf(two.edge), u, across);
      const v = meet(a.plane, b.plane, across);
      const [toA, toB] = [length(sub(pa, v)), length(sub(pb, v))];
      if (Math.abs(toA - toB) > CLOSE || toA < CLOSE) continue;
      const width = length(sub(pa, pb));
      if (best && best.width <= width) continue;
      // A bevel is smaller than its neighbours. Otherwise it is just one side of, say, a hexagon.
      if (f.plane && [a, b].some((g) => f.area > 0.9 * g.area)) continue;
      if (f.plane && isWall.has(f.id) && !(isWall.has(a.id) && isWall.has(b.id))) continue;
      const outward = f.plane ? f.plane.n : f.face.normalAt(f.face.pointOnSurface(0.5, 0.5)).toTuple();
      // From the distance to the corner follows the radius.
      const turn = Math.acos(Math.max(-1, Math.min(1, dot(a.plane.n, b.plane.n))));
      best = {
        f, a, b, u, pa, pb, v, width, long: [one.edge, two.edge],
        convex: dot(outward, sub(v, pa)) > 0,
        style: f.plane ? 'bevel' : 'round',
        size: f.plane ? toA : toA / Math.tan(turn / 2),
      };
    }
  }
  return best;
}

/** A blend all around the end of an upright cylinder, or null. */
function rimBlend(f) {
  if (!['TORUS', 'CONE'].includes(f.type)) return null;
  const round = f.sides.filter(({ edge }) => edge.geomType === 'CIRCLE' && edge.isClosed);
  const flat = round.find(({ face }) => face.plane && Math.abs(face.plane.n[2]) > 0.9999);
  const wall = round.find(({ face }) => face.type === 'CYLINDRE');
  if (!flat || !wall) return null;
  const middle = circleOf(wall.edge).middle;
  const [onFlat, onWall] = [flat, wall].map(({ edge }) => {
    const p = edge.pointAt(0).toTuple();
    return [Math.hypot(p[0] - middle[0], p[1] - middle[1]), p[2]];
  });
  const [sizeR, sizeZ] = [Math.abs(onWall[0] - onFlat[0]), Math.abs(onWall[1] - onFlat[1])];
  if (Math.abs(sizeR - sizeZ) > CLOSE || sizeR < CLOSE) return null;
  return {
    f, a: flat.face, b: wall.face, rim: { middle, onFlat, onWall, radius: onWall[0], z: onFlat[1] },
    convex: onWall[0] > onFlat[0], style: f.type === 'CONE' ? 'bevel' : 'round', size: sizeR,
  };
}

/**
 * All blends that touch these walls, and the blends those run into. A bevel can't always be
 * told from a wall that is meant to be slanted, so the caller may also try without them.
 */
function blendsAround(faces, walls, bevels) {
  const isWall = new Set(walls.map((w) => w.hashCode));
  const found = faces.filter((f) => f.type === 'CYLINDRE' || (bevels && f.plane)).map((f) => straightBlend(f, isWall))
    .concat(faces.map(rimBlend)).filter((b) => b && (bevels || b.style === 'round'))
    .sort((p, q) => (p.width ?? 0) - (q.width ?? 0));
  const blends = new Map();
  // Narrow ones first: the wide face between two bevels is a normal face.
  for (const b of found) if (b.style === 'round' || (!blends.has(b.a.id) && !blends.has(b.b.id))) blends.set(b.f.id, b);
  const isCorner = (f) => !blends.has(f.id) && f.sides.filter(({ face }) => blends.has(face.id)).length >= 2
    && (!f.plane || (bevels && f.sides.every(({ face }) => blends.has(face.id)) && f.sides.length <= 4 && !isWall.has(f.id)));
  const corners = new Set(faces.filter((f) => isCorner(f)));

  const chosen = new Set([...blends.values()].filter(({ a, b }) => isWall.has(a.id) || isWall.has(b.id)));
  for (const b of chosen) { // a Set also visits what is added on the way
    for (const { face } of b.f.sides) {
      const near = corners.has(face) ? face.sides.map((s) => s.face) : [face];
      for (const g of near) if (blends.has(g.id)) chosen.add(blends.get(g.id));
    }
  }
  return { blends, corners, chosen: [...chosen] };
}

/** The flat faces that the squared-off edge runs into at its two ends. */
function findEnds(blend, { blends, corners }) {
  const { f, a, b, u, long } = blend;
  const others = (g) => {
    const near = corners.has(g) ? g.sides.map((s) => blends.get(s.face.id)).filter(Boolean) : [blends.get(g.id)].filter(Boolean);
    if (!near.length) return g.plane ? [g] : [];
    return near.flatMap((x) => [x.a, x.b]).filter((s) => s.plane && s !== a && s !== b);
  };
  const reach = long.flatMap((e) => [e.startPoint, e.endPoint]).map((p) => dot(u, p.toTuple()));
  const half = (Math.min(...reach) + Math.max(...reach)) / 2;
  return [-1, 1].map((side) => {
    const here = f.sides.filter(({ edge }) => !long.includes(edge) && (dot(u, middleOf(edge)) - half) * side > 0);
    const face = here.flatMap((s) => others(s.face)).find((g) => Math.abs(dot(g.plane.n, u)) > 0.02);
    const far = side < 0 ? Math.min(...reach) : Math.max(...reach);
    return face ?? { plane: { n: u, d: far } }; // ends at something round: just stop there
  });
}

// ---- Off and on again ------------------------------------------------------------------

function filling(cad, blend, deep) {
  if (blend.rim) {
    const { middle, onFlat, onWall, radius, z } = blend.rim;
    const across = [onFlat[0] + onWall[0] - radius, onFlat[1] + onWall[1] - z];
    const [first, ...rest] = [onFlat, [radius, z], onWall, across];
    const pen = rest.reduce((p, q) => p.lineTo(q), cad.draw(first));
    return pen.close().sketchOnPlane('XZ').revolve([0, 0, 1]).translate([middle[0], middle[1], 0]);
  }
  const { pa, pb, v, u, ends } = blend;
  const half = add(pa, pb).map((c) => c / 2);
  const section = [pa, v, pb, ...(deep ? [add(half, sub(half, v), deep)] : [])];
  const [one, two] = ends.map(({ plane }) => section.map((p) => along(p, u, plane)));
  const sides = section.map((_, i) => [one[i], one[(i + 1) % section.length], two[(i + 1) % section.length], two[i]]);
  return cad.makeSolid([one, two, ...sides].map((points) => cad.makePolygon(points)));
}

/** Rounds and bevels edges again. moved(face) gives the plane of a face, tilted or not. */
export function roundAgain(cad, shape, { blends, order }, moved, movedRadius = (rim) => rim.radius) {
  const spots = blends.map((blend) => {
    if (blend.rim) return { ...blend, radius: movedRadius(blend.rim) };
    const ends = blend.ends.map((e) => meet(moved(blend.a), moved(blend.b), moved(e)));
    if (!ends.every(Boolean)) throw new Error('the edge is gone');
    return { ...blend, from: ends[0], to: ends[1] };
  });
  const isOn = (edge, { rim, radius, from, to }) => {
    if (rim) {
      if (edge.geomType !== 'CIRCLE' || !edge.isClosed) return false;
      const p = edge.pointAt(0).toTuple();
      return Math.abs(p[2] - rim.z) < CLOSE && Math.abs(Math.hypot(p[0] - rim.middle[0], p[1] - rim.middle[1]) - radius) < 0.01;
    }
    if (edge.geomType !== 'LINE') return false;
    const u = unit(sub(to, from));
    const far = (p) => length(cross(sub(p, from), u));
    const at = dot(sub(middleOf(edge), from), u);
    return at > 0 && at < length(sub(to, from)) && [edge.startPoint, edge.endPoint].every((p) => far(p.toTuple()) < 0.01);
  };
  let result = shape;
  for (const style of order) {
    const tool = { bevel: 'chamfer', round: 'fillet' }[style];
    const mine = spots.filter((s) => s.style === style);
    if (!mine.length) continue;
    const seen = new Set();
    const sizeOf = new Map();
    for (const edge of result.edges) {
      const spot = mine.find((s) => isOn(edge, s));
      if (!spot) continue;
      seen.add(spot);
      sizeOf.set(edge.hashCode, spot.size);
    }
    if (seen.size !== mine.length) throw new Error('the edge is gone');
    result = result[tool]((edge) => sizeOf.get(edge.hashCode) ?? null);
  }
  return result;
}

/**
 * Returns { shape, walls, blends, order } without the blends around these walls: walls are the
 * same faces on the new shape. Null if there are none, or if it doesn't work here.
 */
export function squareOff(cad, tidy, shape, walls, bevels) {
  try {
    const faces = lookAt(cad, shape);
    const around = blendsAround(faces, walls, bevels);
    const { chosen } = around;
    if (!chosen.length) return null;
    // Without bevels around, the first try (with bevels) was exactly the same.
    if (!bevels && blendsAround(faces, walls, true).chosen.every((b) => b.style === 'round')) return null;
    for (const blend of chosen) if (!blend.rim) blend.ends = findEnds(blend, around);
    const square = [1, 0.3, 0].reduce((done, deep) => done ?? fillAndCheck(cad, tidy, shape, chosen, deep), null);
    if (!square) return null;
    const blended = new Set(chosen.map((b) => b.f.id));
    const known = walls.filter((w) => !blended.has(w.hashCode));
    const found = known.map((w) => sameFace(square.shape, w));
    return found.length && found.every(Boolean) ? { ...square, walls: found } : null;
  } catch {
    return null;
  }
}

/**
 * deep: how far the bars reach further into the part. Corners need that, thin walls can't
 * have it. order: was the part rounded or bevelled first? It matters where the two meet.
 */
function fillAndCheck(cad, tidy, shape, blends, deep) {
  let square = shape;
  try {
    for (const blend of blends) square = square[blend.convex ? 'fuse' : 'cut'](filling(cad, blend, deep), { simplify: false });
    square = tidy(cad, square);
  } catch {
    return null;
  }
  const was = cad.measureVolume(shape);
  const mixed = new Set(blends.map((b) => b.style)).size > 1;
  for (const order of [['bevel', 'round'], ['round', 'bevel']].slice(0, mixed ? 2 : 1)) {
    const result = { shape: square, blends, order };
    try {
      const again = roundAgain(cad, square, result, (f) => f.plane);
      if (Math.abs(was - cad.measureVolume(again)) < 1e-4 * was) return result;
    } catch { /* try the other order */ }
  }
  return null;
}

/** The face of shape that lies on the same surface and covers the middle of this one. */
function sameFace(shape, wall) {
  const p = wall.pointOnSurface(0.5, 0.5).toTuple();
  const n = wall.normalAt(p).toTuple();
  return shape.faces.filter((f) => f.geomType === wall.geomType)
    .map((face) => {
      if (wall.geomType === 'PLANE') {
        const plane = planeOf(face);
        if (Math.abs(dot(plane.n, p) - plane.d) > CLOSE || dot(plane.n, n) < 0.9999) return null;
      }
      const [min, max] = face.boundingBox.bounds;
      const outside = Math.max(...p.map((v, i) => Math.max(min[i] - v, v - max[i])));
      return outside < 0.01 ? { face, size: length(sub(max, min)) } : null;
    }).filter(Boolean).sort((a, b) => a.size - b.size)[0]?.face;
}
