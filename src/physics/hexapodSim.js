// hexapodSim.js — the physics of the six-legged robot, with NO graphics.
//
// Same RULE as the leg: we only set motor TARGETS. Whether the robot really
// walks is decided by torque, weight and friction. Only reset() sets positions.

import { buildHexapodXML, JOINTS } from './hexapodModel.js';
import { TripodGait } from './hexapodGait.js';
import { GAIT } from '../parts/hexapod.js';

const DEG = Math.PI / 180;
const TOUCH_THRESHOLD = 0.05; // N
const SLIP_THRESHOLD = 0.02;  // m/s
const GAIT_EVERY = 0.005;     // s. New motor targets 200 times a second, like a real controller
const SPEED_SMOOTHING = 0.5;  // s. The body surges with each step; show the average

export class HexapodSim {
  /** walker: decides the 18 motor angles. Milestone 3 swaps in a circuit board here. */
  constructor(mujoco, robot, walker = new TripodGait(robot, GAIT)) {
    this.mj = mujoco;
    this.robot = robot;
    this.model = mujoco.MjModel.from_xml_string(buildHexapodXML(robot));
    this.data = new mujoco.MjData(this.model);
    this.gait = walker;

    const id = (type, name) => mujoco.mj_name2id(this.model, type.value, name);
    const T = mujoco.mjtObj;
    this.ids = {
      body: id(T.mjOBJ_BODY, 'body'),
      thighs: robot.legs.map((_, i) => id(T.mjOBJ_BODY, `thigh_${i}`)),
      shins: robot.legs.map((_, i) => id(T.mjOBJ_BODY, `shin_${i}`)),
      feet: robot.legs.map((_, i) => id(T.mjOBJ_GEOM, `foot_${i}`)),
      // Same order as the actuators: swing, lift, knee of leg 0, then leg 1...
      motors: robot.legs.flatMap((_, i) => JOINTS.map((j) => id(T.mjOBJ_GEOM, `${j}_motor_${i}`))),
      standKey: id(T.mjOBJ_KEY, 'stand'),
    };
    this.motorNames = robot.legs.flatMap(({ name }) => JOINTS.map((j) => `${name} ${j}`));
    this.torqueLimit = robot.motor.maxTorque;
    this.bodyMass = robot.body.mass;
    this.afterStep = null; // legStress.js listens here
    this.stepsPerGait = Math.round(GAIT_EVERY / this.model.opt.timestep);
    this.reset();
  }

  reset() {
    this.mj.mj_resetDataKeyframe(this.model, this.data, this.ids.standKey);
    this.mj.mj_forward(this.model, this.data);
    this.gait.stop();
    this.stepCount = 0;
    this.velocity = [0, 0];
  }

  // ---- Controls ---------------------------------------------------------

  /** forward and turn from -1 to 1. (0, 0) means: finish the step, then stand. */
  walk(forward, turn) {
    this.gait.command(forward, turn);
  }

  setSpeed(metresPerSecond) { this.gait.settings.speed = metresPerSecond; }
  setStepHeight(metres) { this.gait.settings.stepHeight = metres; }

  /** Hard torque limit for ALL 18 motors, in N·m. */
  setTorqueLimit(nm) {
    this.torqueLimit = nm;
    const range = this.model.actuator_forcerange; // 2 numbers per motor: [min, max]
    for (let a = 0; a < this.model.nu; a++) {
      range[2 * a] = -nm;
      range[2 * a + 1] = nm;
    }
  }

  setBodyMass(kg) {
    // WHY inertia too: this body can rotate, and a heavier box is also harder to turn.
    const b = this.ids.body;
    const scale = kg / this.bodyMass;
    this.model.body_mass[b] = kg;
    for (let i = 0; i < 3; i++) this.model.body_inertia[3 * b + i] *= scale;
    this.bodyMass = kg;
    this.refreshModel();
  }

