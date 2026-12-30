// tools.js — the tools of the modelling page. Each tool turns numbers into one step for
// the modeler (see modeler.js), and says which numbers and arrows the page should show.
//
// A tool is { title, note, choices, fields, arrows, step }:
//   choices: [{ key, label, options }]   a row of buttons
//   fields:  [{ key, label, unit, min, step }]   numbers you can type
//   step():  the step to do, or null while there is nothing to do yet
// "values" holds the numbers. The page changes them and asks for step() again.

import { add, cross, dot, fromFrame, length, sub, unit } from './vec.js';

const middle = ({ min, max }) => min.map((v, i) => (v + max[i]) / 2);
const signed = (v) => Math.abs(v) > 1e-6;

export function boxTool(place) {
  return {
    title: 'New box',
    fit: true, // see all of it when it appears
    values: { width: 40, depth: 40, height: 20, x: place(40), y: 0 },
    fields: [
      { key: 'width', label: 'Width', min: 0.1 }, { key: 'depth', label: 'Depth', min: 0.1 },
      { key: 'height', label: 'Height', min: 0.1 }, { key: 'x', label: 'Middle, X' }, { key: 'y', label: 'Middle, Y' },
    ],
    step() { return { type: 'box', ...this.values }; },
  };
}

export function cylinderTool(place) {
  return {
    title: 'New cylinder',
    fit: true,
    values: { diameter: 20, height: 20, x: place(20), y: 0 },
    fields: [
      { key: 'diameter', label: 'Diameter', min: 0.1 }, { key: 'height', label: 'Height', min: 0.1 },
      { key: 'x', label: 'Middle, X' }, { key: 'y', label: 'Middle, Y' },
    ],
    step() { return { type: 'cylinder', ...this.values }; },
  };
}

export function pushTool(part, face) {
  const round = face.kind === 'round';
  return {
    title: round ? (face.hole ? 'Hole size' : 'Post size') : 'Push or pull',
    note: round ? 'Drag the arrow, or type the diameter.' : 'Drag the arrow. Out adds material, in removes it.',
    // For round faces people think in diameters, not in how far the surface moves.
    values: round ? { diameter: face.diameter } : { distance: 0 },
    fields: [round ? { key: 'diameter', label: 'Diameter', min: 0.2 } : { key: 'distance', label: 'Distance' }],
    get distance() {
      if (!round) return this.values.distance;
      return ((this.values.diameter - face.diameter) / 2) * (face.hole ? -1 : 1);
    },
    arrows() {
      return [{
        at: () => add(face.centre, face.normal, this.distance),
        direction: face.normal,
        value: () => this.distance,
        onDrag: (mm) => (round
          ? { diameter: Math.max(0.2, face.diameter + 2 * mm * (face.hole ? -1 : 1)) }
          : { distance: mm }),
      }];
    },
    step() {
      return signed(this.distance) ? { type: 'push', part, face: face.id, distance: this.distance } : null;
    },
  };
}

/** picture: the part's description, to find where the edge is. */
export function edgeTool(part, edges, picture) {
  const { start, count } = picture.edges.find((e) => e.id === edges[0]);
  const point = (n) => Array.from(picture.lines.subarray(3 * n, 3 * n + 3));
  const half = start + 2 * Math.floor(count / 4);
  const [a, b] = [point(half), point(half + 1)];
  const at = count > 2 ? a : add(a, b).map((v) => v / 2);
  // Point away from the part, and straight off the edge.
  const along = unit(sub(b, a));
  let out = sub(at, middle(picture));
  out = add(out, along, -dot(out, along));
  const direction = length(out) > 1e-3 ? unit(out) : unit(cross(along, [0.3, 0.5, 0.8]));
  return {
    title: 'Round or bevel',
    note: 'Drag the arrow. Tap more edges of this part to do them together.',
    edges,
    part,
    values: { style: 'round', size: 0 },
    choices: [{ key: 'style', label: 'Kind', options: [['round', 'Round'], ['bevel', 'Bevel']] }],
    fields: [{ key: 'size', label: 'Size', min: 0 }],
    arrows() {
      return [{ at: () => at, direction, value: () => this.values.size, onDrag: (mm) => ({ size: Math.max(0, mm) }) }];
    },
    step() {
      const { style, size } = this.values;
      return size > 0 && this.edges.length ? { type: 'edges', part, edges: [...this.edges], style, size } : null;
    },
  };
}

