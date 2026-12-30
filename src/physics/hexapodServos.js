// hexapodServos.js — real servos for the legs of the walking robot, from the library of parts.
//
// A servo gets weaker the faster it turns: at its highest speed nothing is left. A robot that can
// stand may therefore still be too weak to walk.

import { partOf } from '../library/catalogue.js';
import { constantsOf, FULL_AT } from '../machine/motors.js';

export const LEG_SERVOS = ['servo-sg90', 'servo-metal', 'servo-standard', 'servo-strong', 'servo-20kg', 'servo-35kg'];
const RPM = (2 * Math.PI) / 60;

/** SI units: N·m, rad/s, kg, kg·m². */
export function legServo(id) {
  const { name, motor, mass, unsure } = partOf(id);
  const { inertia, brake } = constantsOf(motor);
  return {
    id, name, unsure, inertia, stall: motor.stall, free: motor.free * RPM, mass: mass / 1000,
    // It holds its place like a spring, and brakes on its way: the same as on the Machine page (motors.js)
    stiffness: motor.stall / FULL_AT, damping: 1.9 * brake,
  };
}

/** The most it can push while it turns this fast in the same direction. Against its direction: no more than stuck. */
export const mostAt = ({ stall, free }, speed) => stall * Math.min(1, Math.max(0, 1 - speed / free));
