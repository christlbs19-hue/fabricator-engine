// alike.js — choosing many edges with one tap: "all like this one".

import { cross, length, sub, unit } from './vec.js';

const near = (a, b) => Math.abs(a - b) < 1e-2 * Math.max(1, a);

/** Which way an edge runs, or null if it is bent. */
function wayOf({ lines }, { start, count }) {
  const point = (n) => Array.from(lines.subarray(3 * n, 3 * n + 3));
  return count === 2 ? unit(sub(point(start + 1), point(start))) : null;
}

/** The ids of all edges that are as long and run the same way. For a box: the four upright ones. */
export function alikeEdges(picture, id) {
  const one = picture.edges.find((e) => e.id === id);
  const way = wayOf(picture, one);
  return picture.edges.filter((e) => {
    if (!near(e.length, one.length)) return false;
    const other = wayOf(picture, e);
    return way && other ? length(cross(way, other)) < 1e-3 : way === other;
  }).map((e) => e.id);
}
