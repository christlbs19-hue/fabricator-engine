// modeler.js — the modelling itself: a list of parts, and steps that change it.
// No screen here, so tests can run it, and the page runs it in the background.
//
// Every step is a small plain object, for example
//   { type: 'push', part: 1, face: 123, distance: 5 }
// The same object can be tried (preview) and then done (commit).
//
// Steps that make or change a shape can carry mirror: { origin, normal }. Then the same
// thing also happens on the other side of that plane ("live mirror").
//
// WHY millimetres here: STEP and STL files and all CAD people use mm.
// WHY clone() so often: Replicad destroys a shape when it moves or groups it, and Undo
// needs the old one.

import { attach } from './attach.js';
import { cut, isSound, join, joinHalves, overlap, withoutSeams } from './combine.js';
import { largestThatFits } from './largest.js';
import { describe, describeAt, describeFace, describeOnce, faceColors } from './describe.js';
import { PathError, roundedPath } from './path.js';
import { roundAgain, squareOff, tilt } from './unround.js';
import { isRoundWall, outerWalls, tiltRoundWall } from './walls.js';
import { partPlaces, PatternError } from './pattern.js';
import { atPlace, fitShape, placedSolid, roomFor } from '../library/fitShape.js';
import { otherKinds } from '../library/magnetics.js';
import { hasPicture, partOf, solidsOf } from '../library/catalogue.js';
import { learn, specsOf } from '../library/own.js';
import { swapPlace } from '../library/swap.js';
import { limitsOf } from '../library/solids.js';
import { carried, HERE, mirrored, movement, shifted, spun, wayOf } from '../library/place.js';
import { hung, ridersOf } from './riders.js';
import { bendPoint, bentPoints, corners, groupsOf, outlineOf, repeated, slotEnds } from './shapes.js';
import { cleanMagnet, magnetColors } from '../library/ownMagnet.js';
import { cardOf, cleanMaterial } from '../parts/materials.js';
import { areTwins, mirrorPoint, reflect, twinEdge, twinFace } from './symmetry.js';
import { add, cross, dot, flatFrame, fromFrame, length, sub } from './vec.js';

const MOST_UNDO = 40;
const MOST_PICTURES = 60;
const pictures = new Map(); // real part → how it looks in the middle of the room, see describeAt()
const SMALLEST = 0.01; // mm
const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const REAL = 'This is a real part. It can be moved, turned and copied, but not changed.';
const NOT_THE_SAME = 'This part isn’t the same on both sides of the mirror. Under Live mirror, copy one side over first, or switch it off.';
const PLAIN_ERRORS = {
  edges: 'That size doesn’t fit on this edge. Try a smaller one.',
  push: 'This face can’t move that far.',
  size: 'This part can’t get that size. Try a smaller change.',
  extrude: 'This drawing can’t become a solid. Do its lines cross?',
  revolve: 'This drawing can’t be spun. Try another drawing or line.',
  path: 'This shape can’t follow this path. Try a wider bend or a smaller shape.',
  loft: 'These shapes can’t be blended. Try simpler ones.',
  slope: 'This slope isn’t possible here.',
  shell: 'These walls don’t fit. Try thinner ones.',
  lid: 'A lid like this doesn’t fit here. Try “Flat”, or other sizes.',
  holes: 'These holes aren’t possible here. Move them a little.',
  inset: 'That doesn’t work on this face. Try a narrower edge.',
};

/** An error with a message that is meant for the person, not for the programmer. */
export class ModelError extends Error {
  /** fits: the largest value that does work, if we know it. The page offers it as a button. */
  constructor(message, { fits, ...options } = {}) {
    super(message, options);
    this.fits = fits;
  }
}

/** Steps with one size that can be too big. least: the smallest one worth trying, in mm. */
const LIMITS = {
  edges: {
    key: 'size',
    least: 0.1,
    most: (size) => `The largest that fits here is ${size} mm.`,
    none: ({ edges }) => (edges.length > 1 ? 'These edges can’t be done together. Try fewer at once.'
      : 'This edge can’t be rounded or bevelled, because of the shapes around it.'),
  },
  inset: { key: 'inset', least: 0.1, most: (size) => `The edge can be at most ${size} mm wide here.` },
  shell: { key: 'thickness', least: 0.2, most: (size) => `Walls can be at most ${size} mm thick here.` },
  push: { key: 'distance', least: 0.1, most: (size, { distance }) => `This face can go ${distance < 0 ? 'in' : 'out'} at most ${size} mm.` },
};

export class Modeler {
  constructor(cad) {
    this.cad = cad;
    // { id, name, shape }, and for a real part from the library also real: its id there, and
    // place: where it is (see library/place.js). A list is never changed, only replaced.
    this.parts = [];
    this.past = []; // { parts, what }: how it was before each step, and which step that was
    this.future = [];
    this.nextId = 1;
    this.freeId = 1; // the first id no kept step has used. What was only tried gives its ids back
    this.tried = null;
    this.lastLimit = null; // see withLimit()
    this.shapes = new Set();
    this.masters = new Map(); // shapes from the recipes of actuators
  }

  // ---- Trying, doing, undoing ---------------------------------------------

  /** What would this step give? Nothing changes yet. */
  preview(step) {
    const key = JSON.stringify(step);
    if (this.tried?.key !== key) {
      this.tried = null;
      this.nextId = this.freeId;
      this.tried = { key, ...this.run(step) };
      this.cleanUp();
    }
    return this.tried;
  }

  commit(step) {
    const { parts, select } = this.preview(step);
    this.replace(parts, step);
    return select;
  }

  replace(parts, what) {
    this.past.push({ parts: this.parts, what });
    if (this.past.length > MOST_UNDO) this.past.shift();
    this.future = [];
    this.parts = parts;
    this.freeId = this.nextId;
    this.tried = null;
    this.cleanUp();
  }

  undo() {
    if (!this.past.length) return;
    const { parts, what } = this.past.pop();
    this.future.push({ parts: this.parts, what });
    this.parts = parts;
  }

  redo() {
    if (!this.future.length) return;
    const { parts, what } = this.future.pop();
    this.past.push({ parts: this.parts, what });
    this.parts = parts;
  }

  /** The CAD engine keeps shapes until told otherwise. Drop those no list needs any more. */
  cleanUp() {
    const lists = [this.parts, ...[...this.past, ...this.future].map((h) => h.parts), this.tried?.parts ?? []];
    const needed = new Set(lists.flat().map((p) => p.shape));
    for (const shape of this.shapes) {
      if (needed.has(shape)) continue;
      shape.delete();
      this.shapes.delete(shape);
    }
  }

  run(step) {
    learn(step.own); // a step with an own motor brings its recipe
    try {
      return this.attempt(step);
    } catch (error) {
      throw this.withLimit(step, error);
    }
  }

  /** If a size was too big: a better error, that says which size does fit. */
  withLimit(step, error) {
    const limit = LIMITS[step.type];
    const wanted = step[limit?.key];
    const part = this.parts.find((p) => p.id === step.part);
    if (!limit || !part) return error;
    // For a hole or post people think in diameters, and do_push() already explains those.
    if (step.type === 'push' && part.shape.faces.find((f) => f.hashCode === step.face)?.geomType !== 'PLANE') return error;
    const sign = Math.sign(wanted);
    // While a finger drags on, the same question comes many times. Search only once.
    const question = JSON.stringify({ ...step, [limit.key]: sign });
    const { lastLimit: last } = this;
    if (last?.parts !== this.parts || last.question !== question || last.found?.size >= Math.abs(wanted)) {
      const [min, max] = part.shape.boundingBox.bounds;
      const found = largestThatFits(limit.least, Math.min(Math.abs(wanted), length(sub(max, min))), (size) => {
        try {
          this.attempt({ ...step, [limit.key]: sign * size });
          return true;
        } catch {
          return false;
        } finally {
          this.cleanUp();
        }
      });
      this.lastLimit = { parts: this.parts, question, found };
    }
    const { found } = this.lastLimit;
    if (!found) return error.cause && limit.none ? new ModelError(limit.none(step), { cause: error }) : error;
    const text = found.exact ? limit.most(found.size, step) : `That doesn’t fit, but ${found.size} mm does.`;
    return new ModelError(text, { fits: sign * found.size, cause: error });
  }

  attempt(step) {
    try {
      const { parts, select = null } = this[`do_${step.type}`](step);
      for (const { shape } of parts) this.shapes.add(shape);
      return { parts, select };
    } catch (error) {
      if (error instanceof ModelError) throw error;
      if (error instanceof PatternError || error instanceof PathError) throw new ModelError(error.message);
      throw new ModelError(PLAIN_ERRORS[step.type] ?? 'That didn’t work. Try other values.', { cause: error });
    }
  }

  // ---- Helpers ----------------------------------------------------------------

  part(id) {
    const part = this.parts.find((p) => p.id === id);
    if (!part) throw new ModelError('That part is gone.');
    return part;
  }

  /** A part whose shape may be changed. */
  own(id) {
    const part = this.part(id);
    if (part.real) throw new ModelError(REAL);
    if (part.of) throw new ModelError(`This belongs to the actuator “${part.of.name}”. Press “Change it” first.`);
    return part;
  }

  /** A part from the library, at its place. */
  realPart(id, place) {
    const card = partOf(id);
    if (!card) throw new ModelError('This part isn’t in the library.');
    return { id: this.nextId++, name: card.name, shape: fitShape(this.cad, card, place), real: id, place };
  }

  newPart(shape, kind) {
    return { id: this.nextId++, name: `${kind} ${this.nextId - 1}`, shape };
  }

  /** A new part of the same stuff: half a magnet is a magnet. */
  alike({ magnet, material }, shape, kind) {
    return { ...this.newPart(shape, kind), ...(magnet && { magnet }), ...(material && { material }) };
  }

