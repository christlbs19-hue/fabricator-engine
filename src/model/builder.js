// builder.js — short words for building with the modeler from code: plates, round parts, real parts
// put on each other. Used by "Make an actuator" (actuatorKits.js) and by the tests.

import { partOf } from '../library/catalogue.js';
import { HERE, putOn, spotOf, wayOf } from '../library/place.js';
import { recordOf } from '../machine/record.js';

const FLAT = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], normal: [0, 0, 1] };
/** Drawing on an upright face: x stays x, up is up, and "out" looks to −y. */
export const FRONT = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 0, 1], normal: [0, -1, 0] };

export class Builder {
  /** m: a Modeler to build in. */
  constructor(m) { this.m = m; }
  name(id, name) { this.m.commit({ type: 'rename', part: id, name }); return id; }
  box(id) { return this.m.describe(this.m.part(id)); }
  /** A plate or block; frame: where to draw it. Holes: [x, y, d]. */
  plate(w, d, h, { at = [0, 0, 0], holes = [], frame = FLAT, outline } = {}) {
    const face = { ...frame, origin: [0, 1, 2].map((i) => frame.origin[i] + at[i]) };
    const shape = outline ? { kind: 'outline', points: outline } : { kind: 'rectangle', x: 0, y: 0, width: w, height: d, angle: 0 };
    const { parts: [id] } = this.m.commit({ type: 'extrude', frame: face, shapes: [shape], distance: h });
    this.drill(id, holes, { ...face, origin: face.origin.map((v, i) => v + face.normal[i] * h) });
    return id;
  }
  round(d, h, at = [0, 0, 0], frame = FLAT, holes = []) {
    const face = { ...frame, origin: [0, 1, 2].map((i) => frame.origin[i] + at[i]) };
    const [id] = this.m.commit({ type: 'extrude', frame: face, shapes: [{ kind: 'circle', x: 0, y: 0, diameter: d }], distance: h }).parts;
    this.drill(id, holes, { ...face, origin: face.origin.map((v, i) => v + face.normal[i] * h) });
    return id;
  }
  /** Round holes, all in one go. depth: into the part, or nothing for all the way through. */
  drill(id, holes, frame, depth = null) {
    if (holes.length) this.m.commit({ type: 'extrude', part: id, frame, shapes: holes.map(([x, y, diameter]) => ({ kind: 'circle', x, y, diameter })), distance: depth === null ? 0 : -depth, through: depth === null });
  }
  real(id, place = HERE) { return this.m.commit({ type: 'real', real: id, place }).parts[0]; }
  /** Put a real part on a point with its way number "put" (or its name). */
  on(id, goal, put = 0, move = {}) {
    const { puts } = partOf(id);
    return this.real(id, putOn(typeof put === 'number' ? puts[put] : puts.find((p) => p.name === put), goal, move));
  }
  /** The end of the shaft of a motor that is already there: something to put a wheel or arm on. */
  shaftOf(id, other = false) {
    const { real, place } = this.m.part(id);
    const { moves } = partOf(real);
    const { at, axis } = other ? moves.also : moves;
    return { point: spotOf(place, at), normal: wayOf(place, axis) };
  }
  room(parts, more = {}) { this.m.commit({ type: 'room', parts, space: 0.2, screws: 'through', wires: true, ...more }); }
  record() { return recordOf(this.m.parts.map((p) => ({ id: p.id, name: p.name, holds: p.holds, ...this.m.describe(p) }))); }
}
