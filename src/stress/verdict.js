// verdict.js — turns the numbers for 1 newton into an answer for the real force and material.

export const ENOUGH = 2; // a safety factor of 2 is a common minimum when nobody can get hurt

// The calculation assumes the shape hardly changes. Beyond this it isn't true any more.
const MOST_BENDING = 0.1; // of the plate's length

/** result: one direction from analysePlate. SI units in and out. */
export function judge(result, force, material, length) {
  const stress = result.peak * force;
  const factor = stress > 0 ? material.limit / stress : Infinity;
  let furthest = 0;
  for (let i = 0; i < result.movement.length; i += 3) {
    furthest = Math.max(furthest, Math.hypot(...result.movement.subarray(i, i + 3)));
  }
  const bending = (furthest * force) / material.stiffness;

  let state = 'good';
  let text = 'Safe in this test';
  if (factor < 1) [state, text] = ['bad', material.fails];
  else if (bending > MOST_BENDING * length) [state, text] = ['careful', 'Bends too far for this calculation'];
  else if (factor < ENOUGH) [state, text] = ['careful', 'Close to its limit'];
  return { stress, factor, bending, state, text };
}