  /** Puts new shapes in place of a part. If it fell into pieces, each becomes a part. */
  swap(part, result, parts = this.parts) {
    const pieces = this.solidsOf(result);
    if (!pieces.length) throw new ModelError('Nothing would be left of this part.');
    for (const piece of pieces) {
      if (!(Math.abs(this.cad.measureVolume(piece)) > 1e-6)) throw new Error('empty result');
    }
    const [first, ...others] = pieces;
    const replaced = [{ ...part, shape: first }, ...others.map((s) => this.alike(part, s, 'Part'))];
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

  // ---- Live mirror ----------------------------------------------------------------

  /** The part on the other side of the mirror. Often that is the part itself. */
  otherSide(part, plane) {
    return [part, ...this.parts].find((p) => !p.real && areTwins(this.cad, part.shape, p.shape, plane));
  }

  /** Add material to a part or cut it away, on both sides if there is a mirror. */
  shapeBy(part, tool, adds, mirror) {
    const act = (shape, by) => (adds ? join : cut)(this.cad, shape, by);
    const first = act(part.shape, tool);
    if (!mirror) return this.swap(part, first);
    const other = this.otherSide(part, mirror);
    if (!other) throw new ModelError(NOT_THE_SAME);
    const image = reflect(tool, mirror);
    if (other !== part) return this.swap(other, act(other.shape, image), this.swap(part, first));
    const middle = areTwins(this.cad, tool, tool, mirror); // once is enough
    const nothingLeft = !this.solidsOf(first).length;
    return this.swap(part, middle || nothingLeft ? first : act(first, image));
  }

  /** A new shape and its mirror image: one solid if they touch, else two. */
  bothSides(shape, mirror) {
    if (!mirror || areTwins(this.cad, shape, shape, mirror)) return this.solidsOf(shape);
    return this.solidsOf(joinHalves(this.cad, shape, reflect(shape, mirror)));
  }

  // ---- The steps -----------------------------------------------------------------

  do_box({ width, depth, height, x = 0, y = 0, mirror }) {
    positive(width, depth, height);
    const shape = this.cad.makeBox([x - width / 2, y - depth / 2, 0], [x + width / 2, y + depth / 2, height]);
    return this.added(shape, 'Box', mirror);
  }

  do_cylinder({ diameter, height, x = 0, y = 0, mirror }) {
    positive(diameter, height);
    return this.added(this.cad.makeCylinder(diameter / 2, height, [x, y, 0], [0, 0, 1]), 'Cylinder', mirror);
  }

  added(shape, kind, mirror) {
    const made = this.bothSides(shape, mirror).map((s) => this.newPart(s, kind));
    return { parts: [...this.parts, ...made], select: { parts: made.map((p) => p.id) } };
  }

  /** Move a flat face straight out or in, or change the size of a round hole or post. */
  do_push({ part: id, face: faceId, distance, mirror }) {
    if (Math.abs(distance) < SMALLEST) return { parts: this.parts };
    const part = this.own(id);
    const { face, info } = this.faceOf(part, faceId);
    let tool;
    let adds;
    let find;
    if (info.kind === 'flat') {
      const move = new this.cad.Vector(info.normal.map((v) => v * distance));
      tool = this.cad.basicFaceExtrusion(face.clone(), move);
      adds = distance > 0;
      const goal = add(info.centre, info.normal, distance);
      find = (f) => f.kind === 'flat' && length(sub(f.normal, info.normal)) < 1e-3 && length(sub(f.centre, goal));
    } else if (info.kind === 'round') {
      const before = info.diameter / 2;
      const after = info.hole ? before - distance : before + distance;
      if (after < 0.005) throw new ModelError('Nothing would be left: that is smaller than 0.01 mm.');
      const rod = (r) => this.cad.makeCylinder(r, info.height, info.base, info.axis);
      tool = rod(Math.max(before, after)).cut(rod(Math.min(before, after)));
      adds = (after > before) !== info.hole;
      find = (f) => f.kind === 'round' && Math.abs(f.diameter / 2 - after) < 1e-3 && length(sub(f.base, info.base));
    } else {
      throw new ModelError('Only flat faces and round holes or posts can be pushed.');
    }
    const parts = this.shapeBy(part, tool, adds, mirror);
    for (const { shape } of parts) {
      if (!this.parts.some((p) => p.shape === shape) && this.broke(part.shape, shape)) throw new Error('broken result');
    }
    return { parts, select: this.sameFace(parts.find((p) => p.id === id), find) };
  }

  /**
   * A whole part gets another size. sides: [{ axis: 0, 1 or 2, sign, distance }], everything flat at that
   * end moves out. round: { axis, distance }, the wall around it. Then all of it by scale, away from foot.
   *
   * WHY not each push with its own mirror: after the first foot of a table the two sides differ for a moment.
   */
  do_size({ part: id, sides = [], round = null, scale = 1, foot, mirror }) {
    const { parts: before } = this;
    const other = mirror && this.otherSide(this.own(id), mirror);
    if (mirror && !other) throw new ModelError(NOT_THE_SAME);
    const across = (axis) => mirror && Math.abs(mirror.normal[axis]) > 0.5;
    const facing = sides.map((s) => (across(s.axis) ? { ...s, sign: -s.sign } : s));
    try {
      if (other?.id === id) this.resize(id, { sides: [...sides, ...facing.filter((s) => across(s.axis))], round, scale, foot });
      else {
        this.resize(id, { sides, round, scale, foot });
        if (other) this.resize(other.id, { sides: facing, round, scale, foot: foot && mirrorPoint(mirror, foot) });
      }
      return { parts: this.parts, select: { parts: [id] } };
    } finally {
      this.parts = before;
    }
  }

  resize(id, { sides, round, scale, foot }) {
    const box = () => this.own(id).shape.boundingBox.bounds;
    for (const { axis, sign, distance } of sides) if (Math.abs(distance) >= SMALLEST) this.moveSide(id, axis, sign, distance);
    if (round) {
      const [low, high] = box();
      const wide = Math.max(...[0, 1, 2].filter((i) => i !== round.axis).map((i) => high[i] - low[i]));
      this.pushAll(id, round.distance, (f) => f.kind === 'round' && !f.hole && Math.abs(f.axis[round.axis]) > 1 - 1e-6 && Math.abs(f.diameter - wide) < 2e-3);
    }
    if (scale === 1) return;
    const [low, high] = box();
    positive(...high.map((v, i) => scale * (v - low[i])));
    const part = this.own(id);
    this.keepFor(this.swap(part, part.shape.clone().scale(scale, foot)));
  }

  /**
   * One side of a part moves, and what is on it comes along: rounded edges, feet. WHY not only push its
   * face: above a rounded edge that would leave a step. So the part is parted where it is straight,
   * and there it gets longer or shorter.
   */
  moveSide(id, axis, sign, distance) {
    const part = this.own(id);
    const [low, high] = part.shape.boundingBox.bounds;
    // Straight is where every wall runs along the axis. All other faces are in the way, from their begin to their end.
    const inTheWay = part.shape.faces.filter((face) => !runsAlong(face, axis)).map((face) => face.boundingBox.bounds.map((p) => p[axis])).sort((a, b) => a[0] - b[0]);
    const straight = [];
    let end = low[axis];
    for (const [from, to] of [...inTheWay, [high[axis], high[axis]]]) {
      if (from - end > 0.05) straight.push([end, from]);
      end = Math.max(end, to);
    }
    if (sign > 0) straight.reverse(); // close to the side that moves, so the rest stays
    const less = Math.max(0, -distance);
    const edge = (sign > 0 ? high : low)[axis];
    const place = straight.find(([from, to]) => to - from > less + (straight.length > 1 || to - from < high[axis] - low[axis] - 0.01 ? -1e-4 : 0.0999));
    // Nothing is on that side, or it slants all the way: then its face can simply move
    if (!straight.length || (place && Math.abs(place[sign > 0 ? 1 : 0] - edge) < 1e-3)) {
      this.pushAll(id, distance, (f) => f.kind === 'flat' && f.normal[axis] * sign > 1 - 1e-6 && Math.abs(f.centre[axis] - edge) < 1e-3);
      const now = this.own(id).shape.boundingBox.bounds[sign > 0 ? 1 : 0][axis];
      if (Math.abs(now - edge - sign * distance) > 1e-3) throw new Error('that side is still there');
      return;
    }
    if (!place) {
      const most = Math.floor(10 * Math.max(...straight.map(([from, to]) => to - from)) - (less >= high[axis] - low[axis] - 0.1 ? 1 : 0) + 1e-4) / 10;
      throw new ModelError(`This side can go in at most ${most} mm, or it would cut into something.`, { fits: -most });
    }
    const middle = (place[0] + place[1]) / 2;
    const way = [0, 1, 2].map((i) => (i === axis ? sign : 0));
    const at = (v) => [0, 1, 2].map((i) => (i === axis ? v : 0));
    const outer = overlap(this.cad, part.shape, this.halfSpace(part, { origin: at(middle + (sign * less) / 2), normal: way }));
    const inner = overlap(this.cad, part.shape, this.halfSpace(part, { origin: at(middle - (sign * less) / 2), normal: way.map((v) => -v) }));
    const fill = less ? [] : outer.faces.filter((face) => {
      const { info } = this.faceOf({ shape: outer }, face.hashCode);
      return info.kind === 'flat' && info.normal[axis] * sign < -1 + 1e-6 && Math.abs(info.centre[axis] - middle) < 1e-3;
    }).map((face) => this.cad.basicFaceExtrusion(face.clone(), new this.cad.Vector(way.map((v) => v * distance))));
    const moved = outer.clone().translate(...way.map((v) => v * distance));
    const shape = [...fill, moved].reduce((all, piece) => join(this.cad, all, piece), inner);
    if (this.broke(part.shape, shape)) throw new Error('broken result');
    this.keepFor(this.swap(part, shape));
  }

  /** Pushes every face that fits, one after the other: a table has four feet. */
  pushAll(id, distance, fits) {
    for (let n = 0; n < 100; n++) {
      const part = this.own(id);
      const face = part.shape.faces.find((f) => fits(this.faceOf(part, f.hashCode).info));
      if (!face && !n) throw new ModelError('There is no such side to move.');
      if (!face) return;
      this.keepFor(this.do_push({ part: id, face: face.hashCode, distance }).parts);
    }
  }

  /** On with these parts, inside one step. Their shapes are cleaned up like all others. */
  keepFor(parts) {
    for (const { shape } of parts) this.shapes.add(shape);
    this.parts = parts;
  }

  /**
   * Holes straight into a flat face. spots: [u, v] in the frame of the face. depth: null is all the
   * way through. head: null, { kind: 'sunk', diameter, depth } or { kind: 'slanted', diameter }.
   */
  do_holes({ part: id, face: faceId, spots, diameter, depth, head, mirror }) {
    positive(diameter, depth ?? 1);
    if (!spots.length) throw new ModelError('Tap where the hole should be.');
    const part = this.own(id);
    const { info } = this.faceOf(part, faceId);
    if (info.kind !== 'flat') throw new ModelError('This works on flat faces only.');
    const [min, max] = part.shape.boundingBox.bounds;
    const far = depth ?? length(sub(max, min)) + 1;
    const frame = flatFrame(info.centre, info.normal);
    const into = info.normal.map((v) => -v);
    const wide = head && head.diameter > diameter ? head : null;
    const headDepth = wide && (wide.kind === 'sunk' ? wide.depth : (wide.diameter - diameter) / 2);
    if (wide && headDepth >= far) throw new ModelError(`With this head the hole must be deeper than ${Math.round(headDepth * 100) / 100} mm.`);
    // One hole is half of its side view, spun once around its middle line.
    const make = (spot) => {
      const at = fromFrame(frame, spot);
      if (!wide) return this.cad.makeCylinder(diameter / 2, far, at, into);
      const [r, R] = [diameter / 2, wide.diameter / 2];
      const side = wide.kind === 'sunk' ? [[R, 0], [R, headDepth], [r, headDepth]] : [[R, 0], [r, headDepth]];
      const plane = { origin: at, x: frame.x, normal: cross(frame.x, into) };
      return this.sketch({ kind: 'outline', points: [[0, 0], ...side, [r, far], [0, far]] }, plane).revolve(into, { origin: at });
    };
    const reach = (wide?.diameter ?? diameter) + 0.01;
    const apart = spots.every((a, i) => spots.every((b, k) => k <= i || Math.hypot(a[0] - b[0], a[1] - b[1]) > reach));
    const all = spots.map(make);
    const tool = all.length === 1 ? all[0] : apart ? this.cad.makeCompound(all) : all.reduce((sum, s) => join(this.cad, sum, s));
    const before = this.cad.measureVolume(part.shape);
    const parts = this.shapeBy(part, tool, false, mirror);
    const mine = parts.find((p) => p.id === id);
    if (before - this.cad.measureVolume(mine.shape) < 1e-3) throw new ModelError('There is nothing to drill here. Drag the hole onto the part.');
    if (this.broke(part.shape, mine.shape)) throw new Error('broken result');
    return { parts };
  }

  /**
   * Use the outline of a flat face, made smaller by "inset" all around.
   * kind: 'pocket' pushes the inside in, 'raise' pulls it out, 'rim' raises only the edge.
   */
  do_inset({ part: id, face: faceId, inset, depth, kind, mirror }) {
    positive(inset, depth);
    const part = this.own(id);
    const { face, info } = this.faceOf(part, faceId);
    if (info.kind !== 'flat') throw new ModelError('This works on flat faces only.');
    const pull = (f, far) => this.cad.basicFaceExtrusion(f, new this.cad.Vector(info.normal.map((v) => v * far)));
    const area = (f) => this.cad.measureArea(f);
    const whole = area(this.cad.makeFace(face.clone().outerWire()));
    // Which sign means "smaller" depends on how the engine made the outline.
    const inner = [-inset, inset].map((by) => {
      try { return this.cad.makeFace(face.clone().outerWire().offset2D(by, 'intersection')); } catch { return null; }
    }).find((f) => f && area(f) < whole - 1e-6 && area(f) > 0.01);
    if (!inner) throw new Error('no room inside');
    if (kind === 'pocket') return { parts: this.shapeBy(part, pull(inner, -depth), false, mirror) };
    // Both keep the holes of the face open.
    const act = kind === 'raise' ? overlap : cut;
    const tool = act(this.cad, pull(face.clone(), depth), pull(inner, depth));
    if (!tool.faces.length) throw new Error('nothing to add');
    return { parts: this.shapeBy(part, tool, true, mirror) };
  }

  /** Take away a round hole or post, as if it had never been there. */
  do_fill({ part: id, face: faceId, mirror }) {
    const part = this.own(id);
    const { face, info } = this.faceOf(part, faceId);
    if (info.kind !== 'round') throw new ModelError('Only round holes and posts can be removed.');
    if (face.edges.some((e) => e.geomType !== 'CIRCLE' && e.geomType !== 'LINE')) {
      throw new ModelError('This one ends on a slanted or curved face, so it can’t be removed exactly.');
    }
    const rod = this.cad.makeCylinder(info.diameter / 2, info.height, info.base, info.axis);
    return { parts: this.shapeBy(part, rod, info.hole, mirror) };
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
  do_edges({ part: id, edges, style, size, mirror }) {
    if (size < SMALLEST) return { parts: this.parts };
    const part = this.own(id);
    const chosen = part.shape.edges.filter((e) => edges.includes(e.hashCode));
    if (chosen.length !== edges.length) throw new ModelError('That edge is gone.');
    if (!mirror) return { parts: this.swap(part, this.trim(part, chosen, style, size)) };
    const other = this.otherSide(part, mirror);
    const twins = other && chosen.map((e) => twinEdge(other.shape.edges, e, mirror));
    if (!twins?.every(Boolean)) throw new ModelError(NOT_THE_SAME);
    if (other !== part) {
      const parts = this.swap(part, this.trim(part, chosen, style, size));
      return { parts: this.swap(other, this.trim(other, twins, style, size), parts) };
    }
    const all = new Map([...chosen, ...twins].map((e) => [e.hashCode, e]));
    return { parts: this.swap(part, this.trim(part, [...all.values()], style, size)) };
  }

  /** Did a step break a shape? One that was already unsound (from a file) isn't our doing. */
  broke(before, after) {
    return !isSound(this.cad, after) && isSound(this.cad, before);
  }

  trim(part, chosen, style, size) {
    const how = { filter: new this.cad.EdgeFinder().inList(chosen), radius: size };
    const result = style === 'round' ? part.shape.fillet(how) : part.shape.chamfer(how);
    // With sizes that don't fit, the engine often returns nonsense instead of an error, for
    // example a rounding that cuts right through a thin wall. The volume alone can look fine.
    const [was, now] = [part.shape, result].map((s) => this.cad.measureVolume(s));
    if (now > 0.02 * was && now < 2 * was && !this.broke(part.shape, result)) return result;
    result.delete();
    throw new Error('nonsense result');
  }

  /**
   * Give drawings a thickness. frame: where they were drawn (see vec.js).
   * On a part: distance > 0 adds material, < 0 cuts, through cuts all the way.
   */
  do_extrude({ frame, part: id = null, shapes, distance, through = false, mirror }) {
    if (!shapes.length) throw new ModelError('Draw something first.');
    const target = id === null ? null : this.own(id);
    let depth = distance;
    if (through) {
      const [min, max] = target.shape.boundingBox.bounds;
      depth = -(length(sub(max, min)) + 1);
    }
    if (Math.abs(depth) < SMALLEST) return { parts: this.parts };
    return this.useTool(target, this.solidOf(shapes, (s) => this.sketch(s, frame).extrude(depth)), depth > 0, mirror);
  }

  /**
   * Spin drawings around a line on their own flat place, like clay on a wheel.
   * line: { along: 'up' | 'across', at }. angle in degrees, at most 360.
   */
  do_revolve({ frame, part: id = null, shapes, line, angle, cuts = false, mirror }) {
    if (!shapes.length) throw new ModelError('Draw something first.');
    if (Math.abs(angle) < 1 || Math.abs(angle) > 360) throw new ModelError('The angle must be between 1 and 360 degrees.');
    const across = line.along === 'up' ? 0 : 1; // which number says how far from the line
    for (const shape of shapes.flatMap(repeated)) {
      const far = outlineOf(shape).map((p) => p[across] - line.at);
      if (Math.min(...far) < -1e-6 && Math.max(...far) > 1e-6) {
        throw new ModelError('The drawing crosses the blue line. Keep it on one side.');
      }
    }
    const origin = fromFrame(frame, across === 0 ? [line.at, 0] : [0, line.at]);
    const axis = across === 0 ? frame.y : frame.x;
    const spin = (s) => this.sketch(s, frame).revolve(axis, { origin, angle });
    // Two shapes apart on the drawing can still meet after spinning, so join them all.
    const tool = this.solidOf(shapes, spin, true);
    return this.useTool(id === null ? null : this.own(id), tool, !cuts, mirror);
  }

  /** Solids of all drawings together. Far faster if we know which ones can't touch. */
  solidOf(shapes, make, mayMeet = false) {
    const all = shapes.flatMap(repeated);
    if (all.length > 200) throw new ModelError('That is more than 200 shapes at once. Use fewer.');
    const groups = (mayMeet ? [all] : groupsOf(all)).map((group) => group.map(make).reduce((sum, s) => join(this.cad, sum, s)));
    return groups.length === 1 ? groups[0] : this.cad.makeCompound(groups);
  }

  /** Add a solid to a part or cut it out. Without a part it becomes a new one. */
  useTool(target, tool, adds, mirror) {
    if (target) return { parts: this.shapeBy(target, tool, adds, mirror) };
    // A drawn circle gives two half walls. As one wall you can change its diameter, and it turns in a hole
    const made = this.bothSides(withoutSeams(this.cad, tool), mirror).map((s) => this.newPart(s, 'Part'));
    return { parts: [...this.parts, ...made], select: { parts: made.map((p) => p.id) } };
  }

  sketch(shape, { origin, x, normal }) {
    const plane = new this.cad.Plane(origin, x, normal);
    return drawing(this.cad, shape).sketchOnPlane(plane);
  }

  /**
   * A shape that follows a path, for example a pipe. points: on the flat place of the drawing.
   * profile: a shape around (0, 0), its "up" points away from that flat place.
   * wall: for a hollow pipe, else 0. bend: radius of the corners, 0 is sharp.
   */
  do_path({ frame, part: id = null, points, profile, bend, wall = 0, cuts = false, mirror }) {
    if (bend < 0) throw new ModelError('The bend can’t be negative.');
    const half = Math.max(...outlineOf(profile).map(([x]) => Math.abs(x)));
    const path = roundedPath(points, bend, half);
    const along = (shape) => {
      const solid = this.follow(frame, points, path, shape);
      // The volume must be the area of the shape times the length of the path.
      const area = this.cad.measureVolume(drawing(this.cad, shape).sketchOnPlane('XY').extrude(1));
      const wanted = area * path.length;
      if (Math.abs(this.cad.measureVolume(solid) - wanted) > 0.005 * wanted || !isSound(this.cad, solid)) throw new Error('nonsense result');
      return solid;
    };
    let tool = along(profile);
    if (wall > 0 && !cuts) {
      const inside = profile.diameter - 2 * wall;
      if (!(inside >= 0.2)) throw new ModelError('The wall is too thick for this pipe.');
      tool = cut(this.cad, tool, along({ ...profile, diameter: inside }));
    }
    return this.useTool(id === null ? null : this.own(id), tool, !cuts, mirror);
  }

  follow(frame, points, { pieces }, shape) {
    const pen = pieces.reduce((p, { to, through }) => (through ? p.threePointsArcTo(to, through) : p.lineTo(to)), this.cad.draw(points[0]));
    const spine = pen.done().sketchOnPlane(new this.cad.Plane(frame.origin, frame.x, frame.normal));
    const start = fromFrame(frame, points[0]);
    const forward = sub(fromFrame(frame, pieces[0].to), start);
    const plane = new this.cad.Plane(start, cross(frame.normal, forward), forward);
    return spine.sweepSketch(() => drawing(this.cad, shape).sketchOnPlane(plane));
  }

  /** Blend shapes into each other. layers: [{ height, shape }] from the drawing outward. */
  do_loft({ frame, part: id = null, layers, smooth = false, cuts = false, mirror }) {
    if (layers.length < 2) throw new ModelError('A blend needs two shapes.');
    const way = Math.sign(layers[1].height);
    if (!layers.every(({ height }, i) => i === 0 || (height - layers[i - 1].height) * way >= 0.1)) {
      throw new ModelError('Each shape must be higher than the one before.');
    }
    const [first, ...others] = layers.map(({ height, shape }) =>
      this.sketch(shape, { ...frame, origin: add(frame.origin, frame.normal, cuts ? -height : height) }));
    const tool = first.loftWith(others, { ruled: !smooth });
    if (!(this.cad.measureVolume(tool) > 1e-6) || !isSound(this.cad, tool)) throw new Error('nonsense result');
    return this.useTool(id === null ? null : this.own(id), tool, !cuts, mirror);
  }

  /** Tilt upright walls. face: one wall, or null for all outer ones. stays: 'bottom' | 'top'. */
  do_slope({ part: id, face: faceId = null, angle, stays, mirror }) {
    if (Math.abs(angle) < 0.01) return { parts: this.parts };
    if (Math.abs(angle) > 45) throw new ModelError('The angle can be at most 45 degrees.');
    if (mirror && Math.abs(mirror.normal[2]) > 1e-6) throw new ModelError('A slope can’t be mirrored from top to bottom. Use X or Y for the live mirror.');
    const part = this.own(id);
    const walls = faceId === null ? outerWalls(part.shape) : [this.faceOf(part, faceId).face];
    if (!walls.length) throw new ModelError('This part has no upright outer walls.');
    if (!mirror) return { parts: this.swap(part, this.sloped(part, walls, angle, stays)) };
    const other = this.otherSide(part, mirror);
    const twins = other && walls.map((w) => twinFace(this.cad, other.shape.faces, w, mirror));
    if (!twins?.every(Boolean)) throw new ModelError(NOT_THE_SAME);
    if (other !== part) {
      return { parts: this.swap(other, this.sloped(other, twins, angle, stays), this.swap(part, this.sloped(part, walls, angle, stays))) };
    }
    const all = new Map([...walls, ...twins].map((f) => [f.hashCode, f]));
    return { parts: this.swap(part, this.sloped(part, [...all.values()], angle, stays)) };
  }

  sloped({ shape }, walls, angle, stays) {
    const at = (degrees) => this.slopedShape(shape, walls, degrees, stays);
    const result = at(angle);
    if (result) return result;
    // Say what does fit, instead of letting people guess.
    let [fits, fails] = [0, Math.abs(angle)];
    const least = at(Math.sign(angle) * Math.min(0.5, fails / 2));
    if (!least) fails = 0;
    least?.delete();
    while (fails - fits > 0.5) {
      const middle = (fits + fails) / 2;
      const attempt = at(Math.sign(angle) * middle);
      attempt?.delete();
      if (attempt) fits = middle;
      else fails = middle;
    }
    const most = Math.floor(fits * 2) / 2;
    if (most > 0) throw new ModelError(`At most ${most} degrees fits here.`, { fits: Math.sign(angle) * most });
    throw new ModelError('This can’t be tilted, because of the shapes around it. Try a single wall, or tilt it before you add those shapes.');
  }

  /** Tilts walls, or returns null. Rounded and bevelled edges come off first, see unround.js. */
  slopedShape(shape, walls, angle, stays) {
    const [min, max] = shape.boundingBox.bounds;
    const level = stays === 'top' ? max[2] : min[2];
    const was = this.cad.measureVolume(shape);
    const plane = new this.cad.Plane([0, 0, level], [1, 0, 0], [0, 0, 1]);
    const upright = walls.every((w) => Math.abs(w.normalAt().z) < 1e-3);
    const attempts = [
      () => this.squared(shape, walls, true),
      () => this.squared(shape, walls, false),
      () => ({ shape, walls, blends: [], order: [] }),
    ];
    for (const attempt of attempts) {
      try {
        const square = attempt();
        if (!square) continue;
        const straight = square.walls.filter((w) => !isRoundWall(w));
        let tilted = square.shape;
        if (straight.length) tilted = tilted.draft(angle, (f) => f.inList(straight), plane);
        for (const wall of square.walls.filter(isRoundWall)) {
          tilted = tiltRoundWall(tilted, wall, angle, level, { cad: this.cad, cut, join });
        }
        const ids = new Set(walls.map((w) => w.hashCode));
        const moved = (face) => (ids.has(face.id) ? tilt(face.plane, angle, level) : face.plane);
        const radius = (rim) => rim.radius - Math.tan((angle * Math.PI) / 180) * (rim.z - level);
        const result = square.blends.length ? roundAgain(this.cad, tilted, square, moved, radius) : tilted;
        const now = this.cad.measureVolume(result);
        // A thin wall that is tilted too far turns inside out. Then the part gets bigger
        // where it should get smaller.
        const sense = !upright || (now > was) === ((angle > 0) === (stays === 'top'));
        if (sense && now > 0.02 * was && now < 10 * was && isSound(this.cad, result)) return result;
      } catch { /* the next way may work */ }
    }
    return null;
  }

  /** Remembers the squared-off shape while you try angles, because making it takes a moment. */
  squared(shape, walls, bevels) {
    const key = `${bevels} ${walls.map((w) => w.hashCode)}`;
    if (this.lastSquared?.of !== shape) this.lastSquared = { of: shape, found: new Map() };
    const { found } = this.lastSquared;
    if (!found.has(key)) found.set(key, squareOff(this.cad, withoutSeams, shape, walls, bevels));
    return found.get(key);
  }

  /** Hollow out a part: the chosen face becomes the opening, the outside stays as it is. */
  do_shell({ part: id, face: faceId, thickness, mirror }) {
    if (!(thickness >= 0.01)) throw new ModelError('Walls must be at least 0.01 mm.');
    const part = this.own(id);
    const { face } = this.faceOf(part, faceId);
    if (!mirror) return { parts: this.swap(part, this.hollow(part, [face], thickness)) };
    const other = this.otherSide(part, mirror);
    const twin = other && twinFace(this.cad, other.shape.faces, face, mirror);
    if (!twin) throw new ModelError(NOT_THE_SAME);
    if (other !== part) {
      return { parts: this.swap(other, this.hollow(other, [twin], thickness), this.swap(part, this.hollow(part, [face], thickness))) };
    }
    const openings = twin.hashCode === face.hashCode ? [face] : [face, twin];
    return { parts: this.swap(part, this.hollow(part, openings, thickness)) };
  }

  hollow({ shape }, openings, thickness) {
    const result = shape.shell({ filter: new this.cad.FaceFinder().inList(openings), thickness });
    // With walls that don't fit, the engine changes nothing or returns nonsense. It never says so.
    const [was, now] = [shape, result].map((s) => this.cad.measureVolume(s));
    const outside = [shape, result].map((s) => s.boundingBox.bounds.flat());
    const grew = outside[0].some((v, i) => Math.abs(v - outside[1][i]) > 0.01);
    if (!(now > 0 && now < was * (1 - 1e-6)) || grew || !isSound(this.cad, result)) throw new Error('nonsense result');
    return result;
  }

  /**
   * A lid on an opening of a flat face, as a part of its own, see lid.js. edge: one of the rim. border: how far it goes
   * past the opening, or null for the whole face. lip: how deep it reaches in, 0 for none. air: between lip and wall.
   */
  do_lid({ part: id, face: faceId, edge, thickness, border = null, lip = 0, air = 0.2 }) {
    positive(thickness);
    if (!(air >= 0)) throw new ModelError('The air around the lip can’t be less than 0.');
    const part = this.part(id);
    const { face, info } = this.faceOf(part, faceId);
    const rim = info.kind === 'flat' && face.clone().innerWires().find((w) => w.edges.some((e) => e.hashCode === edge));
    if (!rim) throw new ModelError('That opening is gone.');
    const pull = (f, far) => this.cad.basicFaceExtrusion(f, new this.cad.Vector(info.normal.map((v) => v * far)));
    const area = (f) => this.cad.measureArea(f);
    const opening = () => this.cad.makeFace(rim.clone());
    const whole = area(opening());
    /** The opening, this much larger (or smaller) all around. Which sign means which depends on the outline. */
    const sized = (by) => (Math.abs(by) < 1e-6 ? opening() : [-by, by].map((d) => {
      try { return this.cad.makeFace(rim.clone().offset2D(d, 'intersection')); } catch { return null; }
    }).find((f) => f && area(f) > 0.01 && (by > 0 ? area(f) > whole + 1e-6 : area(f) < whole - 1e-6)));
    const top = border === null ? this.cad.makeFace(face.clone().outerWire()) : sized(border);
    if (!top) throw new ModelError('An edge this wide doesn’t work here. Try a narrower one.');
    let shape = pull(top, thickness);
    if (lip > 0) {
      const plug = sized(-air);
      if (!plug) throw new ModelError('This opening is too small for a lip with that much air. Choose “Flat”, or less air.');
      shape = join(this.cad, shape, cut(this.cad, pull(plug, -lip), part.shape)); // around posts that stand in the opening
    }
    const [solid, ...more] = this.solidsOf(shape);
    if (!solid || more.length) throw new Error('not one lid');
    const made = { ...this.newPart(solid, 'Lid'), holds: [id], on: id };
    return { parts: [...this.parts, made], select: { parts: [made.id] } };
  }

  /** Copies in a row, a grid or a circle (see pattern.js). */
  do_pattern({ parts: ids, pattern, along = [], room }) {
    const chosen = [...ids, ...along].map((id) => this.part(id));
    // turns: the poles of every second magnet lie the other way round, as a motor needs them
    const turned = (p) => { if (p.magnet && !p.of) return { ...p, magnet: { ...p.magnet, way: p.magnet.way.map((v) => -v) } }; const flip = p.real && !p.of && otherKinds(partOf(p.real)).flip; return flip ? { ...p, real: flip.id } : p; };
    const made = partPlaces(pattern).flatMap(({ move, angle, odd }) => this.copiesOf(odd && pattern.turns ? chosen.map(turned) : chosen, move
      ? { shape: (s) => s.translate(...move), place: (p) => shifted(p, move) }
      : { shape: (s) => s.rotate(angle, pattern.centre, AXES[pattern.axis]), place: (p) => spun(p, AXES[pattern.axis], angle, pattern.centre) }));
    if (!made.length) return { parts: this.parts };
    return this.withRoomFor(made, room, { parts: [...this.parts, ...made], select: { parts: [...ids, ...made.map((p) => p.id)] } });
  }

  /** along: parts that sit on these and make the same movement. room: copies get their own room, see do_room. */
  /** spin: { at, axis, angle }: the gear that stood there also turns into the gaps of the teeth it came to. */
  do_move({ parts, x, y, z, copy = false, spin = null, ...more }) {
    const place = (p) => {
      const there = shifted(p, [x, y, z]);
      return spin && length(sub(p.at, spin.at)) < 1e-6 ? spun(there, spin.axis, spin.angle, there.at) : there;
    };
    return this.changed(parts, copy, { shape: (s) => s.translate(x, y, z), place }, more);
  }

  /** turns: one after the other, all around the same middle. */
  do_rotate({ parts, axis, angle, turns = [{ axis, angle }], ...more }) {
    const centre = this.centreOf(parts);
    return this.changed(parts, false, {
      shape: (s) => turns.reduce((now, t) => now.rotate(t.angle, centre, AXES[t.axis]), s),
      place: (p) => turns.reduce((now, t) => spun(now, AXES[t.axis], t.angle, centre), p),
    }, more);
  }

  /** keep: 'both' as separate parts, 'joined' as one, or only the 'mirrored' one. */
  do_mirror({ parts: ids, plane, keep, along = [], room }) {
    const change = { shape: (s) => s.mirror(plane.normal, plane.origin), place: (p, card) => mirrored(p, plane, sameSides(card)) };
    if (keep !== 'joined') return this.changed(ids, keep === 'both', change, { along, room });
    let { parts } = this;
    for (const id of ids) {
      const part = this.own(id);
      const result = joinHalves(this.cad, part.shape, reflect(part.shape, plane));
      if (this.solidsOf(result).length > 1) throw new ModelError('The two halves don’t touch. Move the mirror, or keep both parts.');
      parts = this.swap(part, result, parts);
    }
    // Half a car becomes a whole one: its motor is there twice then.
    return { parts: [...parts, ...this.copiesOf(along.map((id) => this.part(id)), change)], select: { parts: ids } };
  }

  /** Cut whole parts in two along a plane. keep: 'both', or only the 'front' (where the normal points) or 'back'. */
  do_split({ parts: ids, plane, keep }) {
    let { parts } = this;
    const made = [];
    for (const id of ids) {
      const part = this.own(id);
      const back = { ...plane, normal: plane.normal.map((v) => -v) };
      const halves = [plane, back].map((p) => overlap(this.cad, part.shape, this.halfSpace(part, p)));
      if (halves.some((h) => !this.solidsOf(h).length)) throw new ModelError('The cut has to go through the part. Move the blue sheet.');
      const wanted = keep === 'both' ? halves : [halves[keep === 'front' ? 0 : 1]];
      const [first, ...others] = wanted.flatMap((h) => this.solidsOf(h));
      const pieces = [{ ...part, shape: first }, ...others.map((s) => this.alike(part, s, 'Part'))];
      made.push(...pieces);
      parts = parts.flatMap((p) => (p.id === id ? pieces : [p]));
    }
    return { parts, select: { parts: made.map((p) => p.id) } };
  }

  /** Copy one side of parts over the other. The side the normal points to is kept. */
  do_symmetric({ parts: ids, mirror }) {
    let { parts } = this;
    for (const id of ids) {
      const part = this.part(id);
      if (part.real || part.of || this.otherSide(part, mirror)) continue; // fine already
      const half = overlap(this.cad, part.shape, this.halfSpace(part, mirror));
      if (!this.solidsOf(half).length) continue; // all of it is on the other side
      parts = this.swap(part, joinHalves(this.cad, half, reflect(half, mirror)), parts);
    }
    if (parts === this.parts) throw new ModelError('There is nothing to copy over from this side.');
    return { parts };
  }

  /** A block that covers everything of a part on one side of the plane. */
  halfSpace(part, { origin, normal }) {
    const [min, max] = part.shape.boundingBox.bounds;
    const middle = add(min, max).map((v) => v / 2);
    const away = dot(sub(middle, origin), normal);
    const size = 2 * (length(sub(max, min)) + Math.abs(away)) + 10;
    return this.sketch({ kind: 'rectangle', x: 0, y: 0, width: size, height: size },
      flatFrame(add(middle, normal, -away), normal)).extrude(size);
  }

  /** change: { shape(shape), place(place, card) }: the same movement, once for each kind of part. */
  changed(ids, copy, change, { along = [], room } = {}) {
    const chosen = [...ids, ...along].map((id) => this.part(id));
    if (copy) {
      const made = this.copiesOf(chosen, change);
      return this.withRoomFor(made, room, { parts: [...this.parts, ...made], select: { parts: made.slice(0, ids.length).map((p) => p.id) } });
    }
    return { parts: this.parts.map((p) => (chosen.includes(p) ? this.movedPart(p, change) : p)), select: { parts: ids } };
  }

  movedPart(part, change) {
    // An actuator goes to its new place as a whole. In a mirror too: like a servo, it isn't built the other way round.
    if (part.of) return this.carriedPart(part, movement(part.of.place, change.place(part.of.place, partOf(part.of.act))));
    if (!part.real) return { ...part, shape: change.shape(part.shape.clone()), ...magnetWay(part, (way) => change.place(looking(way), null).z) };
    const card = partOf(part.real);
    const place = change.place(part.place, card);
    return { ...part, place, shape: fitShape(this.cad, card, place) };
  }

  /** by: a movement of the whole room, see library/place.js. */
  carriedPart(part, by) {
    const of = part.of && { of: { ...part.of, place: carried(part.of.place, by) } };
    if (!part.real) return { ...part, ...of, shape: atPlace(part.shape.clone(), by), ...magnetWay(part, (way) => wayOf(by, way)) };
    const place = carried(part.place, by);
    return { ...part, ...of, place, shape: fitShape(this.cad, partOf(part.real), place) };
  }

  copiesOf(parts, change) {
    const copies = new Map(); // a copy of an actuator is one of its own
    const names = new Set(this.parts.map((p) => p.of?.name));
    const own = (of) => {
      if (!copies.has(of.copy)) {
        // "Knee", "Knee 2", "Knee 3"; but the 40 of "Lift 40" belongs to its name
        const base = partOf(of.act)?.name === of.name ? of.name : of.name.replace(/ \d+$/, '');
        let name = base;
        for (let n = 2; names.has(name); n++) name = `${base} ${n}`;
        names.add(name);
        copies.set(of.copy, { copy: this.nextId++, name });
      }
      return { ...of, ...copies.get(of.copy) };
    };
    return hung(parts.map((p) => { const made = this.copyOf(p, change); return [p, p.of ? { ...made, of: own(made.of) } : made]; }));
  }

  copyOf(part, change) {
    if (part.of) return { ...this.movedPart(part, change), id: this.nextId++ };
    const { shape, place, magnet } = this.movedPart(part, change);
    return part.real ? { ...part, id: this.nextId++, shape, place } : this.alike({ magnet, material: part.material }, shape, 'Copy');
  }

  /** The shape without what stands in the way, or null if nothing does. air: give it air also where it only touches. */
  withRoom(shape, rooms, place, air) {
    const at = (solid) => placedSolid(this.cad, solid, place);
    const near = rooms.map(({ solid, of }) => ({ tool: at(solid), of })).filter(({ tool }) => boxesMeet(tool, shape));
    // WHY: the ears of a servo lie on your part. Air around the ears would sink them in a bit.
    // So only what is really in the way gets air. If nothing is, it just needs more air.
    const inWay = near.filter(({ of }) => !of || this.cad.measureVolume(shape.clone().intersect(at(of), { simplify: false })) > 0.01);
    const tools = !air || inWay.some(({ of }) => of) ? inWay : near;
    if (!tools.length) return null;
    const left = withoutSeams(this.cad, tools.reduce((rest, { tool }) => rest.cut(tool, { simplify: false }), shape.clone()));
    return this.cad.measureVolume(shape) - this.cad.measureVolume(left) < 0.01 ? null : left;
  }

  // ---- Real parts from the library --------------------------------------------------

  /** Copies of real parts get the same room that the first ones had. */
  withRoomFor(made, wanted, done) {
    const each = made.filter((p) => !p.of || made.find((q) => q.of?.copy === p.of.copy) === p); // an actuator counts once
    return wanted ? each.reduce((now, { id, room, of }) => ({ ...this.withRoomToo({ ...now, select: { parts: [id] } }, of ? of.room : room), select: done.select }), done) : done;
  }

  /** The same step, and right after it room for these parts, if they stand in the way of your own. */
  withRoomToo({ parts, select }, room) {
    if (!room) return { parts, select };
    try {
      return this.makeRoom(parts, select.parts, room, false);
    } catch (error) {
      if (error instanceof ModelError) return { parts, select }; // it touches nothing: fine
      throw error;
    }
  }

  /** Add one. real: its id in the library. room: see do_room, or nothing. on: the part it sits on, see riders.js. */
  do_real({ real, place = HERE, room, on, mirror }) {
    const places = [place];
    const other = mirror && mirrored(place, mirror, sameSides(partOf(real)));
    if (other && length(sub(other.at, place.at)) > SMALLEST) places.push(other); // else it stands in the middle
    const card = partOf(real);
    const made = places.flatMap((p) => (card?.made ? this.built(card, p, on) : [{ ...this.realPart(real, p), on }]));
    return this.withRoomToo({ parts: [...this.parts, ...made], select: { parts: made.map((p) => p.id) } }, room);
  }

  /** Several real parts at once, each with its room. list: [{ real, place, on }], see electronics.js. */
  do_electronics({ list, room }) {
    const made = list.map(({ real, place, on }) => ({ ...this.realPart(real, place), on, room }));
    return this.withRoomFor(made, true, { parts: [...this.parts, ...made], select: { parts: made.map((p) => p.id) } });
  }

  // ---- Saved actuators -----------------------------------------------------------------
  // part.of = { act: its id in the library, name, copy, key, place, room?, joins? }: this part belongs to
  // copy number "copy" of an actuator, which stands at "place". All its parts always move together.
  // While you change one, its parts have the same as part.was.

  /** All parts of an actuator from the library, at a place. ids: Map of key → id, to keep the ids of old ones. */
  built(card, place, on, { ids = new Map(), copy = this.nextId++, name, room } = {}) {
    const taken = new Set(this.parts.map((p) => p.of?.name));
    let called = name ?? card.name;
    for (let n = 2; !name && taken.has(called); n++) called = `${card.name} ${n}`;
    for (const { key } of card.made) if (!ids.has(key)) ids.set(key, this.nextId++);
    return card.made.map((p, i) => {
      const of = { act: card.id, name: called, copy, key: p.key, place, ...(room && { room }), ...(!i && card.joins && { joins: card.joins }) };
      const mine = { id: ids.get(p.key), name: p.name, on: ids.get(p.on) ?? on, room: p.room, of, ...(p.holds && { holds: p.holds.filter((k) => ids.has(k)).map((k) => ids.get(k)) }) };
      if (!p.real) return { ...mine, ...(p.material && { material: p.material }), shape: atPlace(this.masterOf(card.id, p).clone(), place), ...magnetWay(p, (way) => wayOf(place, way)) };
      const where = carried(p.place, place);
      return { ...mine, real: p.real, place: where, shape: fitShape(this.cad, partOf(p.real), where) };
    });
  }

  /** The shape in a recipe, read once: a finger that drags asks for it many times. */
  masterOf(act, { key, shape }) {
    const name = `${act} ${key}`;
    if (!this.masters.has(name)) this.masters.set(name, this.cad.deserializeShape(shape));
    return this.masters.get(name);
  }

  /** The shapes of own parts as text, seen from this place: for the recipe of an actuator. */
  pack(ids, place) {
    return ids.map((id) => {
      const { real, shape } = this.part(id);
      return real ? null : atPlace(shape.clone(), movement(place, HERE)).serialize();
    });
  }

  /**
   * From now on these parts are the actuator "real" of the library. keys: which part of its recipe each is.
   * follow: the id of the one it was before: all others of that kind in the model change too.
   */
  do_group({ parts: ids, keys, real, place, follow = null }) {
    const card = partOf(real);
    if (!card?.made) throw new ModelError('This actuator isn’t in the library.');
    const copy = this.nextId++;
    const was = ids.map((id) => this.part(id).was).find(Boolean);
    const { room } = was ?? {};
    const name = was && follow !== null && partOf(was.act)?.name !== was.name ? was.name : card.name; // "Left knee" stays that
    let parts = this.parts.map((p) => {
      const i = ids.indexOf(p.id);
      if (i < 0) return p;
      const { was: _, ...rest } = p;
      return { ...rest, of: { act: real, name, copy, key: keys[i], place, ...(room && { room }), ...(!i && card.joins && { joins: card.joins }) } };
    });
    if (follow !== null) parts = this.remade(parts, follow, card, copy);
    return { parts, select: { parts: ids } };
  }

  /** All actuators "from" in the model become "real": other numbers in "Make an actuator". */
  do_remake({ from, real }) {
    const card = partOf(real);
    if (!card?.made) throw new ModelError('This actuator isn’t in the library.');
    const old = new Set(this.parts.filter((p) => p.of?.act === from).map((p) => p.of.copy));
    if (!old.size) throw new ModelError('This actuator isn’t in the model.');
    const parts = this.remade(this.parts, from, card);
    const [first] = old;
    return { parts, select: { parts: parts.filter((p) => p.of?.copy === first).map((p) => p.id) } };
  }

  /** The parts, with every copy of the actuator "from" built like this card says. except: the copy that already is. */
  remade(all, from, card, except = null) {
    let parts = all;
    const others = new Set(parts.filter((p) => p.of?.act === from && p.of.copy !== except).map((p) => p.of.copy));
    for (const copy of others) {
      const old = parts.filter((p) => p.of?.copy === copy); // looked up now: one may sit on another, and that one moved
      const { of } = old[0];
      const inside = old.map((p) => p.id);
      const host = old.find((p) => p.on !== undefined && !inside.includes(p.on))?.on;
      const made = this.built(card, of.place, host, { ids: new Map(old.map((p) => [p.of.key, p.id])), copy: of.copy, name: renamed(of.name, partOf(from)?.name, card.name), room: of.room });
      const now = new Set(made.map((p) => p.id));
      const [first] = inside;
      parts = parts.flatMap((p) => (p.id === first ? made : inside.includes(p.id) ? []
        : [inside.includes(p.on) && !now.has(p.on) ? { ...p, on: made[0].id } : p])); // what sat on a part that is gone
      parts = this.withEnd(parts, old, made, partOf(from), card, of.place);
      parts = this.withRoomToo({ parts, select: { parts: [...now] } }, of.room).parts; // a bigger motor needs a bigger hole
    }
    return parts;
  }

  /** What sits on the end that moves goes where that end is now: a wider gearbox is higher, so its arm is too. */
  withEnd(parts, old, made, before, after, place) {
    if (!before?.moves || !after.moves) return parts;
    const shift = wayOf(place, sub(after.moves.at, before.moves.at));
    if (length(shift) < SMALLEST) return parts;
    const ends = made.filter((p) => /^(Output|Table)/.test(p.name) && old.some((q) => q.id === p.id && q.name === p.name)).map((p) => p.id);
    const mine = made.map((p) => p.id);
    const above = parts.filter((p) => ends.includes(p.on) && !mine.includes(p.id)).map((p) => p.id);
    if (!above.length) return parts;
    const moved = new Set([...above, ...ridersOf(new Map(parts.map((p) => [p.id, p])), above)].filter((id) => !mine.includes(id)));
    const by = { ...HERE, at: shift };
    return parts.map((p) => (!moved.has(p.id) ? p
      : { ...p, shape: atPlace(p.shape.clone(), by), ...(p.place && { place: carried(p.place, by) }), ...(p.of && { of: { ...p.of, place: carried(p.of.place, by) } }) }));
  }

  /** Its parts can be changed one by one again. */
  do_loosen({ copy }) { return { parts: this.loose(copy), select: null }; }

  loose(copy, parts = this.parts) {
    return parts.map((p) => { if (p.of?.copy !== copy) return p; const { of, ...rest } = p; return { ...rest, was: of }; });
  }

  /** Put a real part somewhere else. real: only if its size changes too. */
  do_place({ part: id, place, real, room, on, along = [] }) {
    const part = this.part(id);
    if (part.of) {
      const { copy } = part.of;
      const all = this.parts.filter((p) => p.of?.copy === copy).map((p) => p.id);
      const parts = this.takeAlong([...all, ...along], movement(part.of.place, place));
      return this.withRoomToo({ parts: parts.map((p) => (all.includes(p.id) && !all.includes(p.on) && on !== undefined ? { ...p, on } : p)), select: { parts: all } }, room);
    }
    if (!part.real) throw new ModelError('Only real parts can be put on something.');
    const next = { ...this.realPart(real ?? part.real, place), id, on: on ?? part.on, room: part.room };
    const parts = this.takeAlong(along, movement(part.place, place)).map((p) => (p.id === id ? next : p));
    return this.withRoomToo({ parts, select: { parts: [id] } }, room);
  }

  /** Another real part instead of these: a changed motor. Its shaft comes out where the old one did. */
  do_swap({ parts: ids, real }) {
    const next = partOf(real);
    if (!next) throw new ModelError('This part isn’t in the library.');
    const parts = this.parts.map((p) => {
      if (!ids.includes(p.id) || !p.real || p.of) return p;
      const old = partOf(p.real);
      const made = this.realPart(real, swapPlace(old, next, p.place));
      return { ...p, ...made, id: p.id, name: p.name === old.name ? next.name : p.name };
    });
    return { parts, select: { parts: ids } };
  }

  /** All parts, after these made the same movement (see movement() in library/place.js). */
  takeAlong(ids, by) {
    if (!ids.length) return this.parts;
    return this.changed(ids, false, { shape: (s) => atPlace(s, by), place: (p) => carried(p, by) }).parts;
  }

  /**
   * Put an own part against something. place: where its own middle and directions go, if they are
   * those of the room now (see library/place.js). joined: the part it becomes one with, or null.
   */
  do_against({ part: id, place, joined = null, on, along = [] }) {
    const part = this.own(id);
    const moved = { ...part, shape: atPlace(part.shape.clone(), place), on, ...magnetWay(part, (way) => wayOf(place, way)) };
    const parts = this.takeAlong(along, place);
    if (joined === null) return { parts: parts.map((p) => (p.id === id ? moved : p)), select: { parts: [id] } };
    const other = this.own(joined);
    const stuff = sameStuff([other, part]);
    const result = join(this.cad, other.shape, moved.shape);
    if (this.solidsOf(result).length > 1) throw new ModelError('These parts don’t touch each other here.');
    return { parts: this.swap({ ...other, ...stuff }, result, this.without([part], other, parts)), select: { parts: [joined] } };
  }

  /** Cut the space that real parts need out of the own parts around them. */
  do_room({ parts: ids, ...room }) {
    return this.makeRoom(this.parts, ids, room);
  }

  makeRoom(parts, ids, { space, screws, wires }, air = true) {
    if (!(space >= 0 && space <= 5)) throw new ModelError('The space around it must be between 0 and 5 mm.');
    const changed = new Set();
    const copies = new Set(parts.filter((p) => p.of && ids.includes(p.id)).map((p) => p.of.copy));
    parts = parts.map((p) => (copies.has(p.of?.copy) ? { ...p, of: { ...p.of, room: { space, screws, wires } } } : p.real && ids.includes(p.id) ? { ...p, room: { space, screws, wires } } : p));
    const makers = [...ids.map((id) => parts.find((p) => p.id === id)).filter((p) => p?.real && !p.of),
      ...[...copies].map((copy) => parts.find((p) => p.of?.copy === copy).of).map(({ act, place }) => ({ real: act, place }))];
    for (const part of makers) {
      const card = partOf(part.real);
      if (!card) continue;
      const rooms = roomFor(card, { space, screws, wires });
      for (const own of parts.filter((p) => !p.real && !p.of)) {
        const left = this.withRoom(own.shape, rooms, part.place, air);
        if (!left) continue;
        parts = this.swap(own, left, parts);
        changed.add(own.id);
      }
    }
    if (!changed.size) throw new ModelError('It touches nothing yet. First put it on or into one of your own parts.');
    return { parts, select: { parts: ids } };
  }

  centreOf(ids) {
    const boxes = ids.map((id) => this.part(id).shape.boundingBox.bounds);
    return [0, 1, 2].map((i) =>
      (Math.min(...boxes.map((b) => b[0][i])) + Math.max(...boxes.map((b) => b[1][i]))) / 2);
  }

  do_join({ parts }) {
    const [first, ...others] = parts.map((id) => this.own(id));
    if (!others.length) throw new ModelError('Choose at least two parts.');
    const stuff = sameStuff([first, ...others]);
    const result = others.reduce((all, p) => join(this.cad, all, p.shape), first.shape);
    if (this.solidsOf(result).length > 1) throw new ModelError('These parts don’t touch each other.');
    return { parts: this.swap({ ...first, ...stuff }, result, this.without(others, first)), select: { parts: [first.id] } };
  }

  /** All parts but these, which became one with another. What sat on them sits on that one now. */
  without(gone, whole, parts = this.parts) {
    const ids = gone.map((g) => g.id);
    const stays = (id) => (ids.includes(id) ? whole.id : id);
    return parts.filter((p) => !gone.includes(p)).map((p) => ((p !== whole && ids.includes(p.on)) || p.holds?.some((id) => ids.includes(id))
      ? { ...p, ...(p !== whole && { on: stays(p.on) }), ...(p.holds && { holds: [...new Set(p.holds.map(stays))].filter((id) => id !== p.id) }) } : p));
  }

  /** The first part stays; the others are cut out of it and disappear, unless keep. Real ones stay: you still need them. */
  do_cut({ parts, keep = false }) {
    const [first, ...others] = parts.map((id) => this.part(id)).sort((a, b) => Boolean(a.real ?? a.of) - Boolean(b.real ?? b.of));
    if (first.real || first.of) throw new ModelError(REAL);
    if (!others.length) throw new ModelError('Choose at least two parts.');
    const result = others.reduce((left, p) => cut(this.cad, left, p.shape), first.shape);
    const rest = this.parts.filter((p) => keep || p.real || p.of || !others.includes(p));
    return { parts: this.swap(first, result, rest), select: { parts: [first.id] } };
  }

  /** Keep only what all chosen parts have in common. */
  do_overlap({ parts }) {
    const [first, ...others] = parts.map((id) => this.own(id));
    if (!others.length) throw new ModelError('Choose at least two parts.');
    const result = others.reduce((left, p) => overlap(this.cad, left, p.shape), first.shape);
    if (!this.solidsOf(result).length) throw new ModelError('These parts don’t overlap.');
    const rest = this.parts.filter((p) => !others.includes(p));
    return { parts: this.swap(first, result, rest), select: { parts: [first.id] } };
  }

  /** These become magnets or iron, or plastic again if magnet is null: see library/ownMagnet.js. */
  /** See attach.js. */
  do_attach(step) { return attach(this, step); }

  do_magnet({ parts: ids, magnet }) {
    for (const id of ids) this.own(id);
    const now = cleanMagnet(magnet);
    const parts = this.parts.map((p) => {
      if (!ids.includes(p.id)) return p;
      const { magnet: _, ...rest } = p;
      return { ...rest, shape: withoutSeams(this.cad, p.shape.clone()), ...(now && { magnet: now }) }; // a new shape: the page asks for pictures of those only
    });
    return { parts, select: { parts: ids } };
  }

  /** What they are made of: an id from parts/materials.js, or numbers of your own. Nothing about the shape changes. */
  do_material({ parts: ids, material }) {
    const now = cleanMaterial(material);
    if (!now) throw new ModelError('This material isn’t in the library.');
    return { parts: this.parts.map((p) => {
      if (!ids.includes(p.id) || p.real) return p;
      const { magnet, ...rest } = p; // a magnet that becomes wood isn’t a magnet any more, and then it looks different too
      return { ...rest, material: now, ...(magnet && { shape: withoutSeams(this.cad, p.shape.clone()) }) };
    }), select: { parts: ids } };
  }

  do_rename({ part: id, name }) {
    const text = name.trim().slice(0, 60);
    if (!text) throw new ModelError('A part needs a name.');
    const { of } = this.part(id);
    if (of) return { parts: this.parts.map((p) => (p.of?.copy === of.copy ? { ...p, of: { ...p.of, name: text } } : p)), select: { parts: this.parts.filter((p) => p.of?.copy === of.copy).map((p) => p.id) } };
    return { parts: this.parts.map((p) => (p.id === id ? { ...p, name: text } : p)), select: { parts: [id] } };
  }

  do_delete({ parts }) {
    return { parts: this.parts.filter((p) => !parts.includes(p.id)) };
  }

  // ---- Measuring ---------------------------------------------------------------

  /** a and b: { part }, { part, face } or { part, edge }. Changes nothing. */
  measure(a, b) {
    const [one, two] = [a, b].map(({ part: id, face, edge }) => {
      const { shape } = this.part(id);
      if (face !== undefined) return shape.faces.find((f) => f.hashCode === face);
      return edge === undefined ? shape : shape.edges.find((e) => e.hashCode === edge);
    });
    if (!one || !two) throw new ModelError('That is gone. Choose again.');
    return this.between(one, two);
  }

  /** The shortest way between two shapes: { distance, from, to }. */
  between(one, two) {
    const finder = new (this.cad.getOC()).BRepExtrema_DistShapeShape();
    finder.LoadS1(one.wrapped);
    finder.LoadS2(two.wrapped);
    finder.Perform();
    if (!finder.IsDone() || !finder.NbSolution()) throw new ModelError('This can’t be measured.');
    const point = (p) => [p.X(), p.Y(), p.Z()];
    const answer = { distance: finder.Value(), from: point(finder.PointOnShape1(1)), to: point(finder.PointOnShape2(1)) };
    finder.delete();
    return answer;
  }

  // ---- Files -----------------------------------------------------------------------

  /** Text that load() understands. Exact shapes, not triangles. Of a real part only what it is and where. */
  /** ranges: see range.js. It is only kept with the model. */
  save(ranges) {
    return JSON.stringify({
      version: 2,
      ranges,
      own: specsOf(this.parts.map((p) => p.real)), // recipes of your own motors
      parts: this.parts.map(({ id, name, on, shape, real, place, room, of, was, magnet, holds, material }) => (real ? { id, name, on, real, place, room, of, was, holds } : { id, name, on, shape: shape.serialize(), of, was, magnet, holds, material })),
    });
  }

  /** Version 1 had no real parts and no ids. The ids matter now: the machine remembers things by them. */
  load(text) {
    const { version, parts, own } = JSON.parse(text);
    learn(own);
    if (version !== 1 && version !== 2) throw new ModelError('This model was saved by a newer version.');
    const made = parts.map(({ id, name, on, shape, real, place, room, of, was, magnet, holds, material }) => {
      const part = real ? this.realPart(real, place) : this.newPart(this.cad.deserializeShape(shape), 'Part');
      this.shapes.add(part.shape);
      return { ...part, name, id: id ?? part.id, on, room, ...(Array.isArray(holds) && { holds: holds.filter(Number.isInteger) }), ...(of && { of }), ...(was && { was }), ...(!real && cleanMagnet(magnet) && { magnet: cleanMagnet(magnet) }), ...(!real && material && cleanMaterial(material) && { material: cleanMaterial(material) }) };
    });
    this.nextId = Math.max(this.nextId, ...made.map((p) => Math.max(p.id, p.of?.copy ?? 0, p.was?.copy ?? 0) + 1));
    this.replace(made, { type: 'open' });
  }

  async openSTEP(blob) {
    let solids = [];
    try {
      solids = this.solidsOf(await this.cad.importSTEP(blob));
    } catch { /* the message below says it */ }
    if (!solids.length) throw new ModelError('No solid part found in this file.');
    const made = solids.map((s) => this.newPart(s, 'Part'));
    for (const { shape } of made) this.shapes.add(shape);
    this.replace([...this.parts, ...made], { type: 'open' });
  }

  /** Only what gets printed: your own parts, and gears. Magnets only if you chose them. */
  exportSTL(ids) {
    const printed = this.chosen(ids).filter((p) => (p.real ? partOf(p.real).print : !p.magnet || ids?.length));
    if (!printed.length) throw new ModelError('These are real parts. You buy them, so there is nothing to print.');
    const shapes = printed.map((p) => p.shape.clone());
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

  describe({ shape, real, place, magnet, material }) {
    if (!real) {
      const picture = { ...describe(this.cad, shape), ...(material && { material }) };
      return magnet ? { ...picture, magnet, colors: magnetColors(magnet, picture.faces) } : picture;
    }
    const card = partOf(real);
    if (!pictures.has(real)) {
      const at = fitShape(this.cad, card, HERE);
      const once = describeOnce(this.cad, at);
      at.delete();
      // Edges of a real part can't be rounded, so there is no use in tapping them.
      pictures.set(real, { ...once, edges: [], colors: hasPicture(card) ? null : faceColors(card, once, HERE) });
      if (pictures.size > MOST_PICTURES) pictures.delete(pictures.keys().next().value);
    }
    return { ...describeAt(pictures.get(real), shape, place), real, place };
  }
}

/** The magnet of a part after a movement. turn(way): where its north side looks then. */
const magnetWay = ({ magnet }, turn) => (magnet ? { magnet: { ...magnet, way: turn(magnet.way) } } : {});
/** A place that looks this way, so that a movement can turn it. */
const looking = (way) => { const { x, y } = flatFrame([0, 0, 0], way); return { at: [0, 0, 0], x, y, z: way }; };
/**
 * Two different materials can lie against each other, but they never become one part. A part that nobody
 * chose a material for takes that of the other one. Gives the material of all together.
 */
function sameStuff([first, ...others]) {
  const kind = (p) => p.magnet?.kind ?? null;
  if (others.some((p) => kind(p) !== kind(first))) throw new ModelError('A magnet or iron and something else can’t become one part. Leave them apart: on the Machine page they hold each other where they touch.');
  const all = [...new Map([first, ...others].filter((p) => p.material).map((p) => [JSON.stringify(p.material), p.material])).values()];
  if (all.length > 1) throw new ModelError(`${all.slice(0, 2).map((m) => cardOf(m).name).join(' and ')} can’t become one part. Leave them apart: on the Machine page they hold each other where they touch.`);
  return all.length ? { material: all[0] } : {};
}

export const GROUND = flatFrame([0, 0, 0], [0, 0, 1]);


/** Which of its own directions has two equal sides? Servos: y. See mirrored() in library/place.js. */
function sameSides(card) {
  if (!card) return 'y'; // an actuator that this device doesn't know
  const solids = solidsOf(card).map(limitsOf);
  const uneven = (i) => Math.max(...solids.map(({ min, max }) => {
    const [a, b] = [-max[i], -min[i]];
    return Math.min(...solids.map((o) => Math.max(...[0, 1, 2].map((k) => (k === i ? Math.abs(o.min[k] - a) + Math.abs(o.max[k] - b) : Math.abs(o.min[k] - min[k]) + Math.abs(o.max[k] - max[k]))))));
  }));
  // What turns must still come out on the right side: so never along its own axis
  const along = card.made && card.moves ? card.moves.axis.findIndex((v) => Math.abs(v) > 0.9) : 2;
  const [first, second] = [0, 1, 2].filter((i) => i !== along); // of the usual parts, x and y
  return uneven(first) < uneven(second) - 0.01 ? 'xyz'[first] : 'xyz'[second];
}

function boxesMeet(a, b) {
  const [[p, q], [r, s]] = [a, b].map((shape) => shape.boundingBox.bounds);
  return [0, 1, 2].every((i) => p[i] < s[i] && r[i] < q[i]);
}

/** Does this wall run along x, y or z, so that cutting it anywhere gives the same line? */
function runsAlong(face, axis) {
  const spots = face.geomType === 'PLANE' ? [undefined] : [0.1, 0.5, 0.9].flatMap((u) => [0.1, 0.5, 0.9].map((v) => face.pointOnSurface(u, v)));
  return spots.every((spot) => Math.abs(face.normalAt(spot).toTuple()[axis]) < 1e-6);
}

function positive(...sizes) {
  // Far below this the CAD engine takes two edges for one. What is only hard to print gets a warning, see warnings.js
  if (!sizes.every((s) => s >= 0.01 && s <= 10000)) throw new ModelError('This can’t be drawn: sizes go from 0.01 mm to 10 metres.');
}

/** A flat drawing of one shape, see shapes.js. */
function drawing(cad, shape) {
  if (shape.kind === 'circle') {
    positive(shape.diameter);
    return cad.drawCircle(shape.diameter / 2).translate(shape.x, shape.y);
  }
  if (shape.kind === 'slot') {
    positive(shape.width);
    if (!(shape.length - shape.width >= 0.01)) throw new ModelError('A slot must be longer than it is wide.');
    const [left, right] = slotEnds(shape);
    const along = sub([...right, 0], [...left, 0]).map((v) => v / (shape.length - shape.width));
    const r = shape.width / 2;
    const at = ([x, y], u, v) => [x + r * (u * along[0] - v * along[1]), y + r * (u * along[1] + v * along[0])];
    return cad.draw(at(left, 0, -1)).lineTo(at(right, 0, -1)).threePointsArcTo(at(right, 0, 1), at(right, 1, 0))
      .lineTo(at(left, 0, 1)).threePointsArcTo(at(left, 0, -1), at(left, -1, 0)).close();
  }
  if (shape.kind === 'rectangle') positive(shape.width, shape.height);
  if (shape.kind === 'polygon') {
    positive(shape.size);
    if (!(Number.isInteger(shape.sides) && shape.sides >= 3 && shape.sides <= 12)) throw new ModelError('A polygon has 3 to 12 sides.');
  }
  const points = corners(shape);
  if (linesCross(shape.kind === 'outline' ? bentPoints(points, true) : points)) throw new ModelError('The lines of this outline cross each other.');
  const flat = ([x, y]) => [x, y];
  const to = (pen, p, i) => (p[2] ? pen.threePointsArcTo(flat(p), bendPoint(points[i], p, p[2])) : pen.lineTo(flat(p)));
  const [start, ...rest] = points;
  const pen = rest.reduce(to, cad.draw(flat(start)));
  return start[2] ? to(pen, start, points.length - 1).close() : pen.close();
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

/** "Knee 2" → "Elbow 2" if "Knee" becomes "Elbow". A name of its own stays. */
const renamed = (name, from, to) => (from && name.startsWith(from) && /^( \d+)?$/.test(name.slice(from.length)) ? to + name.slice(from.length) : name);
