// builder.js — short words for building machines with the real modeller, step by step like a person would.

import { HERE } from '../../src/library/place.js';
import { Builder as Plain, FRONT } from '../../tests/machineHelp.js';

export { FRONT };
/** Drawing on an upright face that looks to +y or to +x. x of the drawing: −x or +y of the room, y: up. */
export const BACK = { origin: [0, 0, 0], x: [-1, 0, 0], y: [0, 0, 1], normal: [0, 1, 0] };
export const SIDE = { origin: [0, 0, 0], x: [0, 1, 0], y: [0, 0, 1], normal: [1, 0, 0] };
export const UP = { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], normal: [0, 0, 1] };

export class Builder extends Plain {
  /** Give a part its name. */
  name(id, name) { this.m.part(id).name = name; return id; }

  /** Any drawing pulled up. at: a corner or middle in the room, frame: which way it looks. */
  pull(shapes, height, { at = [0, 0, 0], frame = UP, part } = {}) {
    const { parts } = this.m.commit({ type: 'extrude', ...(part && { part }), frame: { ...frame, origin: at }, shapes, distance: height });
    return parts?.[0] ?? part;
  }
  /** Drill or cut right through a part. at: where the drawing lies, on the surface of the part. */
  cut(part, shapes, at, frame = UP) { this.m.commit({ type: 'extrude', part, frame: { ...frame, origin: at }, shapes, distance: 0, through: true }); return part; }

  /** Round the edges of a part that run along a direction. inside(point): only these. */
  soft(part, along, size, inside = () => true) {
    const edges = this.m.part(part).shape.edges.filter((e) => {
      if (e.geomType !== 'LINE') return false;
      const [a, b] = [e.startPoint.toTuple(), e.endPoint.toTuple()];
      const way = b.map((v, i) => v - a[i]);
      const long = Math.hypot(...way);
      return Math.abs(Math.abs(way.reduce((s, v, i) => s + v * along[i], 0)) - long) < 1e-3 && inside(a.map((v, i) => (v + b[i]) / 2));
    });
    this.m.commit({ type: 'edges', part, edges: edges.map((e) => e.hashCode), style: 'round', size });
    return part;
  }
  /** Hollow out a part from the face that looks this way and lies furthest out there. */
  hollow(part, way, thickness) {
    const faces = this.m.part(part).shape.faces.filter((f) => f.geomType === 'PLANE' && f.normalAt().toTuple().every((v, i) => Math.abs(v - way[i]) < 1e-3));
    const out = (f) => f.center.toTuple().reduce((s, v, i) => s + v * way[i], 0);
    this.m.commit({ type: 'shell', part, face: faces.sort((a, b) => out(b) - out(a))[0].hashCode, thickness });
    return part;
  }
  join(parts) { return this.m.commit({ type: 'join', parts }).parts?.[0] ?? parts[0]; }
  /** A real part at an exact place. x and z: which way its own right and up go. */
  put(id, at, x = [1, 0, 0], z = [0, 0, 1]) {
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return this.real(id, { ...HERE, at, x, y, z });
  }
  /** The thing the Model page opens. */
  text() { return this.m.save(); }
}

export const box = (w, h, x = 0, y = 0) => ({ kind: 'rectangle', x, y, width: w, height: h, angle: 0 });
export const ring = (d, x = 0, y = 0) => ({ kind: 'circle', x, y, diameter: d });
export const slot = (length, width, x = 0, y = 0, angle = 0) => ({ kind: 'slot', x, y, length, width, angle });
export const lines = (...points) => ({ kind: 'outline', points });
