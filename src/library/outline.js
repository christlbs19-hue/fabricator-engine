// outline.js — flat loops with round corners. Any unit of length.

/**
 * A rectangle with round corners as a list of points, counterclockwise. wide, deep: outside sizes, r: of the
 * corners. The short sides of a corner lie a bit outside the arc, so that it encloses just as much. count: of those in each corner.
 */
export function rounded(wide, deep, r, count = 3) {
  const [x, y] = [wide / 2, deep / 2];
  const corner = Math.min(r, x, y);
  const points = [];
  if (corner < 1e-9 * wide) return [[x, -y], [x, y], [-x, y], [-x, -y]];
  const step = Math.PI / 2 / count;
  // The ends of the arc stay on the straight sides; the points between move out
  // a: so far that 2 triangles with one and count - 2 with two of these points make the quarter of a circle
  const all = Math.PI / 2 / Math.sin(step);
  const a = count > 2 ? (Math.sqrt(1 + (count - 2) * all) - 1) / (count - 2) : count > 1 ? all / 2 : 1;
  [[1, -1, -1], [1, 1, 0], [-1, 1, 1], [-1, -1, 2]].forEach(([sx, sy, quarter]) => {
    for (let k = 0; k <= count; k++) {
      const way = (quarter * Math.PI) / 2 + k * step;
      const far = corner * (k === 0 || k === count ? 1 : a);
      points.push([sx * (x - corner) + far * Math.cos(way), sy * (y - corner) + far * Math.sin(way)]);
    }
  });
  return points.filter(([u, v], i) => { const [p, q] = points[(i + 1) % points.length]; return Math.hypot(p - u, q - v) > 1e-9 * wide; });
}
