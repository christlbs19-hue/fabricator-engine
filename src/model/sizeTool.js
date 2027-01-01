// sizeTool.js — squares to drag, for the size of something. One on each side, and for a whole part one
// more on a corner, for everything at once.
//
// WHY not simply stretch a part: its holes would become oval, and its round walls would no longer be
// round. So a side moves, like with "Push or pull", and only the corner square makes all of it bigger.
//
// A square ("grip") is an arrow for handles.js whose number is the size itself, not how far it moved.
// That way it catches on whole sizes. rate: how much the size grows for each mm that a finger moves.

import { boxLines, endFaces, SIDES } from './dimensions.js';
import { least } from './range.js';
import { turn } from './shapes.js';
import { add, dot, fromFrame, length, sub, unit } from './vec.js';

const KEYS = ['width', 'depth', 'height'];
const across = (i, sign = 1) => [0, 1, 2].map((k) => (k === i ? sign : 0));
const tidy = (v) => Math.round(v * 1e4) / 1e4;
const atLeast = (v) => Math.max(least(0.2), v);

// ---- New parts ---------------------------------------------------------------------------------

/** The four sides and the top of a new box. The side across stays where it is. */
export function boxGrips(values) {
  const sides = [['width', 'x', 0], ['depth', 'y', 1]].flatMap(([key, middle, i]) => [1, -1].map((sign) => ({
    grip: true,
    at: () => add([values.x, values.y, values.height / 2], across(i), (sign * values[key]) / 2),
    direction: across(i, sign),
    value: () => values[key],
    onDrag: (mm) => ({ [key]: atLeast(mm), [middle]: tidy(values[middle] + (sign * (atLeast(mm) - values[key])) / 2) }),
  })));
  return [...sides, topGrip(values)];
}

/** Around a new cylinder: its middle stays. */
export function cylinderGrips(values) {
  const sides = [[0, 1], [0, -1], [1, 1], [1, -1]].map(([i, sign]) => ({
    grip: true,
    rate: 2,
    at: () => add([values.x, values.y, values.height / 2], across(i), (sign * values.diameter) / 2),
    direction: across(i, sign),
    value: () => values.diameter,
    onDrag: (mm) => ({ diameter: atLeast(mm) }),
  }));
  return [...sides, topGrip(values)];
}

const topGrip = (values) => ({
  grip: true, at: () => [values.x, values.y, values.height], direction: [0, 0, 1], value: () => values.height, onDrag: (mm) => ({ height: atLeast(mm) }),
});

// ---- Drawings ----------------------------------------------------------------------------------

/** For the newest shape of a drawing. shape(): as it is now. Outlines have none: their corners are typed. */
export function drawingGrips(frame, shape) {
  const { kind } = shape();
  /** toSide: how far the side is from the middle for a size of 1. moves: the side across stays, so the middle moves. */
  const grip = (key, way, moves, toSide = 0.5) => {
    const turned = () => turn(way, shape().angle ?? 0);
    const directions = { ...frame, origin: [0, 0, 0] };
    return {
      grip: true,
      flat: true,
      rate: moves ? 1 : 1 / toSide,
      at: () => { const { x, y } = shape(); const [u, v] = turned(); const far = toSide * shape()[key]; return fromFrame(frame, [x + far * u, y + far * v]); },
      direction: fromFrame(directions, turned()),
      value: () => shape()[key],
      onDrag: (mm) => {
        const [size, now, [u, v]] = [atLeast(mm), shape(), turned()];
        const by = (size - now[key]) / 2;
        return { [key]: size, ...(moves && { x: tidy(now.x + by * u), y: tidy(now.y + by * v) }) };
      },
    };
  };
  const [right, up, left, down] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  return {
    rectangle: () => [grip('width', right, true), grip('width', left, true), grip('height', up, true), grip('height', down, true)],
    circle: () => [right, up, left, down].map((way) => grip('diameter', way, false)),
    slot: () => [grip('length', right, true), grip('length', left, true), grip('width', up, false), grip('width', down, false)],
    polygon: () => [grip('size', up, false), grip('size', down, false)],
  }[kind]?.() ?? [];
}

