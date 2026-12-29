// hexapodGait.js — WHERE each foot should be while walking. Pure geometry, no physics.
//
// The robot walks as a "tripod": three feet push backward along the floor, which
// drives the body forward, while the other three lift and step ahead. Then they swap.

import { footToAngles } from './kinematics.js';

const DEG = Math.PI / 180;

/**
 * Motor angles [swing, lift, knee] in degrees that put one foot at its resting
 * place plus an offset. dx, dy, dz are metres in the BODY's directions.
 */
export function legAngles(robot, leg, dx, dy, dz) {
  // Turn the offset into the leg's own directions: "out" along the leg, "side" across it.
  const c = Math.cos(leg.angleDeg * DEG);
  const s = Math.sin(leg.angleDeg * DEG);
  const out = robot.footReach + dx * c + dy * s;
  const side = -dx * s + dy * c;

  // Point the leg at the foot; what's left is the flat two-link problem of Milestone 1.
  const swing = Math.atan2(side, out) / DEG;
  const reach = Math.hypot(out, side) - robot.hipLink.length;
  const angles = footToAngles(reach, -robot.standHeight + dz, robot.thigh.length, robot.shin.length);
  if (!angles) throw new Error(`foot of the ${leg.name} leg is out of reach`);
  return [swing, angles.hipDeg, angles.kneeDeg];
}

export class TripodGait {
  constructor(robot, settings) {
    this.robot = robot;
    this.settings = { ...settings }; // speed and stepHeight can change while walking
    this.stop();
  }

  /** Stop at once: every foot goes to its resting place. */
  stop() {
    this.wanted = { forward: 0, turn: 0 };
    this.current = { forward: 0, turn: 0 };
    this.phase = 0; // 0 → 1 over one cycle
    this.walking = false;
  }

  /** forward and turn go from -1 to 1. Positive turn is to the left. */
  command(forward, turn) {
    this.wanted = { forward, turn };
  }

  /** Move the clock on by dt seconds. Returns 18 motor angles in degrees. */
  update(dt) {
    const { period, rampTime } = this.settings;
    // Glide toward the wanted command instead of jumping to it.
    for (const k of ['forward', 'turn']) {
      const gap = this.wanted[k] - this.current[k];
      this.current[k] += Math.sign(gap) * Math.min(Math.abs(gap), dt / rampTime);
    }
    const asked = this.wanted.forward !== 0 || this.wanted.turn !== 0;
    const moving = this.current.forward !== 0 || this.current.turn !== 0;
    if (asked) this.walking = true;

    if (this.walking) {
      const before = Math.floor(this.phase * 2);
      this.phase += dt / period;
      // WHY wait for the half-cycle mark: all six feet are down then, so
      // stopping there never leaves a foot in the air.
      const feetDown = Math.floor(this.phase * 2) !== before;
      this.phase %= 1;
      if (feetDown && !asked && !moving) {
        this.walking = false;
        this.phase = 0;
      }
    }
    return this.robot.legs.flatMap((leg) => legAngles(this.robot, leg, ...this.footOffset(leg)));
  }

  /** How far one foot is from its resting place right now: [dx, dy, dz]. */
  footOffset(leg) {
    if (!this.walking) return [0, 0, 0];
    const { speed, turnRadius, period, stepHeight } = this.settings;

    // How the body should move above this foot: straight ahead, plus around its centre.
    let forward = this.current.forward;
    let turn = this.current.turn;
    const total = Math.abs(forward) + Math.abs(turn);
    if (total > 1) { forward /= total; turn /= total; } // both at once: share the speed
    const footX = leg.x + this.robot.footReach * Math.cos(leg.angleDeg * DEG);
    const footY = leg.y + this.robot.footReach * Math.sin(leg.angleDeg * DEG);
    const spin = (turn * speed) / turnRadius; // rad/s
    const vx = forward * speed - spin * footY;
    const vy = spin * footX;

    // Each foot pushes for half a cycle, then steps for the other half.
    const stride = period / 2; // s
    const p = (this.phase + leg.group * 0.5) % 1;
    let along; // +0.5 = furthest ahead, -0.5 = furthest behind
    let dz = 0;
    if (p < 0.5) {
      along = 0.5 - 2 * p; // constant speed, so all pushing feet agree
    } else {
      const q = 2 * p - 1;
      along = -Math.cos(Math.PI * q) / 2; // starts and lands gently
      dz = stepHeight * Math.sin(Math.PI * q);
    }
    return [vx * stride * along, vy * stride * along, dz];
  }
}
