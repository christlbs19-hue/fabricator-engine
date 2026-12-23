// legSim.js — the physics of one leg, with NO graphics.
//
// WHY no graphics here: the same class runs in the browser AND in the
// automated tests (Node). Rendering just reads the state this class exposes.
//
// RULE: we never set joint positions to animate. We only set motor TARGETS
// (data.ctrl) and let MuJoCo work out the motion. Reset is the one exception.

import { buildLegXML, standPose } from './buildModel.js';
import { PUSH, pushStepTargets } from './pushStep.js';

const DEG = Math.PI / 180;
const TOUCH_THRESHOLD = 0.05; // N  — less than this counts as "not touching"
const SLIP_THRESHOLD = 0.01;  // m/s — foot sliding faster than this = slipping

export class LegSim {
  constructor(mujoco, robot) {
    this.mj = mujoco;
    this.robot = robot;
    this.model = mujoco.MjModel.from_xml_string(buildLegXML(robot));
    this.data = new mujoco.MjData(this.model);

    // Look up index numbers by name once, so the code below reads clearly.
    const id = (type, name) => mujoco.mj_name2id(this.model, type, name);
    const T = mujoco.mjtObj;
    this.ids = {
      body: id(T.mjOBJ_BODY.value, 'body'),
      thigh: id(T.mjOBJ_BODY.value, 'thigh'),
      shin: id(T.mjOBJ_BODY.value, 'shin'),
      footGeom: id(T.mjOBJ_GEOM.value, 'foot_geom'),
      hipAct: id(T.mjOBJ_ACTUATOR.value, 'hip_motor'),
      kneeAct: id(T.mjOBJ_ACTUATOR.value, 'knee_motor'),
      standKey: id(T.mjOBJ_KEY.value, 'stand'),
    };
    this.torqueLimit = robot.hipMotor.maxTorque;
    this.pushTime = null; // seconds since Push step started, or null
    this.slipDistance = 0; // metres the foot slid along the floor in the last push
    this.reset();
  }

  /** Put everything back to the standing pose. (The only place qpos is written.) */
  reset() {
    this.mj.mj_resetDataKeyframe(this.model, this.data, this.ids.standKey);
    this.mj.mj_forward(this.model, this.data);
    this.pushTime = null;
    this.slipDistance = 0;
  }

  // ---- Controls -------------------------------------------------------

  setTargets(hipDeg, kneeDeg) {
    this.data.ctrl[this.ids.hipAct] = hipDeg * DEG;
    this.data.ctrl[this.ids.kneeAct] = kneeDeg * DEG;
  }

  getTargets() {
    return {
      hipDeg: this.data.ctrl[this.ids.hipAct] / DEG,
      kneeDeg: this.data.ctrl[this.ids.kneeAct] / DEG,
    };
  }

  stand() {
    this.pushTime = null;
    const p = standPose(this.robot);
    this.setTargets(p.hipDeg, p.kneeDeg);
  }

  /** Hard torque limit for BOTH motors, in N·m. */
  setTorqueLimit(nm) {
    this.torqueLimit = nm;
    const fr = this.model.actuator_forcerange; // 2 numbers per actuator: [min, max]
    for (const a of [this.ids.hipAct, this.ids.kneeAct]) {
      fr[2 * a] = -nm;
      fr[2 * a + 1] = nm;
    }
  }

  setBodyMass(kg) {
    this.model.body_mass[this.ids.body] = kg;
  }

  setFootFriction(mu) {
    this.model.geom_friction[3 * this.ids.footGeom] = mu; // [slide, spin, roll]
  }

  startPushStep() {
    this.pushTime = 0;
    this.slipDistance = 0;
  }

  cancelPush() {
    this.pushTime = null;
  }

  // ---- Time stepping ----------------------------------------------------

  /** Advance the physics by `seconds` (in many tiny steps). */
  advance(seconds) {
    const dt = this.model.opt.timestep;
    const n = Math.round(seconds / dt);
    for (let i = 0; i < n; i++) {
      if (this.pushTime !== null) {
        const t = pushStepTargets(this.pushTime, this.robot);
        this.setTargets(t.hipDeg, t.kneeDeg);
      }
      this.mj.mj_step(this.model, this.data);
      if (this.pushTime !== null) this.trackPush(dt);
    }
  }

  /** Move the push clock on, and add up how far the foot slides. */
  trackPush(dt) {
    this.pushTime += dt;
    // Ignore the settling time before the push, so runs compare fairly.
    if (this.pushTime > PUSH.waitBefore) {
      const foot = this.footState();
      if (foot.touching) this.slipDistance += foot.speed * dt;
    }
    if (pushStepTargets(this.pushTime, this.robot).done) this.pushTime = null;
  }

  // ---- Readouts ----------------------------------------------------------

  footState() {
    // Order matches <sensor> in buildModel.js: force, velocity (3), spin (3).
    const [force, vx, vy, , spinX, spinY] = this.data.sensordata;
    // WHY include spin: the foot is a ball, so it can ROLL. A rolling ball's centre
    // moves but the point touching the floor doesn't. Only that point tells us
    // about slipping: velocity at the bottom = centre velocity + spin × radius.
    const r = this.robot.foot.radius;
    const speed = Math.hypot(vx - spinY * r, vy + spinX * r);
    const touching = force > TOUCH_THRESHOLD;
    return { touching, slipping: touching && speed > SLIP_THRESHOLD, speed, force };
  }

  readState() {
    const q = this.data.qpos; // [slide_x, slide_z, hip, knee]
    const targets = this.getTargets();
    const joint = (targetDeg, angle, actuator) => {
      const torque = this.data.actuator_force[actuator];
      // 0.999: allow for tiny rounding differences when comparing decimals
      const atLimit = Math.abs(torque) >= 0.999 * this.torqueLimit;
      return { targetDeg, actualDeg: angle / DEG, torque, atLimit };
    };
    return {
      bodyX: q[0],
      bodyDrop: -q[1], // how far the body has sunk from its start height (m)
      hip: joint(targets.hipDeg, q[2], this.ids.hipAct),
      knee: joint(targets.kneeDeg, q[3], this.ids.kneeAct),
      torqueLimit: this.torqueLimit,
      foot: this.footState(),
      slipDistance: this.slipDistance,
      pushing: this.pushTime !== null,
      time: this.data.time,
    };
  }
}