  /**
   * Other tubes in all legs, without interrupting the walk.
   * WHY a fresh model: MuJoCo works out weight and inertia from the shapes only while
   * reading its XML. We let it do that and copy the numbers for the changed parts.
   */
  setLegTubes({ radius, massPerMetre }) {
    const other = (part) => ({ ...part, radius, mass: massPerMetre * part.length });
    this.robot = { ...this.robot, thigh: other(this.robot.thigh), shin: other(this.robot.shin) };
    const fresh = this.mj.MjModel.from_xml_string(buildHexapodXML(this.robot));
    const { model } = this;
    const bodies = [...this.ids.thighs, ...this.ids.shins];
    const geoms = Array.from(model.geom_bodyid, (b, g) => (bodies.includes(b) ? g : -1)).filter((g) => g >= 0);
    const copy = (items, fields) => {
      for (const [field, width] of Object.entries(fields)) {
        const from = fresh[field];
        const to = model[field];
        for (const i of items) for (let k = i * width; k < (i + 1) * width; k++) to[k] = from[k];
      }
    };
    copy(bodies, { body_mass: 1, body_ipos: 3, body_iquat: 4, body_inertia: 3, body_sameframe: 1 });
    copy(geoms, { geom_size: 3, geom_pos: 3, geom_quat: 4, geom_rbound: 1, geom_aabb: 6, geom_sameframe: 1 });
    fresh.delete();
    this.refreshModel();
  }

  refreshModel() {
    // MuJoCo prepares some numbers from the masses. Redo them, using spare data
    // so that the running simulation isn't disturbed.
    const spare = new this.mj.MjData(this.model);
    this.mj.mj_setConst(this.model, spare);
    spare.delete();
  }

  setFootFriction(mu) {
    for (const g of this.ids.feet) this.model.geom_friction[3 * g] = mu;
  }

  // ---- Time stepping ----------------------------------------------------

  advance(seconds) {
    const dt = this.model.opt.timestep;
    const n = Math.round(seconds / dt);
    const blend = dt / SPEED_SMOOTHING;
    for (let i = 0; i < n; i++) {
      if (this.stepCount % this.stepsPerGait === 0) {
        const angles = this.gait.update(this.stepsPerGait * dt);
        const { ctrl } = this.data;
        for (let a = 0; a < angles.length; a++) ctrl[a] = angles[a] * DEG;
      }
      this.stepCount++;
      this.mj.mj_step(this.model, this.data);
      this.afterStep?.();
      const { qvel } = this.data;
      for (const k of [0, 1]) this.velocity[k] += (qvel[k] - this.velocity[k]) * blend;
    }
  }

  // ---- Readouts -----------------------------------------------------------

  /** Slipping is measured where the ball touches the floor; see legSim.js for why. */
  footState(i) {
    const s = this.data.sensordata;
    const [force, vx, vy, , spinX, spinY] = [0, 1, 2, 3, 4, 5].map((k) => s[7 * i + k]);
    const r = this.robot.foot.radius;
    const speed = Math.hypot(vx - spinY * r, vy + spinX * r);
    if (force <= TOUCH_THRESHOLD) return 'air';
    return speed > SLIP_THRESHOLD ? 'slip' : 'grip';
  }

  readState() {
    const [x, y, z] = this.data.qpos;
    const b = 9 * this.ids.body;
    const rot = this.data.xmat; // rotation matrix: columns are the body's own directions
    const heading = Math.atan2(rot[b + 3], rot[b]);
    const upward = Math.max(-1, Math.min(1, rot[b + 8])); // 1 = level, 0 = on its side

    const torques = Array.from(this.data.actuator_force);
    let busiest = 0;
    torques.forEach((t, a) => { if (Math.abs(t) > Math.abs(torques[busiest])) busiest = a; });

    return {
      x, y, z,
      headingDeg: heading / DEG,
      tiltDeg: Math.acos(upward) / DEG,
      // Speed along the direction the robot faces; negative = backward.
      speed: this.velocity[0] * Math.cos(heading) + this.velocity[1] * Math.sin(heading),
      motorsAtLimit: torques.map((t) => Math.abs(t) >= 0.999 * this.torqueLimit),
      busiest: { name: this.motorNames[busiest], torque: Math.abs(torques[busiest]) },
      torqueLimit: this.torqueLimit,
      feet: this.robot.legs.map((_, i) => this.footState(i)),
    };
  }
}
