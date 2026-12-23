// pushStep.js — the "Push step" motion, described as a foot path.
//
// The motors are only given TARGET ANGLES. Whether the body actually moves
// forward depends on physics: if the foot grips the floor, pushing the foot
// backward shoves the body forward. If the floor is slippery, the foot just
// slides backward instead.

import { footToAngles } from './kinematics.js';
import { STAND_HEIGHT } from './buildModel.js';

export const PUSH = {
  waitBefore: 0.3, // s  settle first
  duration: 0.35,  // s  how long the push takes (shorter = harder shove)
  distance: 0.06,  // m  how far back the foot is driven, relative to the hip
};

// Smooth 0→1 curve, so the motors aren't asked to jump instantly.
const smooth = (u) => u * u * (3 - 2 * u);

/**
 * Target joint angles (degrees) at time t seconds after Push step started.
 * Returns { hipDeg, kneeDeg, done }.
 */
export function pushStepTargets(t, robot) {
  const u = Math.min(Math.max((t - PUSH.waitBefore) / PUSH.duration, 0), 1);
  const footX = -PUSH.distance * smooth(u);
  const angles = footToAngles(footX, -STAND_HEIGHT, robot.thigh.length, robot.shin.length);
  return { ...angles, done: t > PUSH.waitBefore + PUSH.duration + 0.5 };
}
