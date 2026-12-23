// kinematics.js — pure geometry for a two-link leg (no physics).
//
// Angle conventions (used everywhere in this project):
//   hip  = 0° means the thigh points straight down; positive swings it FORWARD.
//   knee = 0° means the leg is straight; positive folds the shin BACKWARD.

const DEG = Math.PI / 180;

/**
 * Inverse kinematics: "where should the joints be so the foot is at (x, z)?"
 * x, z are metres relative to the hip (z is negative = below the hip).
 * Returns angles in DEGREES, or null if the point is out of reach.
 * WHY: lets us describe motions (like "push the foot backward") as foot
 * positions, which is much easier to think about than raw angles.
 */
export function footToAngles(x, z, l1, l2) {
  const d2 = x * x + z * z;
  const cosK = (d2 - l1 * l1 - l2 * l2) / (2 * l1 * l2);
  if (cosK > 1 || cosK < -1) return null; // too far or too close
  const knee = Math.acos(cosK);
  const hip = Math.atan2(x, -z) + Math.atan2(l2 * Math.sin(knee), l1 + l2 * Math.cos(knee));
  return { hipDeg: hip / DEG, kneeDeg: knee / DEG };
}

/** Forward kinematics: joint angles (degrees) → foot position (metres). */
export function anglesToFoot(hipDeg, kneeDeg, l1, l2) {
  const a = hipDeg * DEG;
  const s = (hipDeg - kneeDeg) * DEG; // shin's direction from vertical
  return {
    x: l1 * Math.sin(a) + l2 * Math.sin(s),
    z: -l1 * Math.cos(a) - l2 * Math.cos(s),
  };
}
