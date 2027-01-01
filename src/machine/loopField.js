// loopField.js — the field of a coil that isn't round: rectangular, oval, or any other loop. SI units.
//
// As in magnetField.js a coil is two ends. Such an end is a flat sheet, evenly charged, plus the field of the
// current around it. For a sheet with straight sides there are exact formulas, one for each side: a logarithm
// for the field across, and the solid angle under which you see the sheet for the field straight up. (That
// is how the gravity of flat plates is worked out too; O. D. Kellogg, Foundations of Potential Theory, 1929.)
// Round corners are a few short straight sides.

/** What addEnd() needs to know of a loop: its sides. */
export class Loop {
  constructor(points) {
    this.count = points.length;
    this.sides = new Float64Array(5 * points.length); // x, y, along x, along y, length
    this.area = 0;
    points.forEach(([x, y], i) => {
      const [u, v] = points[(i + 1) % points.length];
      const long = Math.hypot(u - x, v - y);
      this.sides.set([x, y, (u - x) / long, (v - y) / long, long], 5 * i);
      this.area += (x * v - u * y) / 2;
    });
  }

  /** Spots that stand for its area: [x, y, share of the area]. */
  spots() {
    const list = [];
    const out = [[0.1127016654, 5 / 18], [0.5, 8 / 18], [0.8872983346, 5 / 18]];
    for (let i = 0; i < this.count; i++) {
      const [x, y, dx, dy, long] = this.sides.subarray(5 * i, 5 * i + 5);
      const share = ((x * dy - y * dx) * long) / 2 / this.area; // the triangle from the middle to this side
      const parts = Math.max(1, Math.min(5, Math.ceil((long / Math.sqrt(this.area)) * 5)));
      for (let k = 0; k < parts; k++) {
        const t = (long * (k + 0.5)) / parts;
        for (const [q, s] of out) { const f = Math.sqrt(q); list.push([f * (x + t * dx), f * (y + t * dy), (share * s) / parts]); }
      }
    }
    return list;
  }
}

/**
 * The field of one end of a coil with this loop at (x, y), "up" beyond it, for a current of 1 A for each
 * metre of length. Adds share times it to "to": [along x, along y, up], in A/m.
 */
export function addEnd({ sides, count }, x, y, up, share, to) {
  const high = Math.abs(up);
  let [hx, hy, angle, within] = [0, 0, 0, true];
  for (let i = 0; i < 5 * count; i += 5) {
    const [tx, ty, long] = [sides[i + 2], sides[i + 3], sides[i + 4]];
    const [px, py] = [sides[i] - x, sides[i + 1] - y];
    const from = px * tx + py * ty;
    const to_ = from + long;
    const away = px * ty - py * tx; // from here to the line of this side, outwards
    if (away < 0) within = false;
    const r1 = Math.sqrt(px * px + py * py + up * up);
    const r2 = Math.sqrt(to_ * to_ + away * away + up * up);
    const log = Math.log((r1 + r2 + long) / Math.max(r1 + r2 - long, 1e-6 * long)); // on the side itself it has no end
    hx += ty * log;
    hy -= tx * log;
    angle += Math.atan2(to_ * away * (r2 - high), away * away * r2 + high * to_ * to_) - Math.atan2(from * away * (r1 - high), away * away * r1 + high * from * from);
  }
  const part = share / (4 * Math.PI);
  to[0] -= part * hx;
  to[1] -= part * hy;
  to[2] += share * (within ? 0.5 * Math.sign(up) : 0) - part * angle * Math.sign(up);
}
