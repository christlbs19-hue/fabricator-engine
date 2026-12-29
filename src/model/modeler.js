// modeler.js — the modelling itself: a list of parts, and steps that change it.
// No screen here, so tests can run it, and the page runs it in the background.
//
// Every step is a small plain object, for example
//   { type: 'push', part: 1, face: 123, distance: 5 }
// The same object can be tried (preview) and then done (commit).
//
// WHY millimetres here: STEP and STL files and all CAD people use mm.
// WHY clone() so often: Replicad destroys a shape when it moves or groups it, and Undo
// needs the old one.

import { describe, describeFace } from './describe.js';
import { add, flatFrame, length, sub } from './vec.js';

const MOST_UNDO = 40;
const SMALLEST = 0.01; // mm
const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const MIRRORS = { x: 'YZ', y: 'XZ', z: 'XY' };
const PLAIN_ERRORS = {
  edges: 'That size doesn’t fit on this edge. Try a smaller one.',
  push: 'This face can’t move that far.',
  extrude: 'This drawing can’t become a solid. Do its lines cross?',
};

/** An error with a message that is meant for the person, not for the programmer. */
export class ModelError extends Error {}

export class Modeler {
  constructor(cad) {
    this.cad = cad;
    this.parts = []; // { id, name, shape }. A list is never changed, only replaced
    this.past = [];
    this.future = [];
    this.nextId = 1;
    this.tried = null;
    this.shapes = new Set();
  }

  // ---- Trying, doing, undoing ---------------------------------------------

  /** What would this step give? Nothing changes yet. */
  preview(step) {
    const key = JSON.stringify(step);
    if (this.tried?.key !== key) {
      this.tried = null;
      this.tried = { key, ...this.run(step) };
      this.cleanUp();
    }
    return this.tried;
  }

  commit(step) {
    const { parts, select } = this.preview(step);
    this.replace(parts);
    return select;
  }

  replace(parts) {
    this.past.push(this.parts);
    if (this.past.length > MOST_UNDO) this.past.shift();
    this.future = [];
    this.parts = parts;
    this.tried = null;
    this.cleanUp();
  }

  undo() {
    if (!this.past.length) return;
    this.future.push(this.parts);
    this.parts = this.past.pop();
  }

  redo() {
    if (!this.future.length) return;
    this.past.push(this.parts);
    this.parts = this.future.pop();
  }

  /** The CAD engine keeps shapes until told otherwise. Drop those no list needs any more. */
  cleanUp() {
    const lists = [this.parts, ...this.past, ...this.future, this.tried?.parts ?? []];
    const needed = new Set(lists.flat().map((p) => p.shape));
    for (const shape of this.shapes) {
      if (needed.has(shape)) continue;
      shape.delete();
      this.shapes.delete(shape);
    }
  }

  run(step) {
    try {
      const { parts, select = null } = this[`do_${step.type}`](step);
      for (const { shape } of parts) this.shapes.add(shape);
      return { parts, select };
    } catch (error) {
      if (error instanceof ModelError) throw error;
      throw new ModelError(PLAIN_ERRORS[step.type] ?? 'That didn’t work. Try other values.', { cause: error });
    }
  }

  // ---- Helpers ----------------------------------------------------------------

  part(id) {
    const part = this.parts.find((p) => p.id === id);
    if (!part) throw new ModelError('That part is gone.');
    return part;
  }

  newPart(shape, kind) {
    return { id: this.nextId++, name: `${kind} ${this.nextId - 1}`, shape };
  }

  /** Puts new shapes in place of a part. If it fell into pieces, each becomes a part. */
  swap(part, result, parts = this.parts) {
    const pieces = this.solidsOf(result);
    if (!pieces.length) throw new ModelError('Nothing would be left of this part.');
    for (const piece of pieces) {
      if (!(Math.abs(this.cad.measureVolume(piece)) > 1e-6)) throw new Error('empty result');
    }
    const [first, ...others] = pieces;
    const replaced = [{ ...part, shape: first }, ...others.map((s) => this.newPart(s, 'Part'))];
    return parts.flatMap((p) => (p.id === part.id ? replaced : [p]));
  }

  faceOf(part, id) {
    const face = part.shape.faces.find((f) => f.hashCode === id);
    if (!face) throw new ModelError('That face is gone.');
    const mesh = face.mesh({ tolerance: 0.05, angularTolerance: 0.2 });
    const points = Array.from({ length: mesh.vertices.length / 3 }, (_, n) => mesh.vertices.slice(3 * n, 3 * n + 3));
    return { face, info: describeFace(face, points) };
  }

  solidsOf(shape) {
    return shape instanceof this.cad.Solid ? [shape] : shape.solids;
  }

  // ---- The steps -----------------------------------------------------------------

  do_box({ width, depth, height, x = 0, y = 0 }) {
    positive(width, depth, height);
    const shape = this.cad.makeBox([x - width / 2, y - depth / 2, 0], [x + width / 2, y + depth / 2, height]);
    return this.added(shape, 'Box');
  }