// ---- A whole part ------------------------------------------------------------------------------

/** The round wall that is as wide as the whole part, as { axis, face }, or null. */
function postOf({ faces, min, max }) {
  for (const axis of [2, 0, 1]) {
    const [j, k] = [0, 1, 2].filter((n) => n !== axis);
    const face = faces.find((f) => f.kind === 'round' && !f.hole && Math.abs(f.axis[axis]) > 1 - 1e-6
      && [j, k].every((n) => Math.abs(f.diameter - (max[n] - min[n])) < 2e-3 && Math.abs(f.base[n] - (min[n] + max[n]) / 2) < 2e-3));
    if (face) return { axis, face };
  }
  return null;
}

/** Width, depth and height of a whole part. choose(tool): one was tapped. */
export function partSizes(part, picture, mirror, choose) {
  return SIDES.map(({ label }, i) => ({
    label, value: () => picture.max[i] - picture.min[i], lines: () => boxLines(picture, i), tap: () => choose(resizeTool(part, picture, mirror)),
  }));
}

/** Drag the sides of a part. mirror(): the live mirror, or null. */
export function resizeTool(part, picture, mirror) {
  const { min, max } = picture;
  const before = [0, 1, 2].map((i) => max[i] - min[i]);
  const foot = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]]; // stays when everything grows
  const ends = [0, 1, 2].map((i) => endFaces(picture, i));
  // With a rounded rim the wall alone would leave a step
  const post = picture.faces.some((f) => f.kind === 'other') ? null : postOf(picture);
  /** How each direction can change: by a flat side, by a round wall, or not at all. */
  const how = ends.map((e, i) => (e.low || e.high ? 'flat' : post && i !== post.axis ? 'round' : null));
  const both = (i) => {
    if (how[i] === 'round') return true;
    const plane = mirror();
    return Boolean(plane && Math.abs(plane.normal[i]) > 1 - 1e-6 && Math.abs(dot(sub(plane.origin, min), across(i)) - before[i] / 2) < 1e-3);
  };
  // Both directions of a round wall are one and the same number
  const first = how.indexOf('round');
  const slot = (i) => (how[i] === 'round' ? first : i);

  const tool = {
    title: 'Size',
    quick: true,
    again: true,
    part,
    fit: false,
    // moved: how far the low and the high side have moved out, for x, y and z
    values: { width: tidy(before[0]), depth: tidy(before[1]), height: tidy(before[2]), percent: 100, side: 'high', moved: [[0, 0], [0, 0], [0, 0]] },
    get scale() { return this.values.percent / 100; },
    /** Its box as it would be now. */
    box() {
      const { moved } = this.values;
      const place = (p) => add(foot, sub(p, foot), this.scale);
      const sides = [0, 1, 2].map((i) => { const m = moved[slot(i)]; return both(i) ? [m[1], m[1]] : m; });
      return { min: place(min.map((v, i) => v - sides[i][0])), max: place(max.map((v, i) => v + sides[i][1])) };
    },
    sizeNow(i) { const now = this.box(); return now.max[i] - now.min[i]; },
    /** The new values if direction i gets this size, because one side of it moves. */
    sized(i, size, side) {
      const { moved } = this.values;
      const out = size / this.scale - before[i];
      const at = slot(i);
      const [low, high] = moved[at];
      const next = both(i) ? [0, out / 2] : side === 'low' ? [out - high, high] : [low, out - low];
      return this.told({ moved: moved.map((m, k) => (k === at ? next : m)) });
    },
    told(values) {
      const next = Object.create(this, { values: { value: { ...this.values, ...values } } });
      return { ...values, ...Object.fromEntries(KEYS.map((key, i) => [key, tidy(next.sizeNow(i))])) };
    },
    sideOf(i) { const { side } = this.values; return ends[i][side] || both(i) ? side : side === 'high' ? 'low' : 'high'; },
    sizes() {
      return SIDES.map(({ label }, i) => ({
        label, min: least(0.2), value: () => this.sizeNow(i), lines: () => boxLines(this.box(), i),
        // What can't be changed alone is there to read. Its number changes all of it.
        set: (v) => (how[i] ? this.sized(i, v, this.sideOf(i)) : this.told({ percent: (this.values.percent * v) / this.sizeNow(i) })),
      }));
    },
    changed(key) {
      const i = KEYS.indexOf(key);
      if (i >= 0) Object.assign(this.values, this.sizes()[i].set(this.values[key]));
      else if (key === 'percent') Object.assign(this.values, this.told({}));
    },
    arrows() {
      const grips = [0, 1, 2].flatMap((i) => (how[i] ? [['low', -1], ['high', 1]] : []).filter(([side]) => ends[i][side] || both(i)).map(([side, sign]) => ({
        grip: true,
        rate: both(i) ? 2 : 1,
        at: () => { const now = this.box(); return now.min.map((v, k) => (k !== i ? (v + now.max[k]) / 2 : sign > 0 ? now.max[k] : v)); },
        direction: across(i, sign),
        value: () => this.sizeNow(i),
        onDrag: (mm) => this.sized(i, atLeast(mm), side),
      })));
      const corner = () => { const now = this.box(); return [now.max[0], now.min[1], now.max[2]]; };
      const longest = () => Math.max(...[0, 1, 2].map((i) => this.sizeNow(i)));
      return [...grips, {
        grip: true,
        all: true,
        rate: longest() / length(sub(corner(), foot)),
        at: corner,
        direction: unit(sub(corner(), foot)),
        value: longest,
        onDrag: (mm) => this.told({ percent: (this.values.percent * atLeast(mm)) / longest() }),
      }];
    },
    /** A side can go only so far: which size would fit, for the button "Use …". */
    get limit() { const only = this.only(); return only ? KEYS[only.i] : null; },
    fitting(distance) { const { i, side } = this.only(); return tidy(this.sized(i, before[i] + distance * (both(i) ? 2 : 1), side)[KEYS[i]]); },
    /** The one side that moved, or null. */
    only() {
      if (this.scale !== 1) return null;
      const all = this.values.moved.flatMap((m, i) => m.map((distance, k) => ({ i, side: k ? 'high' : 'low', distance }))).filter(({ distance }) => Math.abs(distance) > 1e-6);
      return all.length === 1 ? all[0] : null;
    },
    step() {
      const { moved, percent } = this.values;
      if (![percent, ...moved.flat()].every(Number.isFinite) || percent <= 0) return null;
      const sides = moved.flatMap((m, i) => (how[i] === 'flat' ? [[-1, m[0]], [1, m[1]]].filter(([, d]) => Math.abs(d) > 1e-6).map(([sign, distance]) => ({ axis: i, sign, distance })) : []));
      const out = first < 0 ? 0 : moved[first][1];
      if (!sides.length && !out && percent === 100) return null;
      return { type: 'size', part, sides, ...(out && { round: { axis: post.axis, distance: out } }), scale: percent / 100, foot };
    },
  };
  const free = [0, 1, 2].filter((i) => how[i] === 'flat' && ends[i].low && ends[i].high && !both(i));
  return Object.assign(tool, {
    note: `Drag a white square: that side moves, and holes stay as they are. The yellow one on the corner makes everything bigger or smaller, holes too.${how.includes(null) ? ' Where there is no white square, this part has no straight side.' : ''}`,
    fields: [...(free.length ? [{ key: 'side', label: 'When you type, this side moves', options: [['high', 'Right, back, top'], ['low', 'Left, front, bottom']] }] : []), ...KEYS.map((key, i) => ({ key, label: SIDES[i].label, min: least(0.2) })).filter((_, i) => how[i]), { key: 'percent', label: 'Everything', unit: '%', min: 1, step: 10 }],
  });
}
