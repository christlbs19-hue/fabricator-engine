// line.js — a black line on the floor, for robots that follow it. It is only paint: nothing bumps
// into it. Its shape: a rectangle with round corners.
//   { kind: 'line', at: [x, y] of its middle, size: [long, wide], radius, thick } all in mm

const STEPS = 12; // points for each round corner

/** The middle of the line as a closed row of points [x, y], in mm. */
export function linePoints({ at, size: [long, wide], radius }) {
  const points = [];
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], corner) => {
    const [cx, cy] = [at[0] + sx * (long / 2 - radius), at[1] + sy * (wide / 2 - radius)];
    for (let i = 0; i <= STEPS; i++) {
      const a = (corner + i / STEPS) * (Math.PI / 2);
      points.push([cx + radius * Math.cos(a), cy + radius * Math.sin(a)]);
    }
  });
  return points;
}

/** How dark the floor is at a point in mm: 0 is white, 1 is black. Wood is in between, but light. */
export function darkAt(lines, x, y) {
  const WOOD = 0.12;
  let dark = WOOD;
  for (const line of lines) {
    // How far from the middle of the line? First to a rectangle with round corners.
    const { at, size, radius, thick } = line;
    const [dx, dy] = [Math.abs(x - at[0]) - (size[0] / 2 - radius), Math.abs(y - at[1]) - (size[1] / 2 - radius)];
    const far = Math.abs(Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - radius);
    const share = Math.min(1, Math.max(0, thick / 2 + 0.5 - far)); // its edge is 1 mm wide
    dark = Math.max(dark, WOOD + share * (0.95 - WOOD));
  }
  return dark;
}
