// motors.js — how a real motor behaves, from the few numbers of its datasheet.
//
// A turning motor works against its own supply: the faster, the less current, the less force.
//   current = (voltage − push × speed) / resistance        torque = pull × current − friction
// From "stuck": stall torque and current. From "running free": speed and current. That is
// enough for all four constants, at the slow shaft after the gearbox.
//
// What datasheets don't give is how heavy the inside is to spin up. Small motors need about
// 0.04 s to come to speed, with their gearbox and nothing on the shaft; we use that (an estimate).

const SPIN_UP = 0.04; // s
const RPM = (2 * Math.PI) / 60;

/** For a dc motor or servo. SI: N·m and rad/s, or N and m/s for one that pushes straight. */
export function constantsOf(motor) {
  const free = motor.linear ? motor.free / 1000 : motor.free * RPM;
  const ohms = motor.volts / motor.stallAmps;
  const pull = motor.stall / (motor.stallAmps - motor.freeAmps); // per A
  const push = (motor.volts - ohms * motor.freeAmps) / free;     // V per rad/s
  const brake = (pull * push) / ohms;                            // torque lost per rad/s
  return { ohms, pull, push, brake, friction: pull * motor.freeAmps, inertia: brake * SPIN_UP };
}

/** The most it can push with: N·m, or N. mostAmps: what its driver lets through, for motors that could take far more for a moment. */
export function strongest(motor) {
  if (!motor.mostAmps || motor.mostAmps >= motor.stallAmps) return motor.stall ?? motor.holding ?? motor.force;
  return constantsOf(motor).pull * (motor.mostAmps - motor.freeAmps);
}

/** Current for this voltage and speed, in A. */
export const currentOf = ({ ohms, push }, volts, speed) => (volts - push * speed) / ohms;

// ---- Servo ------------------------------------------------------------------------------------

export const FULL_AT = 6 * (Math.PI / 180); // this far from its target the little motor gets all it can
const FULL_AT_LINE = 0.002;          // m, for a gripper
const RESTS = 0.4 * (Math.PI / 180); // closer than this it rests, like the real ones

/**
 * What the electronics in a servo do: they feed their motor with more voltage the further it is
 * from its target. far: how much is still missing; speed: of the shaft; volts: of the supply.
 */
export function servoVolts(constants, far, speed, volts, linear = false) {
  const [full, rests] = linear ? [FULL_AT_LINE, 1e-4] : [FULL_AT, RESTS];
  if (Math.abs(far) < rests && Math.abs(speed) < 5 * rests) return 0;
  // It also brakes on its way, or it would swing around the target
  // And it knows that its gearbox needs a push before anything moves.
  const start = Math.sign(far) * (constants.friction / constants.pull) * constants.ohms;
  const wish = (volts * far) / full + start - 0.9 * constants.push * speed;
  return Math.max(-volts, Math.min(volts, wish));
}

// ---- Stepper ----------------------------------------------------------------------------------

/**
 * A stepper pulls its shaft to the place where the field points, like a compass needle. Pull
 * more than it can hold, and it jumps to the next place where it fits: it skipped steps.
 * ahead: how far the field is ahead of the shaft, in rad. share: 0 … 1 of its normal current.
 */
export function stepperTorque(motor, ahead, speed, share = 1) {
  const most = motor.most ? motor.most * RPM : fastest(motor);
  const weaker = Math.max(0, 1 - Math.abs(speed) / most); // the current has no time to build up
  return motor.holding * share * weaker * Math.sin((motor.steps / 4) * ahead);
}

/** rad/s at which a stepper has no force left: a rough rule, 1000 turns per minute for 200 steps. */
const fastest = (motor) => (1000 * RPM * 200) / motor.steps;
