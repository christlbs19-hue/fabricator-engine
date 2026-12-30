// shapes.js — the flat shapes you can draw: rectangle, circle, slot, polygon, outline.
// Only numbers here. The pad draws them on the screen, the modeler makes solids of them.
//
// All but the outline have a middle (x, y) and may have an angle in degrees. Any shape can
// have a repeat (see pattern.js): then it stands for several shapes.
//
// A point of an outline is [x, y] or [x, y, bend]: then the side that arrives there is bent,
// by that many mm in its middle. Positive bends to the left of the way you draw.

import { flatPlaces } from './pattern.js';

const CIRCLE_STEPS = 64;
const rad = (degrees) => (degrees * Math.PI) / 180;

export function turn([x, y], degrees, [cx, cy] = [0, 0]) {
  const [c, s] = [Math.cos(rad(degrees)), Math.sin(rad(degrees))];
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
}

/** The middle of a shape. For outlines: the middle of its box. */
export function centreOf(shape) {
  if (shape.kind !== 'outline') return [shape.x, shape.y];
  return [0, 1].map((i) => {
    const values = bentPoints(shape.points, true).map((p) => p[i]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  });
}

/** The middle point of a bent side. */
export function bendPoint([ax, ay], [bx, by], bend) {
  const far = Math.hypot(bx - ax, by - ay) || 1;
  return [(ax + bx) / 2 - ((by - ay) / far) * bend, (ay + by) / 2 + ((bx - ax) / far) * bend];
}

/** A bent side as many short lines, without its first point. */
function bentSide(a, b, bend) {
  const half = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2;
  const radius = (half * half + bend * bend) / (2 * bend); // its sign says on which side the centre is
  const centre = bendPoint(a, b, bend - radius);
  const whole = (4 * Math.atan(Math.abs(bend) / half) * 180) / Math.PI;
  const steps = Math.max(2, Math.ceil((CIRCLE_STEPS * whole) / 360));
  return Array.from({ length: steps }, (_, i) => turn(a, (-Math.sign(bend) * whole * (i + 1)) / steps, centre));
}

/** Corners and bent sides as points. closed: also the side back to the first point. */
export function bentPoints(points, closed) {
  const all = [points[0].slice(0, 2)];
  for (let i = 1; i < points.length + (closed ? 1 : 0); i++) {
    const to = points[i % points.length];
    const side = to[2] ? bentSide(points[i - 1], to, to[2]) : [to.slice(0, 2)];
    all.push(...(i === points.length ? side.slice(0, -1) : side));
  }
  return all;
}

/** Corner points of rectangles, polygons and outlines. */
export function corners(shape) {
  const { x, y, angle = 0 } = shape;
  const place = (points) => points.map(([u, v]) => turn([x + u, y + v], angle, [x, y]));
  if (shape.kind === 'outline') return shape.points;
  if (shape.kind === 'polygon') {
    // "size" is what a spanner measures: from flat to flat. The first flat side is below.
    const r = shape.size / 2 / Math.cos(Math.PI / shape.sides);
    return place(Array.from({ length: shape.sides }, (_, i) => turn([0, -r], (360 * (i + 0.5)) / shape.sides)));
  }
  const [w, h] = [shape.width / 2, shape.height / 2];
  return place([[-w, -h], [w, -h], [w, h], [-w, h]]);
}

/** A slot: two half circles with straight lines between. length is the whole length. */
export function slotEnds({ x, y, length, width, angle = 0 }) {
  const half = (length - width) / 2;
  return [turn([x - half, y], angle, [x, y]), turn([x + half, y], angle, [x, y])];
}

/** Points all around, close enough together to draw or to compare. */
export function outlineOf(shape) {
  const arc = ([x, y], radius, from, degrees) => {
    const steps = Math.ceil((CIRCLE_STEPS * degrees) / 360);
    return Array.from({ length: steps + (degrees < 360 ? 1 : 0) }, (_, i) =>
      turn([x + radius, y], from + (degrees * i) / steps, [x, y]));
  };
  if (shape.kind === 'circle') return arc([shape.x, shape.y], shape.diameter / 2, 0, 360);
  if (shape.kind === 'slot') {
    const { angle = 0, width } = shape;
    const [left, right] = slotEnds(shape);
    return [...arc(right, width / 2, angle - 90, 180), ...arc(left, width / 2, angle + 90, 180)];
  }
  return shape.kind === 'outline' ? bentPoints(shape.points, true) : corners(shape);
}

/** The same shape somewhere else, turned around its own middle. */
function moved(shape, [dx, dy], degrees) {
  const { repeat, ...rest } = shape;
  if (shape.kind === 'outline') {
    const middle = centreOf(shape);
    return { ...rest, points: shape.points.map(([px, py, bend]) => {
      const [x, y] = turn([px, py], degrees, middle);
      return bend ? [x + dx, y + dy, bend] : [x + dx, y + dy];
    }) };
  }
  return { ...rest, x: shape.x + dx, y: shape.y + dy, angle: (shape.angle ?? 0) + degrees };
}

/** One shape with a repeat becomes several without. */
export function repeated(shape) {
  if (!shape.repeat) return [shape];
  return flatPlaces(shape.repeat, centreOf(shape)).map(({ move, angle }) => moved(shape, move, angle));
}

/** Shapes in one group overlap or touch, shapes in different groups surely don't. */
export function groupsOf(shapes) {
  let groups = [];
  for (const shape of shapes) {
    const points = outlineOf(shape);
    const box = [0, 1].flatMap((i) => [Math.min(...points.map((p) => p[i])) - 0.05, Math.max(...points.map((p) => p[i])) + 0.05]);
    const meets = ([a, b, c, d]) => a <= box[1] && b >= box[0] && c <= box[3] && d >= box[2];
    const touching = groups.filter((g) => g.boxes.some(meets));
    groups = groups.filter((g) => !touching.includes(g));
    groups.push({ boxes: [box, ...touching.flatMap((g) => g.boxes)], shapes: [...touching.flatMap((g) => g.shapes), shape] });
  }
  return groups.map((g) => g.shapes);
}
