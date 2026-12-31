// tools.js — the tools of the modelling page. Each tool turns numbers into one step for
// the modeler (see modeler.js), and says which numbers and arrows the page should show.
//
// A tool is { title, note, choices, fields, arrows, step }:
//   choices: [{ key, label, options }]   a row of buttons
//   fields:  [{ key, label, unit, min, step }]   numbers you can type
//   step():  the step to do, or null while there is nothing to do yet
//   limit:   the key of the field that can be too big; then the page offers what does fit
//   sizes(): the numbers that also stand on the model, see dimensions.js
//   quick:   ready with one size typed on the model, so ✓ there does the step
//   idle:    opened by itself when you chose something. As long as step() is null it is only an offer
//   catches: { box, others }: while dragging, x, y and z catch on what lines up, see align.js
// "values" holds the numbers. The page changes them and asks for step() again.

import { boxLines, diameterLines, endFaces, SIDES, sidesMoving, thicknessAt, thicknessLines } from './dimensions.js';
import { centreOf } from './shapes.js';
import { add, cross, dot, fromFrame, length, sub, unit } from './vec.js';

const middle = ({ min, max }) => min.map((v, i) => (v + max[i]) / 2);
const signed = (v) => Math.abs(v) > 1e-6;
/** A size that is simply one of the tool's values. rest: see dimensions.js */
const sizeOf = (values, key, label, rest) => ({ label, value: () => values[key], set: (v) => ({ [key]: v }), ...rest });

/** While you didn't choose a place yourself, a new part stays beside the others, however large it gets. */
function besideOthers(tool, place, size) {
  let last = tool.values.x;
  tool.changed = () => {
    if (tool.values.x !== last) return;
    last = place(tool.values[size]);
    tool.values.x = last;
  };
  return tool;
}

export function boxTool(place) {
  return besideOthers({
    title: 'New box',
    fit: true, // see all of it when it appears
    values: { width: 40, depth: 40, height: 20, x: place(40), y: 0 },
    fields: [
      { key: 'width', label: 'Width', min: 0.1 }, { key: 'depth', label: 'Depth', min: 0.1 },
      { key: 'height', label: 'Height', min: 0.1 }, { key: 'x', label: 'Middle, X' }, { key: 'y', label: 'Middle, Y' },
    ],
    sizes() {
      const { values } = this;
      const box = () => {
        const { width: w, depth: d, height, x, y } = values;
        return { min: [x - w / 2, y - d / 2, 0], max: [x + w / 2, y + d / 2, height] };
      };
      return ['width', 'depth', 'height'].map((key, i) =>
        sizeOf(values, key, SIDES[i].label, { min: 0.1, lines: () => boxLines(box(), i) }));
    },
    step() { return { type: 'box', ...this.values }; },
  }, place, 'width');
}

export function cylinderTool(place) {
  return besideOthers({
    title: 'New cylinder',
    fit: true,
    values: { diameter: 20, height: 20, x: place(20), y: 0 },
    fields: [
      { key: 'diameter', label: 'Diameter', min: 0.1 }, { key: 'height', label: 'Height', min: 0.1 },
      { key: 'x', label: 'Middle, X' }, { key: 'y', label: 'Middle, Y' },
    ],
    sizes() {
      const { values } = this;
      const upright = () => {
        const { diameter, height, x, y } = values;
        return [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => {
          const [px, py] = [x + (a * diameter) / 2, y + (b * diameter) / 2];
          return { from: [px, py, 0], to: [px, py, height], out: [a, b, 0] };
        });
      };
      return [
        sizeOf(values, 'diameter', 'Diameter', {
          min: 0.1, prefix: '⌀ ', lines: () => diameterLines([values.x, values.y, 0], [0, 0, 1], values.height, values.diameter),
        }),
        sizeOf(values, 'height', 'Height', { min: 0.1, lines: upright }),
      ];
    },
    step() { return { type: 'cylinder', ...this.values }; },
  }, place, 'diameter');
}

/**
 * How thick the part is behind a flat face: typing a size moves the face.
 * mirror(): the live mirror, or null.
 */
function thicknessSize(face, picture, mirror, distance, set) {
  const before = thicknessAt(face, picture);
  const sides = () => sidesMoving(face, before, mirror());
  return {
    min: 0.1,
    value: () => before + sides() * distance(),
    set: (v) => set((v - before) / sides()),
    lines: () => thicknessLines(face, distance(), before + sides() * distance()),
  };
}