  do_cylinder({ diameter, height, x = 0, y = 0 }) {
    positive(diameter, height);
    return this.added(this.cad.makeCylinder(diameter / 2, height, [x, y, 0], [0, 0, 1]), 'Cylinder');
  }

  added(shape, kind) {
    const part = this.newPart(shape, kind);
    return { parts: [...this.parts, part], select: { parts: [part.id] } };
  }

  /** Move a flat face straight out or in, or change the size of a round hole or post. */
  do_push({ part: id, face: faceId, distance }) {
    if (Math.abs(distance) < SMALLEST) return { parts: this.parts };
    const part = this.part(id);
    const { face, info } = this.faceOf(part, faceId);
    let result;
    let find;
    if (info.kind === 'flat') {
      const move = new this.cad.Vector(info.normal.map((v) => v * distance));
      const slab = this.cad.basicFaceExtrusion(face.clone(), move);
      result = distance > 0 ? part.shape.fuse(slab) : part.shape.cut(slab);
      const goal = add(info.centre, info.normal, distance);
      find = (f) => f.kind === 'flat' && length(sub(f.normal, info.normal)) < 1e-3 && length(sub(f.centre, goal));
    } else if (info.kind === 'round') {
      const before = info.diameter / 2;
      const after = info.hole ? before - distance : before + distance;
      if (after < 0.1) throw new ModelError('That would be smaller than 0.2 mm.');
      const rod = (r) => this.cad.makeCylinder(r, info.height, info.base, info.axis);
      const ring = rod(Math.max(before, after)).cut(rod(Math.min(before, after)));
      result = (after > before) === info.hole ? part.shape.cut(ring) : part.shape.fuse(ring);
      find = (f) => f.kind === 'round' && Math.abs(f.diameter / 2 - after) < 1e-3 && length(sub(f.base, info.base));
    } else {
      throw new ModelError('Only flat faces and round holes or posts can be pushed.');
    }
    const parts = this.swap(part, result);
    return { parts, select: this.sameFace(parts.find((p) => p.id === id), find) };
  }

  /** Finds the moved face again, so you can keep pulling. score() gives a distance or false. */
  sameFace(part, score) {
    let best = null;
    for (const face of part.shape.faces) {
      const { info } = this.faceOf(part, face.hashCode);
      const far = score(info);
      if (far !== false && (!best || far < best.far)) best = { far, id: face.hashCode };
    }
    return best && best.far < 50 ? { part: part.id, face: best.id } : null;
  }

  /** Round or bevel edges. */
  do_edges({ part: id, edges, style, size }) {
    if (size < SMALLEST) return { parts: this.parts };
    const part = this.part(id);
    const chosen = part.shape.edges.filter((e) => edges.includes(e.hashCode));
    if (chosen.length !== edges.length) throw new ModelError('That edge is gone.');
    const how = { filter: new this.cad.EdgeFinder().inList(chosen), radius: size };
    const result = style === 'round' ? part.shape.fillet(how) : part.shape.chamfer(how);
    // With sizes that don't fit, the engine sometimes returns nonsense instead of an error.
    const [was, now] = [part.shape, result].map((s) => this.cad.measureVolume(s));
    if (!(now > 0.02 * was && now < 2 * was)) throw new Error('nonsense result');
    return { parts: this.swap(part, result) };
  }

  /**
   * Give drawings a thickness. frame: where they were drawn (see vec.js).
   * On a part: distance > 0 adds material, < 0 cuts, through cuts all the way.
   */
  do_extrude({ frame, part: id = null, shapes, distance, through = false }) {
    if (!shapes.length) throw new ModelError('Draw something first.');
    const target = id === null ? null : this.part(id);
    let depth = distance;
    if (through) {
      const [min, max] = target.shape.boundingBox.bounds;
      depth = -(length(sub(max, min)) + 1);
    }
    if (Math.abs(depth) < SMALLEST) return { parts: this.parts };
    const solids = shapes.map((s) => this.sketch(s, frame).extrude(depth));
    const tool = solids.reduce((all, s) => all.fuse(s));
    if (!target) {
      const made = this.solidsOf(tool).map((s) => this.newPart(s, 'Part'));
      return { parts: [...this.parts, ...made], select: { parts: made.map((p) => p.id) } };
    }
    return { parts: this.swap(target, depth > 0 ? target.shape.fuse(tool) : target.shape.cut(tool)) };
  }

  sketch(shape, { origin, x, normal }) {
    const plane = new this.cad.Plane(origin, x, normal);
    return drawing(this.cad, shape).sketchOnPlane(plane);
  }

  do_move({ parts, x, y, z, copy = false }) {
    return this.changed(parts, copy, (shape) => shape.translate(x, y, z));
  }

  do_rotate({ parts, axis, angle }) {
    const centre = this.centreOf(parts);
    return this.changed(parts, false, (shape) => shape.rotate(angle, centre, AXES[axis]));
  }

  do_mirror({ parts, axis, at, copy }) {
    return this.changed(parts, copy, (shape) => shape.mirror(MIRRORS[axis], AXES[axis].map((v) => v * at)));
  }

