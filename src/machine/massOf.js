// massOf.js — weight, centre of gravity and inertia (how hard something is to turn).
// In mm and grams, so inertia is in g·mm². { mass, centre, inertia: [xx, yy, zz, xy, xz, yz] around the centre }

import { cross, unit } from '../model/vec.js';
import { areaOf, volumeOf } from '../library/solids.js';

const box3 = (mass, [a, b, c]) => [(mass * (b * b + c * c)) / 12, (mass * (a * a + c * c)) / 12, (mass * (a * a + b * b)) / 12, 0, 0, 0];

/** Any closed mesh: add up a pyramid from the origin to every triangle. density in g per mm³. */
export function massOfMesh({ vertices: v, triangles }, density) {
  let volume = 0;
  const first = [0, 0, 0];
  const second = [0, 0, 0, 0, 0, 0]; // sums of xx, yy, zz, xy, xz, yz
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [v[3 * triangles[t + k]], v[3 * triangles[t + k] + 1], v[3 * triangles[t + k] + 2]]);
    const n = cross(b, c);
    const six = a[0] * n[0] + a[1] * n[1] + a[2] * n[2];
    volume += six / 6;
    for (let i = 0; i < 3; i++) first[i] += (six / 24) * (a[i] + b[i] + c[i]);
    [[0, 0], [1, 1], [2, 2], [0, 1], [0, 2], [1, 2]].forEach(([i, j], k) => {
      second[k] += (six / 120) * (2 * (a[i] * a[j] + b[i] * b[j] + c[i] * c[j]) + a[i] * b[j] + a[j] * b[i] + a[i] * c[j] + a[j] * c[i] + b[i] * c[j] + b[j] * c[i]);
    });
  }
  const mass = volume * density;
  const centre = first.map((x) => x / volume);
  const [xx, yy, zz, xy, xz, yz] = second.map((s, k) => {
    const [i, j] = [[0, 0], [1, 1], [2, 2], [0, 1], [0, 2], [1, 2]][k];
    return density * s - mass * centre[i] * centre[j];
  });
  return { mass, centre, inertia: [yy + zz, xx + zz, xx + yy, -xy, -xz, -yz] };
}

/** One simple solid, in its part's own directions. */
function massOfSolid(solid, mass) {
  if (solid.kind === 'box') return { mass, centre: solid.min.map((m, i) => (m + solid.max[i]) / 2), inertia: box3(mass, solid.max.map((m, i) => m - solid.min[i])) };
  if (solid.kind === 'ball') { const i = 0.1 * mass * solid.d ** 2; return { mass, centre: solid.at, inertia: [i, i, i, 0, 0, 0] }; }
  if (solid.kind === 'ring') return massOfSolid({ kind: 'rod', from: [0, 0, solid.from], axis: [0, 0, 1], d: solid.d, bore: 2 * Math.sqrt(areaOf(solid.outline) / Math.PI), length: solid.length }, mass);
  if (solid.kind === 'rod') {
    const axis = unit(solid.axis);
    const [r2, long] = [(solid.d ** 2 + solid.bore ** 2) / 4, solid.length];
    const [along, side] = [(mass * r2) / 2, (mass * (3 * r2 + long * long)) / 12];
    const at = (i, j) => (i === j ? side : 0) + (along - side) * axis[i] * axis[j];
    return { mass, centre: solid.from.map((f, i) => f + (axis[i] * long) / 2), inertia: [at(0, 0), at(1, 1), at(2, 2), at(0, 1), at(0, 2), at(1, 2)] };
  }
  if (solid.hole) { // the whole block without the one that is missing in it
    const [all, less] = [areaOf(solid.outline), areaOf(solid.hole)];
    const [a, b] = [solid.outline, solid.hole].map((outline, i) => massOfSolid({ ...solid, outline, hole: undefined, as: 'box' }, (mass * (i ? less : all)) / (all - less)));
    return { mass, centre: a.centre, inertia: a.inertia.map((v, i) => v - b.inertia[i]) };
  }
  // Something with an outline: like the round disc or block that fits around it. Close enough for a nut or gear.
  const [xs, ys] = [0, 1].map((i) => solid.outline.map((p) => p[i]));
  const size = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), solid.length];
  const round = solid.as !== 'box' && Math.abs(size[0] - size[1]) < 0.3 * size[0];
  const [min, max] = [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]];
  const centre = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, solid.from + solid.length / 2];
  if (!round) return { mass, centre, inertia: box3(mass, size) };
  const r2 = (0.9 * (size[0] / 2)) ** 2 + (solid.bore / 2) ** 2;
  return { mass, centre, inertia: [(mass * (3 * r2 + solid.length ** 2)) / 12, (mass * (3 * r2 + solid.length ** 2)) / 12, (mass * r2) / 2, 0, 0, 0] };
}

/** Several together: moves each inertia to the common centre. */
export function together(list) {
  const mass = list.reduce((s, m) => s + m.mass, 0);
  const centre = [0, 1, 2].map((i) => list.reduce((s, m) => s + m.mass * m.centre[i], 0) / mass);
  const inertia = [0, 0, 0, 0, 0, 0];
  for (const m of list) {
    const [x, y, z] = m.centre.map((c, i) => c - centre[i]);
    [y * y + z * z, x * x + z * z, x * x + y * y, -x * y, -x * z, -y * z].forEach((v, k) => { inertia[k] += m.inertia[k] + m.mass * v; });
  }
  return { mass, centre, inertia };
}

/** Real parts: the weight is known, and we spread it evenly over their simple solids. */
export function massOfSolids(solids, mass) {
  const all = solids.reduce((s, x) => s + volumeOf(x), 0);
  return together(solids.map((s) => massOfSolid(s, (mass * volumeOf(s)) / all)));
}

/** The same thing standing somewhere else. place: see library/place.js. */
export function massAt({ mass, centre, inertia }, place) {
  const [xx, yy, zz, xy, xz, yz] = inertia;
  const own = [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]];
  const R = [0, 1, 2].map((i) => [place.x[i], place.y[i], place.z[i]]);
  const at = (i, j) => { let s = 0; for (let k = 0; k < 3; k++) for (let l = 0; l < 3; l++) s += R[i][k] * own[k][l] * R[j][l]; return s; };
  return { mass, centre: R.map((r, i) => place.at[i] + r[0] * centre[0] + r[1] * centre[1] + r[2] * centre[2]), inertia: [at(0, 0), at(1, 1), at(2, 2), at(0, 1), at(0, 2), at(1, 2)] };
}