/** Give drawings a thickness. part: the part they were drawn on, or null for the ground. */
export function extrudeTool(frame, part, shapes) {
  const first = shapes[0];
  const centre = first.kind === 'outline'
    ? first.points.reduce((sum, p) => add(sum, p), [0, 0]).map((v) => v / first.points.length)
    : [first.x, first.y];
  const spot = fromFrame(frame, centre);
  const onPart = part !== null;
  return {
    title: onPart ? 'Add or cut' : 'Height',
    note: onPart ? 'Drag the arrow out to add material, or in to cut.' : 'Drag the arrow, or type a height.',
    values: { mode: 'add', distance: 10 },
    choices: onPart ? [{ key: 'mode', label: 'What to do', options: [['add', 'Add'], ['cut', 'Cut'], ['through', 'Cut through']] }] : [],
    get fields() {
      if (this.values.mode === 'through') return [];
      return [{ key: 'distance', label: this.values.mode === 'cut' ? 'Depth' : 'Height', min: onPart ? 0 : undefined }];
    },
    get depth() { return this.values.mode === 'cut' ? -this.values.distance : this.values.distance; },
    arrows() {
      return [{
        at: () => add(spot, frame.normal, this.values.mode === 'through' ? 0 : this.depth),
        direction: frame.normal,
        value: () => (this.values.mode === 'through' ? 0 : this.depth),
        onDrag: (mm) => (onPart ? { mode: mm < 0 ? 'cut' : 'add', distance: Math.abs(mm) } : { distance: mm }),
      }];
    },
    step() {
      const through = this.values.mode === 'through';
      if (!through && !signed(this.values.distance)) return null;
      return { type: 'extrude', frame, part, shapes, distance: through ? 0 : this.depth, through };
    },
  };
}

export function moveTool(parts, box, copy) {
  const centre = middle(box);
  return {
    title: copy ? 'Place the copy' : 'Move',
    fit: copy,
    note: 'Drag an arrow, or type how far.',
    values: { x: copy ? Math.ceil(box.max[0] - box.min[0]) + 10 : 0, y: 0, z: 0 },
    fields: ['x', 'y', 'z'].map((key) => ({ key, label: `${key.toUpperCase()}` })),
    arrows() {
      return ['x', 'y', 'z'].map((key, i) => ({
        at: () => add(centre, [this.values.x, this.values.y, this.values.z]),
        direction: [0, 1, 2].map((k) => (k === i ? 1 : 0)),
        color: key,
        value: () => this.values[key],
        onDrag: (mm) => ({ [key]: mm }),
      }));
    },
    step() {
      const { x, y, z } = this.values;
      return copy || signed(x) || signed(y) || signed(z) ? { type: 'move', parts, x, y, z, copy } : null;
    },
  };
}

const AXIS_CHOICE = [['x', 'X'], ['y', 'Y'], ['z', 'Z']];

export function rotateTool(parts) {
  return {
    title: 'Turn',
    note: 'Turns around the middle of what you chose. Z is the upright axis.',
    values: { axis: 'z', angle: 0 },
    choices: [{ key: 'axis', label: 'Around', options: AXIS_CHOICE }],
    fields: [{ key: 'angle', label: 'Angle', unit: 'degrees', step: 15 }],
    step() { return this.values.angle % 360 ? { type: 'rotate', parts, ...this.values } : null; },
  };
}

/** A mirror across x, y or z, standing at this place on that axis. */
export function planeAcross(axis, at) {
  const normal = [0, 1, 2].map((i) => ('xyz'[i] === axis ? 1 : 0));
  return { origin: normal.map((v) => v * at), normal };
}

export function mirrorTool(parts, box) {
  const i = (axis) => 'xyz'.indexOf(axis);
  return {
    title: 'Mirror',
    fit: true,
    face: null, // the flat face that was tapped, as { centre, normal }
    get note() {
      if (this.values.where !== 'face') return 'The blue sheet is the mirror. Tap a flat face to use that as the mirror instead.';
      return this.face ? 'The blue sheet is the mirror. Tap another face to change it.' : 'Now tap the flat face that should be the mirror.';
    },
    values: { where: 'side', axis: 'x', keep: 'both', at: box.max[0] },
    get choices() {
      return [
        { key: 'where', label: 'Where the mirror stands', options: [['side', 'At its side'], ['middle', 'In its middle'], ['face', 'On a face']] },
        ...(this.values.where === 'face' ? [] : [{ key: 'axis', label: 'Direction', options: AXIS_CHOICE }]),
        { key: 'keep', label: 'Keep', options: [['both', 'Two parts'], ['joined', 'Join as one'], ['mirrored', 'Only new']] },
      ];
    },
    get fields() { return this.values.where === 'face' ? [] : [{ key: 'at', label: 'Mirror at' }]; },
    changed(key) {
      if (key !== 'axis' && key !== 'where') return;
      const n = i(this.values.axis);
      this.values.at = this.values.where === 'middle' ? (box.min[n] + box.max[n]) / 2 : box.max[n];
    },
    useFace(face) {
      this.face = face;
      this.values.where = 'face';
      this.fit = true;
    },
    get plane() {
      if (this.values.where !== 'face') return planeAcross(this.values.axis, this.values.at);
      return this.face && { origin: this.face.centre, normal: this.face.normal };
    },
    step() {
      return this.plane ? { type: 'mirror', parts, plane: this.plane, keep: this.values.keep } : null;
    },
  };
}