  changed(ids, copy, change) {
    const chosen = ids.map((id) => this.part(id));
    const next = new Map(chosen.map((p) => [p.id, change(p.shape.clone())]));
    if (copy) {
      const made = chosen.map((p) => this.newPart(next.get(p.id), 'Copy'));
      return { parts: [...this.parts, ...made], select: { parts: made.map((p) => p.id) } };
    }
    return {
      parts: this.parts.map((p) => (next.has(p.id) ? { ...p, shape: next.get(p.id) } : p)),
      select: { parts: ids },
    };
  }

  centreOf(ids) {
    const boxes = ids.map((id) => this.part(id).shape.boundingBox.bounds);
    return [0, 1, 2].map((i) =>
      (Math.min(...boxes.map((b) => b[0][i])) + Math.max(...boxes.map((b) => b[1][i]))) / 2);
  }

  do_join({ parts }) {
    const [first, ...others] = parts.map((id) => this.part(id));
    if (!others.length) throw new ModelError('Choose at least two parts.');
    const result = others.reduce((all, p) => all.fuse(p.shape), first.shape);
    if (this.solidsOf(result).length > 1) throw new ModelError('These parts don’t touch each other.');
    const rest = this.parts.filter((p) => !others.includes(p));
    return { parts: this.swap(first, result, rest), select: { parts: [first.id] } };
  }

  /** The first part stays; the others are cut out of it and disappear. */
  do_cut({ parts }) {
    const [first, ...others] = parts.map((id) => this.part(id));
    if (!others.length) throw new ModelError('Choose at least two parts.');
    const result = others.reduce((left, p) => left.cut(p.shape), first.shape);
    const rest = this.parts.filter((p) => !others.includes(p));
    return { parts: this.swap(first, result, rest), select: { parts: [first.id] } };
  }

  do_delete({ parts }) {
    return { parts: this.parts.filter((p) => !parts.includes(p.id)) };
  }

  // ---- Files -----------------------------------------------------------------------

  /** Text that load() understands. Exact shapes, not triangles. */
  save() {
    return JSON.stringify({ version: 1, parts: this.parts.map(({ name, shape }) => ({ name, shape: shape.serialize() })) });
  }

  load(text) {
    const { version, parts } = JSON.parse(text);
    if (version !== 1) throw new ModelError('This model was saved by a newer version.');
    this.replace(parts.map(({ name, shape }) => {
      const part = { ...this.newPart(this.cad.deserializeShape(shape), 'Part'), name };
      this.shapes.add(part.shape);
      return part;
    }));
  }

  async openSTEP(blob) {
    let solids = [];
    try {
      solids = this.solidsOf(await this.cad.importSTEP(blob));
    } catch { /* the message below says it */ }
    if (!solids.length) throw new ModelError('No solid part found in this file.');
    const made = solids.map((s) => this.newPart(s, 'Part'));
    for (const { shape } of made) this.shapes.add(shape);
    this.replace([...this.parts, ...made]);
  }

  exportSTL(ids) {
    const shapes = this.chosen(ids).map((p) => p.shape.clone());
    const all = shapes.length === 1 ? shapes[0] : this.cad.makeCompound(shapes);
    return all.blobSTL({ tolerance: 0.02, angularTolerance: 0.15, binary: true });
  }

  exportSTEP(ids) {
    return this.cad.exportSTEP(this.chosen(ids).map(({ name, shape }) => ({ name, shape: shape.clone() })),
      { unit: 'MM', modelUnit: 'MM' });
  }

  /** The given parts, or all if none are given. */
  chosen(ids) {
    const parts = ids?.length ? ids.map((id) => this.part(id)) : this.parts;
    if (!parts.length) throw new ModelError('There is nothing to export yet.');
    return parts;
  }

  describe(part) {
    return describe(this.cad, part.shape);
  }
}

export const GROUND = flatFrame([0, 0, 0], [0, 0, 1]);


function positive(...sizes) {
  if (!sizes.every((s) => s >= 0.1 && s <= 5000)) throw new ModelError('Sizes must be between 0.1 and 5000 mm.');
}

/** A flat drawing: a rectangle, a circle, or an outline of straight lines. */
function drawing(cad, shape) {
  if (shape.kind === 'rectangle') {
    positive(shape.width, shape.height);
    return cad.drawRoundedRectangle(shape.width, shape.height, 0).translate(shape.x, shape.y);
  }
  if (shape.kind === 'circle') {
    positive(shape.diameter);
    return cad.drawCircle(shape.diameter / 2).translate(shape.x, shape.y);
  }
  if (linesCross(shape.points)) throw new ModelError('The lines of this outline cross each other.');
  const [start, ...rest] = shape.points;
  return rest.reduce((pen, p) => pen.lineTo(p), cad.draw(start)).close();
}

export function linesCross(points) {
  const n = points.length;
  const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // neighbours
      const [a, b, c, d] = [points[i], points[i + 1], points[j], points[(j + 1) % n]];
      if (side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b)) return true;
    }
  }
  return false;
}
