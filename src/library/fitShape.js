// fitShape.js — turns the simple solids of a real part into an exact shape for the CAD engine,
// and says what "making room" for it takes away from your own parts.

import { cut, join } from '../model/combine.js';
import { add, unit } from '../model/vec.js';
import { solidsOf } from './catalogue.js';
import { SCREWS } from './mechanics.js';
import { axisAngle } from './place.js';
import { distanceTo, grown, rod, volumeOf } from './solids.js';

const MOST_KEPT = 60;
const kept = new Map(); // part id → its shape in its own directions

function solidShape(cad, solid) {
  if (solid.kind === 'box') return cad.makeBox(solid.min, solid.max);
  if (solid.kind === 'ball') return cad.makeSphere(solid.d / 2).translate(...solid.at);
  if (solid.kind === 'rod') {
    const whole = cad.makeCylinder(solid.d / 2, solid.length, solid.from, unit(solid.axis));
    return solid.bore ? whole.cut(cad.makeCylinder(solid.bore / 2, solid.length, solid.from, unit(solid.axis))) : whole;
  }
  if (solid.kind === 'ring') return cad.makeCylinder(solid.d / 2, solid.length, [0, 0, solid.from], [0, 0, 1]).cut(solidShape(cad, { ...solid, kind: 'prism', bore: 0 }));
  if (solid.smooth) { // real round corners instead of the short straight sides of its outline
    // The engine can't start a circle that has no straight side at all
    const [whole, less] = solid.smooth.map(([wide, deep, r]) => cad.drawRoundedRectangle(wide, deep, Math.min(r, 0.4999 * Math.max(wide, deep))).sketchOnPlane('XY', solid.from).extrude(solid.length));
    return less ? whole.cut(less) : whole;
  }
  const [first, ...others] = solid.outline;
  const pen = others.reduce((p, point) => p.lineTo(point), cad.draw(first));
  const whole = pen.close().sketchOnPlane('XY', solid.from).extrude(solid.length);
  return solid.bore ? whole.cut(cad.makeCylinder(solid.bore / 2, solid.length, [0, 0, solid.from], [0, 0, 1])) : whole;
}

/** Everything that is open in the part: screw holes and holes for shafts. */
const openings = ({ holes, bores }) => [...holes, ...bores].flatMap((hole) => {
  const inward = hole.dir.map((v) => -v);
  const own = rod(add(hole.at, hole.dir, 0.05), inward, hole.d, hole.length + 0.1);
  return hole.sunk ? [own, rod(add(hole.at, hole.dir, hole.sunk.length + 0.05), inward, hole.sunk.d, hole.sunk.length + 0.05)] : [own];
});

function make(cad, part) {
  const [first, ...others] = solidsOf(part).map((s) => solidShape(cad, s));
  const whole = others.reduce((all, s) => join(cad, all, s), first);
  return openings(part).reduce((left, s) => cut(cad, left, solidShape(cad, s)), whole);
}

/** The shape of a real part at its place. A new one each time, because the engine uses shapes up. */
export function fitShape(cad, part, place) {
  if (!kept.has(part.id)) {
    kept.set(part.id, make(cad, part));
    if (kept.size > MOST_KEPT) {
      const [oldest, shape] = kept.entries().next().value;
      shape.delete();
      kept.delete(oldest);
    }
  }
  return atPlace(kept.get(part.id).clone(), place);
}

/** A shape that was made anywhere, moved as a whole to its place. Uses the shape up. */
export function atPlace(shape, place) {
  const { axis, angle } = axisAngle(place);
  return (angle ? shape.rotate(angle, [0, 0, 0], axis) : shape).translate(...place.at);
}

/** Which colour a spot on the part has: that of the solid it lies on. p in the part's own directions. */
export function colorAt(part, p) {
  let best = null;
  for (const solid of solidsOf(part)) {
    const far = Math.abs(distanceTo(solid, p));
    if (!best || far < best.far - 1e-3) best = { far, color: solid.color };
  }
  return best.color ?? '#9aa3ae';
}

const REACH = 20; // mm: how deep a screw hole goes through what lies behind
const BITES = 12;

/**
 * What has to go to make room, in the part's own directions: [{ solid, of }].
 * of: the solid it makes room for, if it is just that one with some air around it.
 * space: air on all sides. screws: 'through', 'bite' (the screw cuts its own thread) or 'none'.
 */
export function roomFor(part, { space, screws, wires = true }) {
  if (part.screw) {
    const { size, length } = part.screw;
    const { free, bite, head, high } = SCREWS[size];
    const top = rod([0, 0, length], [0, 0, 1], head, high);
    return [{ solid: rod([0, 0, 0], [0, 0, 1], screws === 'bite' ? bite : free, length) }, { solid: grown(top, space), of: top }];
  }
  const holes = screws === 'none' ? [] : part.holes.flatMap(({ at, dir, length, screw, tapped }) => {
    const { free, bite } = SCREWS[screw];
    const head = rod(at, dir, free, REACH); // the screw comes from here
    if (tapped) return [head];
    const behind = add(at, dir, -length);
    return [head, rod(behind, dir.map((v) => -v), screws === 'bite' ? bite : free, screws === 'bite' ? BITES : REACH)];
  });
  // Where its own solids overlap or lie inside another one, once is enough.
  const body = solidsOf(part).map((s) => ({ ...s, bore: 0 })).sort((a, b) => volumeOf(b) - volumeOf(a));
  return [...body.map((of) => ({ solid: grown(of, space), of })), ...[...(wires ? part.passage ?? [] : []), ...holes].map((solid) => ({ solid }))];
}

/** A solid as a shape, at the part's place. */
export const placedSolid = (cad, solid, place) => atPlace(solidShape(cad, solid), place);
