// path.js — a drawn path with rounded bends, and whether a pipe of some width fits it.
//
// WHY we check so much here: the CAD engine happily makes a pipe that folds into itself,
// calls it fine, and even gives it the volume we expect.

export class PathError extends Error {}

const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
const size = ([x, y]) => Math.hypot(x, y);
const mm = (v) => `${Math.ceil(v * 10 - 1e-6) / 10} mm`;

/** What happens at each inner corner: how far the direction turns, in radians. */
function cornersOf(points) {
  return points.slice(1, -1).map((p, i) => {
    const [into, out] = [minus(p, points[i]), minus(points[i + 2], p)].map((v) => v.map((c) => c / size(v)));
    const turn = Math.acos(Math.min(1, Math.max(-1, into[0] * out[0] + into[1] * out[1])));
    if (turn > Math.PI - 0.05) throw new PathError('The path turns straight back. Make that corner wider.');
    return { p, into, out, turn };
  });
}

/**
 * The path as pieces after its first point: { to } straight, { to, through } a bend.
 * half: half the width of what follows the path, measured in the flat place of the drawing.
 */
export function roundedPath(points, bend, half) {
  if (points.length < 2) throw new PathError('A path needs at least two points.');
  const corners = cornersOf(points);
  const bends = corners.some((c) => c.turn > 1e-6);
  if (bends && bend > 0 && bend < half * 1.01) {
    throw new PathError(`This bend is too tight. Use at least ${mm(half * 1.01)}, or 0 for sharp corners.`);
  }
  // How much of the straight pieces each corner needs. Sharp corners need room as well.
  const needs = [0, ...corners.map((c) => (bend || half) * Math.tan(c.turn / 2)), 0];
  points.slice(1).forEach((p, i) => {
    const room = size(minus(p, points[i]));
    if (needs[i] + needs[i + 1] <= room + 1e-9) return;
    const most = room / (needs[i] + needs[i + 1]) * bend;
    throw new PathError(bend && most > half * 1.02
      ? `The bends don’t fit between the points. Use at most ${Math.floor(most * 10) / 10} mm, or move the points apart.`
      : 'The points are too close together for this width. Move them apart or make it thinner.');
  });
  points.slice(1).forEach((b, i) => points.slice(i + 3).forEach((d, k) => {
    if (between(points[i], b, points[i + 2 + k], d) < 2 * half + 1e-6) throw new PathError('The path comes too close to itself for this width.');
  }));

  const pieces = [];
  let length = 0;
  let last = points[0];
  const straight = (to) => {
    const far = size(minus(to, last));
    if (far < 1e-6) return;
    pieces.push({ to });
    length += far;
    last = to;
  };
  for (const { p, into, out, turn } of corners) {
    if (turn < 1e-6) continue; // straight on
    if (!bend) {
      straight(p);
      continue;
    }
    const room = bend * Math.tan(turn / 2);
    straight([p[0] - into[0] * room, p[1] - into[1] * room]);
    const inward = minus(out, into).map((v, _, all) => v / size(all));
    const deep = bend / Math.cos(turn / 2) - bend;
    const to = [p[0] + out[0] * room, p[1] + out[1] * room];
    pieces.push({ to, through: [p[0] + inward[0] * deep, p[1] + inward[1] * deep] });
    length += bend * turn;
    last = to;
  }
  straight(points.at(-1));
  return { pieces, length };
}

/** Shortest distance between the lines a–b and c–d. */
function between(a, b, c, d) {
  const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  if (side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b)) return 0;
  const toLine = (p, q, r) => {
    const v = minus(r, q);
    const w = minus(p, q);
    const t = Math.min(1, Math.max(0, (w[0] * v[0] + w[1] * v[1]) / (v[0] ** 2 + v[1] ** 2)));
    return size([w[0] - t * v[0], w[1] - t * v[1]]);
  };
  return Math.min(toLine(a, c, d), toLine(b, c, d), toLine(c, a, b), toLine(d, a, b));
}