/** picture: the description of the part. mirror(): the live mirror, or null. */
export function pushTool(part, face, picture, mirror) {
  const round = face.kind === 'round';
  return {
    idle: true,
    quick: true,
    sizes() {
      const { values } = this;
      if (!round) return [{ label: 'Size', ...thicknessSize(face, picture, mirror, () => values.distance, (distance) => ({ distance })) }];
      return [sizeOf(values, 'diameter', 'Diameter', {
        min: 0.2, prefix: '⌀ ', lines: () => diameterLines(face.base, face.axis, face.height, values.diameter),
      })];
    },
    title: round ? (face.hole ? 'Hole size' : 'Post size') : 'Push or pull',
    note: round ? 'Drag the arrow, or type the diameter.' : 'Drag the arrow. Out adds material, in removes it.',
    // For round faces people think in diameters, not in how far the surface moves.
    limit: round ? null : 'distance',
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

/** Width, depth and height of a whole part. choose(tool): one was tapped. */
export function partSizes(part, picture, mirror, choose) {
  return SIDES.map(({ label }, i) => ({
    label,
    value: () => picture.max[i] - picture.min[i],
    lines: () => boxLines(picture, i),
    tap: () => choose(sideTool(part, picture, i, mirror)),
  }));
}

/** Change the width, depth or height of a part, by moving one of its two sides. Or null. */
export function sideTool(part, picture, i, mirror) {
  const ends = endFaces(picture, i);
  const sides = ['high', 'low'].filter((side) => ends[side]);
  if (!sides.length) return null;
  const name = SIDES[i];
  return {
    title: `Change the ${name.label.toLowerCase()}`,
    note: 'The other side stays where it is. Tap the size on the model to type a new one.',
    quick: true,
    part,
    limit: 'distance',
    values: { side: sides[0], distance: 0 },
    choices: [{ key: 'side', label: 'Which side moves', options: sides.map((side) => [side, `${name[side]} moves`]) }],
    fields: [{ key: 'distance', label: 'Move it by' }],
    changed(key) { if (key === 'side') this.values.distance = 0; },
    get face() { return ends[this.values.side]; },
    sizes() {
      const { values } = this;
      return [{ label: name.label, ...thicknessSize(this.face, picture, mirror, () => values.distance, (distance) => ({ distance })) }];
    },
    arrows() {
      const { face, values } = this;
      return [{ at: () => add(face.centre, face.normal, values.distance), direction: face.normal, value: () => values.distance, onDrag: (distance) => ({ distance }) }];
    },
    step() {
      const { distance } = this.values;
      return signed(distance) ? { type: 'push', part, face: this.face.id, distance } : null;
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
    idle: true,
    note: 'Drag the arrow. Tap more edges of this part to do them together.',
    edges,
    part,
    limit: 'size',
    values: { style: 'round', size: 0 },
    choices: [{ key: 'style', label: 'Kind', options: [['round', 'Round'], ['bevel', 'Bevel']] }],
    fields: [{ key: 'size', label: 'Size', min: 0 }],
    arrows() {
      return [{ at: () => at, direction, value: () => this.values.size, onDrag: (mm) => ({ size: Math.max(0, mm) }) }];
    },
    sizes() { return [sizeOf(this.values, 'size', 'Size', { min: 0, arrow: 0 })]; },
    step() {
      const { style, size } = this.values;
      return size > 0 && this.edges.length ? { type: 'edges', part, edges: [...this.edges], style, size } : null;
    },
  };
}

/** Give drawings a thickness. part: the part they were drawn on, or null for the ground. */
export function extrudeTool(frame, part, shapes) {
  const spot = fromFrame(frame, centreOf(shapes[0]));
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
    sizes() { return this.fields.map(({ key, label, min }) => sizeOf(this.values, key, label, { min, arrow: 0 })); },
    step() {
      const through = this.values.mode === 'through';
      if (!through && !signed(this.values.distance)) return null;
      return { type: 'extrude', frame, part, shapes, distance: through ? 0 : this.depth, through };
    },
  };
}

/** Spin drawings around a line on the same flat place. */
export function revolveTool(frame, part, shapes) {
  const onPart = part !== null;
  return {
    title: 'Spin',
    fit: true,
    note: 'The drawing spins around the blue line. It must not cross that line.',
    values: { along: 'up', at: 0, angle: 360, mode: 'add' },
    choices: [
      ...(onPart ? [{ key: 'mode', label: 'What to do', options: [['add', 'Add'], ['cut', 'Cut']] }] : []),
      { key: 'along', label: 'Direction of the line', options: [['up', 'Line up'], ['across', 'Line across']] },
    ],
    fields: [{ key: 'angle', label: 'Angle', unit: 'degrees', step: 15 }, { key: 'at', label: 'Line at' }],
    get line() {
      const { along, at } = this.values;
      return [-150, 150].map((v) => fromFrame(frame, along === 'up' ? [at, v] : [v, at]));
    },
    step() {
      const { along, at, angle, mode } = this.values;
      return { type: 'revolve', frame, part, shapes, line: { along, at }, angle, cuts: mode === 'cut' };
    },
  };
}

/** A pipe, or another shape, that follows a path. */
export function pathTool(frame, part, points) {
  const onPart = part !== null;
  const number = (key, label, min = 0.1) => ({ key, label, min });
  const FIELDS = {
    circle: [number('diameter', 'Diameter'), number('wall', 'Wall, 0 is solid', 0)],
    rectangle: [number('width', 'Width'), number('height', 'Height')],
    slot: [number('width', 'Width'), number('height', 'Height')],
    polygon: [{ key: 'sides', label: 'Sides', min: 3, unit: '', step: 1 }, number('size', 'Flat to flat')],
  };
  return {
    title: 'Follow the path',
    fit: true,
    note: 'The bend is measured to the middle of the pipe. 0 makes sharp corners.',
    values: { kind: 'circle', diameter: 8, wall: 0, width: 10, height: 4, sides: 6, size: 8, bend: 8, mode: 'add' },
    choices: [
      ...(onPart ? [{ key: 'mode', label: 'What to do', options: [['add', 'Add'], ['cut', 'Cut']] }] : []),
      { key: 'kind', label: 'What follows the path', options: [['circle', 'Pipe'], ['rectangle', 'Bar'], ['slot', 'Slot'], ['polygon', 'Polygon']] },
    ],
    get fields() { return [...FIELDS[this.values.kind], number('bend', 'Bend', 0)]; },
    get profile() {
      const { kind, diameter, width, height, sides, size } = this.values;
      const at = { kind, x: 0, y: 0 };
      if (kind === 'circle') return { ...at, diameter };
      if (kind === 'rectangle') return { ...at, width, height };
      if (kind === 'polygon') return { ...at, sides, size };
      // A slot is always longer than wide, so an upright one is a turned one.
      return width >= height ? { ...at, length: width, width: height } : { ...at, length: height, width, angle: 90 };
    },
    step() {
      const { kind, wall, bend, mode } = this.values;
      return { type: 'path', frame, part, points, profile: this.profile, bend, wall: kind === 'circle' ? wall : 0, cuts: mode === 'cut' };
    },
  };
}

/** Blend two or three drawn shapes into each other. */
export function loftTool(frame, part, shapes) {
  const onPart = part !== null;
  const last = `height${shapes.length - 1}`;
  const spot = fromFrame(frame, centreOf(shapes.at(-1)));
  return {
    title: 'Blend',
    fit: true,
    note: 'Set how high each shape stands above the first one. Or drag the arrow.',
    values: { height1: 20, height2: 40, sides: 'straight', mode: 'add' },
    choices: [
      ...(onPart ? [{ key: 'mode', label: 'What to do', options: [['add', 'Add'], ['cut', 'Cut']] }] : []),
      // Between two shapes there is nothing to smooth.
      ...(shapes.length > 2 ? [{ key: 'sides', label: 'Sides', options: [['straight', 'Straight sides'], ['smooth', 'Smooth sides']] }] : []),
    ],
    fields: shapes.slice(1).map((_, i) => ({ key: `height${i + 1}`, label: `Height of shape ${i + 2}`, min: 0.1 })),
    arrows() {
      const way = () => (this.values.mode === 'cut' ? -1 : 1);
      return [{
        at: () => add(spot, frame.normal, way() * this.values[last]),
        direction: frame.normal,
        value: () => way() * this.values[last],
        onDrag: (mm) => ({ [last]: Math.max(0.1, way() * mm) }),
      }];
    },
    sizes() { return [sizeOf(this.values, last, 'Height', { min: 0.1, arrow: 0 })]; },
    step() {
      const layers = shapes.map((shape, i) => ({ shape, height: i ? this.values[`height${i}`] : 0 }));
      return { type: 'loft', frame, part, layers, smooth: this.values.sides === 'smooth', cuts: this.values.mode === 'cut' };
    },
  };
}

export function slopeTool(part, face) {
  return {
    title: 'Slope walls',
    note: 'Tilts upright walls inward towards the top. Holes stay straight. ± tilts the other way.',
    hidesChoice: true,
    limit: 'angle',
    values: { which: 'one', stays: 'bottom', angle: 3 },
    choices: [
      { key: 'which', label: 'Which walls', options: [['one', 'This wall'], ['all', 'All outer walls']] },
      { key: 'stays', label: 'What keeps its size', options: [['bottom', 'Bottom stays'], ['top', 'Top stays']] },
    ],
    fields: [{ key: 'angle', label: 'Angle', unit: 'degrees', step: 1 }],
    step() {
      const { which, stays, angle } = this.values;
      return angle ? { type: 'slope', part, face: which === 'one' ? face : null, stays, angle } : null;
    },
  };
}

/** A tray, a raised step or a rim, following the outline of a flat face. */
export function insetTool(part, face, info) {
  return {
    title: 'Tray, step or rim',
    note: 'Follows the outline of the face, a little smaller all around.',
    hidesChoice: true,
    limit: 'inset',
    values: { kind: 'pocket', inset: 3, depth: 3 },
    choices: [{ key: 'kind', label: 'What to make', options: [['pocket', 'Push in'], ['raise', 'Raise'], ['rim', 'Only a rim']] }],
    get fields() {
      return [{ key: 'inset', label: 'Width of the edge', min: 0.1 }, { key: 'depth', label: this.values.kind === 'pocket' ? 'Depth' : 'Height', min: 0.1 }];
    },
    arrows() {
      const way = () => (this.values.kind === 'pocket' ? -1 : 1);
      return [{
        at: () => add(info.centre, info.normal, way() * this.values.depth), direction: info.normal,
        value: () => way() * this.values.depth,
        onDrag: (mm) => ({ depth: Math.max(0.1, way() * mm) }),
      }];
    },
    sizes() { return [sizeOf(this.values, 'depth', this.fields[1].label, { min: 0.1, arrow: 0 })]; },
    step() { return { type: 'inset', part, face, ...this.values }; },
  };
}

export function shellTool(part, face) {
  return {
    title: 'Hollow out',
    note: 'The chosen face becomes the opening. The outside keeps its size.',
    hidesChoice: true, // or the orange face would cover the opening
    limit: 'thickness',
    values: { thickness: 2 },
    fields: [{ key: 'thickness', label: 'Wall thickness', min: 0.2 }],
    step() { return { type: 'shell', part, face, ...this.values }; },
  };
}

/** others: boxes of the parts that stay. offered: opened by itself, see idle. */
export function moveTool(parts, box, copy, others = [], offered = false) {
  const centre = middle(box);
  return {
    title: copy ? 'Place the copy' : 'Move',
    idle: offered,
    fit: copy,
    parts,
    catches: { box, others: copy ? [...others, box] : others },
    note: 'Drag the dot or an arrow, or type how far. It catches where parts line up.',
    values: { x: copy ? Math.ceil(box.max[0] - box.min[0]) + 10 : 0, y: 0, z: 0 },
    fields: ['x', 'y', 'z'].map((key) => ({ key, label: `${key.toUpperCase()}` })),
    arrows() {
      return ['x', 'y', 'z'].map((key, i) => ({
        at: () => add(centre, [this.values.x, this.values.y, this.values.z]),
        direction: [0, 1, 2].map((k) => (k === i ? 1 : 0)),
        color: key,
        value: () => this.values[key],
        onDrag: (mm) => ({ [key]: mm }),
      })).concat({
        slide: true,
        at: () => add(centre, [this.values.x, this.values.y, this.values.z]),
        value: () => [this.values.x, this.values.y, this.values.z],
        onDrag: ([x, y, z]) => ({ x, y, z }),
      });
    },
    sizes() {
      return ['x', 'y', 'z'].map((key, i) => sizeOf(this.values, key, `Move ${key.toUpperCase()}`, { prefix: `${key.toUpperCase()} `, unit: '', arrow: i }));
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
    fit: true,
    values: { axis: 'z', angle: 90 }, // what you nearly always need
    choices: [{ key: 'axis', label: 'Around', options: AXIS_CHOICE }],
    fields: [{ key: 'angle', label: 'Angle', unit: 'degrees', step: 15 }],
    step() { return this.values.angle % 360 ? { type: 'rotate', parts, ...this.values } : null; },
  };
}

const COMBINE = {
  join: ['Join', 'Now tap the part it should grow together with. They must touch.'],
  cut: ['Cut', 'Now tap the part whose shape should be cut out of it.'],
  overlap: ['Overlap', 'Now tap the other part. Only what both share stays.'],
};

/** Join, cut or overlap one part with the next one that is tapped. */
export function combineTool(type, part) {
  const [title, note] = COMBINE[type];
  return {
    title,
    note,
    part,
    values: { keep: false },
    choices: type === 'cut' ? [{ key: 'keep', label: 'The other part', options: [[false, 'It goes away'], [true, 'It stays too']] }] : [],
    fields: [],
    step: () => null,
    /** The step, now that the other part was tapped. */
    withPart(other) { return { type, parts: [part, other], ...(type === 'cut' && { keep: this.values.keep }) }; },
  };
}

/** Copies of whole parts in a row, a grid or a circle. magnets: some of them are. around: [x, y, z], where a circle has its middle. */
export function patternTool(parts, box, { magnets = false, around = [0, 0, 0] } = {}) {
  const [x0, y0, z0] = around.map((v) => Number(v.toFixed(2)));
  const wide = [0, 1, 2].map((i) => Math.ceil(box.max[i] - box.min[i]) + 5);
  const others = (axis) => ['x', 'y', 'z'].filter((a) => a !== axis);
  const number = (key, label) => ({ key, label, min: 1, unit: '', step: 1 });
  return {
    title: 'Repeat',
    fit: true,
    get note() {
      const { kind, count, turns } = this.values;
      return `The numbers count the original too.${magnets && kind === 'circle' && turns && count % 2 ? ' With an odd number, two equal poles come next to each other.' : ''}`;
    },
    values: { kind: 'row', axis: 'x', count: 3, apart: wide[0], countX: 2, countY: 2, apartX: wide[0], apartY: wide[1], x: x0, y: y0, z: z0, turns: false },
    get choices() {
      return [
        { key: 'kind', label: 'How to repeat', options: [['row', 'Row'], ['grid', 'Grid'], ['circle', 'Circle']] },
        ...(this.values.kind === 'grid' ? [] : [{ key: 'axis', label: 'Direction', options: AXIS_CHOICE }]),
        ...(magnets ? [{ key: 'turns', label: 'Poles of the magnets', options: [[false, 'All the same way'], [true, 'By turns']] }] : []),
      ];
    },
    get fields() {
      const { kind, axis } = this.values;
      if (kind === 'row') return [number('count', 'How many'), { key: 'apart', label: 'Apart' }];
      if (kind === 'grid') return [number('countX', 'Number in X'), number('countY', 'Number in Y'), { key: 'apartX', label: 'Apart in X' }, { key: 'apartY', label: 'Apart in Y' }];
      return [number('count', 'How many'), ...others(axis).map((a) => ({ key: a, label: `Around ${a.toUpperCase()}` }))];
    },
    changed(key) {
      if (key === 'kind') {
        this.values.axis = this.values.kind === 'circle' ? 'z' : 'x';
        this.values.count = this.values.kind === 'circle' ? 6 : 3;
        this.values.turns = magnets && this.values.kind === 'circle'; // a motor: north and south by turns
      }
      if (key === 'axis' || key === 'kind') this.values.apart = wide['xyz'.indexOf(this.values.axis)];
      if (key) this.fit = true;
    },
    /** The line a circle goes around. */
    get line() {
      const { kind, axis, x, y, z } = this.values;
      if (kind !== 'circle') return null;
      return [-150, 150].map((v) => ['x', 'y', 'z'].map((a, i) => (a === axis ? v : [x, y, z][i])));
    },
    step() {
      const { kind, axis, count, apart, countX, countY, apartX, apartY, x, y, z, turns } = this.values;
      const pattern = {
        row: { kind, axis, count, apart },
        grid: { kind, countX, countY, apartX, apartY },
        circle: { kind, axis, count, centre: [x, y, z] },
      }[kind];
      return (kind === 'grid' ? countX * countY : count) > 1 ? { type: 'pattern', parts, pattern: turns ? { ...pattern, turns } : pattern } : null;
    },
  };
}

/** A mirror across x, y or z, standing at this place on that axis. */
export function planeAcross(axis, at) {
  const normal = [0, 1, 2].map((i) => ('xyz'[i] === axis ? 1 : 0));
  return { origin: normal.map((v) => v * at), normal };
}

export function mirrorTool(parts, box, host = null) {
  const i = (axis) => 'xyz'.indexOf(axis);
  const centre = (b, n) => (b.min[n] + b.max[n]) / 2;
  // The direction in which it sits farthest off the middle of what carries it: left or right, nearly always.
  const off = (n) => Math.abs(centre(box, n) - centre(host.box, n)) / (host.box.max[n] - host.box.min[n]);
  const across = host && (off(1) > off(0) ? 'y' : 'x');
  return {
    title: 'Mirror',
    fit: true,
    face: null, // the flat face that was tapped, as { centre, normal }
    get note() {
      if (this.values.where !== 'face') return 'The blue sheet is the mirror. Tap a flat face to use that as the mirror instead.';
      return this.face ? 'The blue sheet is the mirror. Tap another face to change it.' : 'Now tap the flat face that should be the mirror.';
    },
    values: host ? { where: 'host', axis: across, keep: 'both', at: centre(host.box, i(across)) } : { where: 'side', axis: 'x', keep: 'both', at: box.max[0] },
    get choices() {
      return [
        { key: 'where', label: 'Where the mirror stands', options: [...(host ? [['host', `Middle of ${host.name}`]] : []), ['side', 'At its side'], ['middle', 'In its middle'], ['face', 'On a face']] },
        ...(this.values.where === 'face' ? [] : [{ key: 'axis', label: 'Direction', options: AXIS_CHOICE }]),
        { key: 'keep', label: 'Keep', options: [['both', 'Two parts'], ['joined', 'Join as one'], ['mirrored', 'Only new']] },
      ];
    },
    get fields() { return this.values.where === 'face' ? [] : [{ key: 'at', label: 'Mirror at' }]; },
    changed(key) {
      if (key !== 'axis' && key !== 'where') return;
      const n = i(this.values.axis);
      this.values.at = { host: () => centre(host.box, n), middle: () => centre(box, n), side: () => box.max[n], face: () => 0 }[this.values.where]();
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

/** Cut parts in two. The blue sheet shows where. */
export function splitTool(parts, box) {
  const centre = middle(box);
  const n = (axis) => 'xyz'.indexOf(axis);
  return {
    title: 'Split',
    note: 'Cuts right through along the blue sheet. Drag the arrow to move it.',
    values: { axis: 'x', at: Math.round(centre[0] * 10) / 10, keep: 'both' },
    choices: [
      { key: 'axis', label: 'Direction', options: AXIS_CHOICE },
      { key: 'keep', label: 'Keep', options: [['both', 'Both pieces'], ['back', '← This side'], ['front', 'That side →']] },
    ],
    fields: [{ key: 'at', label: 'Cut at' }],
    changed(key) { if (key === 'axis') this.values.at = Math.round(centre[n(this.values.axis)] * 10) / 10; },
    get plane() { return planeAcross(this.values.axis, this.values.at); },
    arrows() {
      const i = n(this.values.axis);
      return [{
        at: () => centre.map((v, k) => (k === i ? this.values.at : v)), direction: this.plane.normal, color: this.values.axis,
        value: () => this.values.at, onDrag: (at) => ({ at }),
      }];
    },
    sizes() { return [sizeOf(this.values, 'at', 'Cut at', { arrow: 0 })]; },
    step() { return { type: 'split', parts, plane: this.plane, keep: this.values.keep }; },
  };
}
