// brick.js — the maths of one small brick: how it resists being pushed out of shape.
//
// This is the "finite element method". Each brick has 8 corners that can move in 3
// directions. WHY the 3 extra inner shapes ("incompatible modes"): a plain brick is far
// too stiff when it bends, and bending is what brackets do.

const CORNERS = [
  [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
  [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
];
const G = 1 / Math.sqrt(3);
const ALL = 33; // 8 corners × 3 directions + 3 inner shapes × 3 directions
const OUTER = 24;

/** Stress from strain, for a stiffness of 1. Order: xx, yy, zz, xy, yz, zx. */
export function materialMatrix(poisson) {
  const c = 1 / ((1 + poisson) * (1 - 2 * poisson));
  return Array.from({ length: 6 }, (_, i) => Array.from({ length: 6 }, (_, j) => {
    if (i < 3 && j < 3) return c * (i === j ? 1 - poisson : poisson);
    return i === j ? (c * (1 - 2 * poisson)) / 2 : 0;
  }));
}

/** How the corners' places change along the brick's own directions, and the volume factor. */
function shape(corners, [a, b, c]) {
  const local = CORNERS.map(([x, y, z]) => [
    (x * (1 + y * b) * (1 + z * c)) / 8,
    (y * (1 + x * a) * (1 + z * c)) / 8,
    (z * (1 + x * a) * (1 + y * b)) / 8,
  ]);
  const J = [0, 1, 2].map((i) => [0, 1, 2].map((j) =>
    local.reduce((sum, d, n) => sum + d[i] * corners[n][j], 0)));
  const cof = (i, j) => {
    const [p, q] = [(i + 1) % 3, (i + 2) % 3];
    const [r, s] = [(j + 1) % 3, (j + 2) % 3];
    return J[p][r] * J[q][s] - J[p][s] * J[q][r];
  };
  const volume = J[0][0] * cof(0, 0) + J[0][1] * cof(0, 1) + J[0][2] * cof(0, 2);
  const inverse = [0, 1, 2].map((i) => [0, 1, 2].map((j) => cof(j, i) / volume));
  return { local, inverse, volume };
}
const toWorld = (inverse, d) => inverse.map((row) => row[0] * d[0] + row[1] * d[1] + row[2] * d[2]);

/** 6 × 33 numbers that turn corner movements into strain at one point. */
function strainMatrix(corners, point, centre) {
  const { local, inverse, volume } = shape(corners, point);
  const slopes = local.map((d) => toWorld(inverse, d));
  // The inner shapes use the brick's centre, so that a skewed brick still passes the
  // basic check: constant stress in must give constant stress out.
  const f = centre.volume / volume;
  for (let i = 0; i < 3; i++) {
    const d = [0, 0, 0];
    d[i] = -2 * point[i] * f;
    slopes.push(toWorld(centre.inverse, d));
  }
  const B = Array.from({ length: 6 }, () => new Float64Array(ALL));
  slopes.forEach(([x, y, z], n) => {
    const k = 3 * n;
    B[0][k] = x; B[1][k + 1] = y; B[2][k + 2] = z;
    B[3][k] = y; B[3][k + 1] = x;
    B[4][k + 1] = z; B[4][k + 2] = y;
    B[5][k] = z; B[5][k + 2] = x;
  });
  return { B, volume };
}

/**
 * corners: 8 × [x, y, z]. Returns
 *   K: 24 × 24 stiffness
 *   stressAt: 8 matrices (6 × 24), one per corner: corner movements → stress there
 */
export function makeBrick(corners, D) {
  const centre = shape(corners, [0, 0, 0]);
  const K = new Float64Array(ALL * ALL);
  const points = CORNERS.map((c) => strainMatrix(corners, c.map((v) => v * G), centre));
  for (const { B, volume } of points) {
    const DB = D.map((row) => {
      const out = new Float64Array(ALL);
      row.forEach((d, q) => { if (d) for (let j = 0; j < ALL; j++) out[j] += d * B[q][j]; });
      return out;
    });
    for (let q = 0; q < 6; q++) {
      for (let i = 0; i < ALL; i++) {
        const b = B[q][i] * volume;
        if (b) for (let j = 0; j < ALL; j++) K[i * ALL + j] += b * DB[q][j];
      }
    }
  }
  // Solve the inner shapes away: what do they do for given corner movements?
  for (let k = ALL - 1; k >= OUTER; k--) {
    for (let i = 0; i < ALL; i++) {
      if (i === k) continue;
      const f = K[i * ALL + k] / K[k * ALL + k];
      if (f) for (let j = 0; j <= k || j < OUTER; j++) K[i * ALL + j] -= f * K[k * ALL + j];
    }
  }
  const outer = new Float64Array(OUTER * OUTER);
  for (let i = 0; i < OUTER; i++) outer.set(K.subarray(i * ALL, i * ALL + OUTER), i * OUTER);

  const withInner = ({ B }) => D.map((row) => { // stress at one inner point, 6 × 24
    const s = new Float64Array(OUTER);
    row.forEach((d, q) => {
      if (!d) return;
      for (let j = 0; j < OUTER; j++) {
        let b = B[q][j];
        for (let k = OUTER; k < ALL; k++) b -= (B[q][k] * K[k * ALL + j]) / K[k * ALL + k];
        s[j] += d * b;
      }
    });
    return s;
  });
  // Stress is most accurate at the 8 inner points. Stretch it out to the corners.
  const inner = points.map(withInner);
  const stressAt = CORNERS.map((corner) => {
    const out = Array.from({ length: 6 }, () => new Float64Array(OUTER));
    CORNERS.forEach((point, p) => {
      const weight = corner.reduce((w, v, i) => (w * (1 + v * point[i] / G)) / 2, 1);
      for (let q = 0; q < 6; q++) for (let j = 0; j < OUTER; j++) out[q][j] += weight * inner[p][q][j];
    });
    return out;
  });
  return { K: outer, stressAt };
}
