// partResult.js — turns the results for 1 N in x, y and z into the real force and material.

/** Stress as one number per vertex (von Mises), in MPa, for a force of 1 N this way. */
export function stressFor(results, direction) {
  const count = results[0].stress.length / 6;
  const out = new Float32Array(count);
  const s = new Float64Array(6);
  for (let n = 0; n < count; n++) {
    for (let q = 0; q < 6; q++) s[q] = direction.reduce((sum, d, i) => sum + d * results[i].stress[6 * n + q], 0);
    const [xx, yy, zz, xy, yz, zx] = s;
    out[n] = Math.sqrt(((xx - yy) ** 2 + (yy - zz) ** 2 + (zz - xx) ** 2) / 2 + 3 * (xy * xy + yz * yz + zx * zx));
  }
  return out;
}

/** Movement of every vertex for 1 N this way, in mm for a stiffness of 1 MPa. */
export function movementFor(results, direction) {
  return results[0].movement.map((_, k) => direction.reduce((sum, d, i) => sum + d * results[i].movement[k], 0));
}

export function peakOf(stress, near) {
  let [peak, at] = [0, 0];
  stress.forEach((s, n) => { if (!near[n] && s > peak) [peak, at] = [s, n]; });
  return { peak, at };
}

// Compared with CalculiX the highest stress can come out up to 15% too low. So the page
// judges with a bit more than it calculated, and "safe" needs that extra margin.
const EXTRA = 1.18;
const ENOUGH = 2;
const MOST_BENDING = 0.1; // of the part's size: beyond this the calculation isn't true any more

/** For 1 N: peak in MPa, most: movement in mm if the stiffness were 1 MPa. size: of the part, in mm. */
export function judgePart({ peak, most, size, force, material }) {
  const stress = peak * force;
  const factor = stress > 0 ? material.limit / 1e6 / (stress * EXTRA) : Infinity;
  const bending = (most * force) / (material.stiffness / 1e6);
  let [state, text] = ['good', 'Safe in this test'];
  if (stress * 1e6 > material.limit) [state, text] = ['bad', material.fails];
  else if (factor < 1) [state, text] = ['bad', 'Too close to its limit'];
  else if (bending > MOST_BENDING * size) [state, text] = ['careful', 'Bends too far for this calculation'];
  else if (factor < ENOUGH) [state, text] = ['careful', 'Close to its limit'];
  return { stress, factor, bending, state, text };
}
