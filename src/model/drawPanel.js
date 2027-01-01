// drawPanel.js — the numbers under the drawing: those of the newest shape and its repeat.

import { LEAST } from '../library/warnings.js';
import { fillChoice } from '../ui/choice.js';
import { numberField } from '../ui/numberField.js';
import { sized, upTo } from './range.js';
import { outlineOf } from './shapes.js';

export const SHAPES = [['rectangle', 'Rectangle'], ['circle', 'Circle'], ['slot', 'Slot'], ['polygon', 'Polygon'], ['outline', 'Outline'], ['path', 'Path']];

export const DRAW_NOTES = {
  rectangle: 'Drag from corner to corner. Two fingers, or the mouse wheel, zoom.',
  circle: 'Drag from the middle outward. Two fingers, or the mouse wheel, zoom.',
  slot: 'Drag from one round end to the other. Two fingers, or the mouse wheel, zoom.',
  polygon: 'Drag from the middle outward. 6 sides fit a nut: its size is from flat to flat.',
  outline: 'Tap the corners one by one, and the first one again to close it. Drag the blue dot to bend a side.',
  path: 'Tap the points where a pipe or rail should pass. The bends get round later.',
};

const size = (key, label) => ({ key, label, min: LEAST });
const count = (key, label, min = 1) => ({ key, label, min, unit: '', step: 1 });
const degrees = (key, label) => ({ key, label, unit: 'degrees', step: 15 });
const MIDDLE = [{ key: 'x', label: 'Middle, across' }, { key: 'y', label: 'Middle, up' }];
const FIELDS = {
  rectangle: [size('width', 'Width'), size('height', 'Height'), ...MIDDLE],
  circle: [size('diameter', 'Diameter'), ...MIDDLE],
  slot: [size('length', 'Whole length'), size('width', 'Width'), degrees('angle', 'Angle'), ...MIDDLE],
  polygon: [count('sides', 'Sides', 3), size('size', 'Flat to flat'), degrees('angle', 'Angle'), ...MIDDLE],
  outline: [],
};
const REPEAT_FIELDS = {
  row: [count('count', 'How many'), { key: 'apart', label: 'Apart' }, degrees('direction', 'Direction')],
  grid: [count('across', 'Number across'), count('up', 'Number up'), { key: 'apartAcross', label: 'Apart, across' }, { key: 'apartUp', label: 'Apart, up' }],
  circle: [count('count', 'How many'), { key: 'x', label: 'Around, across' }, { key: 'y', label: 'Around, up' }],
};

function startRepeat(kind, shape) {
  const points = outlineOf(shape);
  const [w, h] = [0, 1].map((i) => Math.round((upTo(Math.max(...points.map((p) => p[i])) - Math.min(...points.map((p) => p[i]))) + sized(5)) * 1000) / 1000);
  return {
    once: undefined,
    row: { kind, count: 3, apart: w, direction: 0 },
    grid: { kind, across: 2, up: 2, apartAcross: w, apartUp: h },
    circle: { kind, count: 6, x: 0, y: 0 },
  }[kind];
}

/** The numbers of the newest point of a path. */
export function pointInputs(pad, snap) {
  const point = pad.path.at(-1);
  if (!point) return [];
  return ['across', 'up'].map((name, i) => numberField({
    label: `Point ${pad.path.length}, ${name}`, value: point[i], step: snap,
    onChange: (value) => pad.adjustPoint(i ? [undefined, value] : [value]),
  }).element);
}

/** The numbers of the newest corner of an outline, and how much the side to it is bent. */
export function outlineInputs(pad, snap) {
  const point = pad.outline.at(-1);
  const field = (label, i, name) => numberField({
    label, value: point[i] ?? 0, step: snap, onChange: (value) => pad.adjustCorner({ [name]: value }),
  }).element;
  const n = pad.outline.length;
  return [field(`Corner ${n}, across`, 0, 'x'), field(`Corner ${n}, up`, 1, 'y'), ...(n > 1 ? [field('Bend of this side', 2, 'bend')] : [])];
}

/** Returns the elements for the newest shape. pad: see sketchPad.js */
export function shapeInputs(pad, snap) {
  const shape = pad.shapes.at(-1);
  if (!shape) return [];
  const field = (values, onChange) => ({ key, label, min, unit, step }) => numberField({
    label, min, unit, value: values[key], step: step ?? snap, onChange: (value) => onChange({ [key]: value }),
  }).element;
  const group = document.createElement('div');
  group.className = 'choice';
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', 'Repeat this shape');
  fillChoice(group, 'repeat', [['once', 'Once'], ['row', 'Row'], ['grid', 'Grid'], ['circle', 'Circle']],
    shape.repeat?.kind ?? 'once', (kind) => pad.adjust({ repeat: startRepeat(kind, shape) }, true));
  const title = Object.assign(document.createElement('h2'), { textContent: 'Repeat this shape' });
  // Closing an outline adds one more side: from the last corner to the first.
  const closing = shape.kind === 'outline' ? [numberField({
    label: 'Bend of the last side', value: shape.points[0][2] ?? 0, step: snap, onChange: (bend) => pad.bendLast(bend),
  }).element] : [];
  return [
    ...closing,
    ...FIELDS[shape.kind].map(field(shape, (change) => pad.adjust(change))),
    title, group,
    ...(REPEAT_FIELDS[shape.repeat?.kind] ?? []).map(
      field(shape.repeat, (change) => pad.adjust({ repeat: { ...pad.shapes.at(-1).repeat, ...change } }))),
  ];
}
