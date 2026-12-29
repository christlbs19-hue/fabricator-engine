// wiredRobot.js — the hexapod, but its motors obey the servo boards instead of the
// simulator's own walking code. No pulse means the motor is off and hangs limp.

import { HexapodSim } from '../physics/hexapodSim.js';
import { legAngles } from '../physics/hexapodGait.js';
import { HEXAPOD } from '../parts/hexapod.js';
import { pulseToDegrees } from './wiring.js';

const DEG = Math.PI / 180;
const SERVO_PERIOD = 0.02; // s. A servo gets a new order with each pulse, 50 times a second
const LYING = 0.115;       // m, feet raised this much = belly on the floor

// WHY gear friction here: a servo that is switched off still resists being turned
// by hand, because of its gearbox. Without it, limp legs would flop like string.
const ROBOT = { ...HEXAPOD, motor: { ...HEXAPOD.motor, gearFriction: 0.03 } }; // N·m

/** Takes the place of the walking code: hands the newest pulses to the motors. */
class ServoWires {
  constructor() { this.stop(); }

  stop() {
    this.time = 0;       // s
    this.waiting = [];   // changes that lie in the future
    this.pulses = new Array(18).fill(0);
    this.angles = new Array(18).fill(0);
    this.nextPulse = 0;
  }

  update(dt) {
    while (this.waiting.length && this.waiting[0].time <= this.time) {
      this.pulses = this.waiting.shift().pulses;
    }
    if (this.time >= this.nextPulse) {
      this.nextPulse += SERVO_PERIOD;
      this.pulses.forEach((pulse, m) => {
        if (pulse > 0) this.angles[m] = pulseToDegrees(pulse, m % 3);
      });
      this.onPulse?.(this.pulses);
    }
    this.time += dt;
    return this.angles;
  }
}

export class WiredRobot extends HexapodSim {
  constructor(mujoco) {
    super(mujoco, ROBOT, new ServoWires());
    this.wires = this.gait;
    this.wires.onPulse = (pulses) => this.powerMotors(pulses);
    this.reset();
  }

  /** Lying on its belly with all motors off. (Like before: only reset sets positions.) */
  reset() {
    super.reset();
    const { qpos } = this.data;
    qpos[2] = this.robot.body.size[2] / 2;
    this.robot.legs.forEach((leg, i) => {
      legAngles(this.robot, leg, 0, 0, LYING).forEach((a, j) => { qpos[7 + 3 * i + j] = a * DEG; });
    });
    this.powerMotors(this.gait.pulses);
    this.mj.mj_forward(this.model, this.data);
  }

  /** A motor without a pulse can't push at all. */
  powerMotors(pulses) {
    const range = this.model.actuator_forcerange;
    this.motorsOn = pulses.map((p) => p > 0);
    this.motorsOn.forEach((on, m) => {
      range[2 * m] = on ? -this.torqueLimit : 0;
      range[2 * m + 1] = on ? this.torqueLimit : 0;
    });
  }

  get time() { return this.wires.time; }

  /** changes: [{ time in s, pulses }], in order. */
  sendPulses(changes) { this.wires.waiting.push(...changes); }
  forgetPulses() { this.wires.waiting = []; }

  readState() {
    const state = super.readState();
    state.motorsOn = this.motorsOn;
    state.motorsAtLimit = state.motorsAtLimit.map((limit, m) => limit && this.motorsOn[m]);
    return state;
  }
}
