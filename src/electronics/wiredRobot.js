// wiredRobot.js — the hexapod with real electronics: its motors obey the servo boards,
// and everything runs on a battery. No pulse, or no power, means a motor hangs limp.

import { HexapodSim } from '../physics/hexapodSim.js';
import { legAngles } from '../physics/hexapodGait.js';
import { HEXAPOD } from '../parts/hexapod.js';
import { SERVO_POWER } from '../parts/power.js';
import { PowerSupply } from './powerSupply.js';
import { pulseToDegrees } from './wiring.js';

const DEG = Math.PI / 180;
const GRAVITY = 9.81;
const SERVO_PERIOD = 0.02;   // s. A servo gets a new order with each pulse, 50 times a second
const LYING = 0.115;         // m, feet raised this much = belly on the floor
const SENSOR_SMOOTHING = 0.02; // s, like the filter inside the balance sensor
const SLOPE_SPEED = 15;      // degrees per second, so the ground never jumps
const MOTION_DATA = 7 * 6;   // the balance sensor comes after the six feet in <sensor>

// WHY gear friction here: a servo that is switched off still resists being turned
// by hand, because of its gearbox. Without it, limp legs would flop like string.
const ROBOT = { ...HEXAPOD, motor: { ...HEXAPOD.motor, gearFriction: 0.03 } }; // N·m

/** Takes the place of the walking code: hands the newest pulses to the motors. */
class ServoWires {
  constructor() { this.stop(); }

  stop() {
    this.time = 0; // s
    this.angles = new Array(18).fill(0);
    this.nextPulse = 0;
    this.cut();
  }

  /** No more pulses, now or later. */
  cut() {
    this.waiting = []; // changes that lie in the future
    this.pulses = new Array(18).fill(0);
    this.motorsOn = new Array(18).fill(false);
  }

  update(dt) {
    while (this.waiting.length && this.waiting[0].time <= this.time) {
      this.pulses = this.waiting.shift().pulses;
    }
    if (this.time >= this.nextPulse) {
      this.nextPulse += SERVO_PERIOD;
      this.motorsOn = this.pulses.map((pulse) => pulse > 0);
      this.pulses.forEach((pulse, m) => {
        if (pulse > 0) this.angles[m] = pulseToDegrees(pulse, m % 3);
      });
    }
    this.onTick?.(dt);
    this.time += dt;
    return this.angles;
  }
}

export class WiredRobot extends HexapodSim {
  constructor(mujoco) {
    super(mujoco, ROBOT, new ServoWires());
    this.wires = this.gait;
    this.wires.onTick = (dt) => this.updateElectronics(dt);
    this.power = new PowerSupply();
    this.ratedTorque = this.torqueLimit;
    this.slope = 0;       // degrees right now, positive = uphill
    this.wantedSlope = 0; // where it is heading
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
    this.mj.mj_forward(this.model, this.data);
    this.accel = [0, 0, 1]; // g
    this.gyro = [0, 0, 0];  // degrees per second
    if (!this.power) return; // still inside HexapodSim's constructor
    this.power.reset();
    this.setSlopeNow(this.wantedSlope);
    this.accel = [Math.sin(this.slope * DEG), 0, Math.cos(this.slope * DEG)];
    this.setStrength();
  }

  /** The torque limit at the motors' rated voltage. The real limit follows the battery. */
  setRatedTorque(nm) { this.ratedTorque = nm; }

  setSlope(degrees) { this.wantedSlope = degrees; }

  // WHY turn gravity instead of the floor: for the physics it is exactly the same, and
  // the floor stays endless. electronicsScene.js turns the picture to match.
  setSlopeNow(degrees) {
    this.slope = degrees;
    const g = this.model.opt.gravity;
    g[0] = -GRAVITY * Math.sin(degrees * DEG);
    g[2] = -GRAVITY * Math.cos(degrees * DEG);
  }

  /** Runs 200 times a second, between physics steps. */
  updateElectronics(dt) {
    // Motors → current → voltage → how strong the motors are next
    const { ratedVolts, ampsPerNewtonMetre, idleAmps } = SERVO_POWER;
    let amps = 0;
    this.data.actuator_force.forEach((torque, m) => {
      if (this.wires.motorsOn[m]) amps += idleAmps + Math.abs(torque) * ampsPerNewtonMetre;
    });
    this.power.step(dt, amps);
    // The servo boards' memory lives on the Pico's supply, so it is lost too.
    if (!this.power.picoOn) this.wires.cut();
    this.setStrength();

    const gap = this.wantedSlope - this.slope;
    if (gap) this.setSlopeNow(this.slope + Math.sign(gap) * Math.min(Math.abs(gap), SLOPE_SPEED * dt));

    const s = this.data.sensordata;
    const blend = dt / SENSOR_SMOOTHING;
    for (let i = 0; i < 3; i++) {
      this.accel[i] += (s[MOTION_DATA + i] / GRAVITY - this.accel[i]) * blend;
      this.gyro[i] += (s[MOTION_DATA + 3 + i] / DEG - this.gyro[i]) * blend;
    }
  }

  setStrength() {
    this.torqueLimit = this.ratedTorque * this.power.strength;
    const range = this.model.actuator_forcerange;
    this.wires.motorsOn.forEach((on, m) => {
      const limit = on ? this.torqueLimit : 0;
      range[2 * m] = -limit;
      range[2 * m + 1] = limit;
    });
  }

  get time() { return this.wires.time; }

  /** changes: [{ time in s, pulses }], in order. */
  sendPulses(changes) { if (this.power.picoOn) this.wires.waiting.push(...changes); }
  forgetPulses() { this.wires.waiting = []; }

  /** What the Pico can measure: battery voltage and the balance sensor. */
  readSensors() {
    return { battery: this.power.batteryVolts, accel: [...this.accel], gyro: [...this.gyro] };
  }

  readState() {
    const state = super.readState();
    const working = this.power.motorsPowered;
    state.motorsOn = this.wires.motorsOn.map((on) => on && working);
    state.motorsAtLimit = state.motorsAtLimit.map((limit, m) => limit && state.motorsOn[m]);
    // Tilt compared to level, not to the sloping ground
    const b = 9 * this.ids.body;
    const rot = this.data.xmat;
    const level = rot[b + 2] * Math.sin(this.slope * DEG) + rot[b + 8] * Math.cos(this.slope * DEG);
    state.tiltDeg = Math.acos(Math.max(-1, Math.min(1, level))) / DEG;
    state.slope = this.slope;
    const { amps, batteryVolts, motorVolts, charge, fuseBlown, flat, picoOn } = this.power;
    state.power = { amps, batteryVolts, motorVolts, charge, fuseBlown, flat, picoOn };
    return state;
  }
}
