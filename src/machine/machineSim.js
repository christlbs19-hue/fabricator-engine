// machineSim.js — lets a machine run, with real physics and no graphics.
//
// The rule is that of the walking robot: we only set voltages and targets. If something moves is
// decided by torque, weight, friction and what is in the way. Only reset() sets positions.

import { assemble } from './assemble.js';
import { Bounces } from './contacts.js';
import { buildMachine, coversXML } from './machineModel.js';
import { hasMagnets, MachineMagnets } from './machineMagnets.js';
import { findSteel } from './magneticParts.js';
import { currentOf, servoVolts, stepperTorque } from './motors.js';

const RPM = (2 * Math.PI) / 60;
const DEEP = -1e-4;       // m: pieces that start further inside each other than this never bump
const FINGER = 7;         // how fast the thing follows your finger, 1/s … squared it is the spring
const STRONGEST = 4;      // your finger pulls with at most this many times the weight of the machine
const REACH = 0.06;       // m: a finger that was set to 20 N pulls with 20 N this far away

export class MachineSim {
  /** settings: joins, stand, materials, things (see assemble.js and machineModel.js). */
  constructor(mujoco, record, settings = {}) {
    this.mj = mujoco;
    this.record = record;
    this.settings = settings;
    this.assembled = assemble(record, settings);
    this.assembled.hints = [...(this.assembled.hints ?? []), ...findSteel(this.assembled.pieces, settings.materials)];
    const own = record.parts.filter((p) => !p.real);
    this.covers = new Map(own.length ? this.coversOf(own) : []);
    this.slope = 0;
    this.grip = 1;
    this.after = null; // called after every step: for measuring loads
    this.fingerForce = settings.finger || null; // N, or null: gentle, it fits the weight of the machine
    this.build();
  }

  coversOf(own) {
    const model = this.mj.MjModel.from_xml_string(coversXML(own));
    const mass = Array.from(model.body_mass);
    model.delete();
    return own.map((p, i) => [p.id, mass[i + 1]]);
  }

  /** Make the physics model anew: after a change of joints, materials or things around. */
  build() {
    const { mj, assembled, settings } = this;
    const steppers = assembled.joints.some((j) => j.own?.motor?.type === 'stepper');
    const small = hasMagnets(assembled.pieces); // magnetic, and light
    const knocks = small && assembled.joints.some((j) => j.glides || j.kind === 'slides');
    const options = { ...settings, covers: this.covers, step: knocks ? 0.0001 : small ? 0.0002 : steppers ? 0.0005 : 0.001, small };
    let built = buildMachine(assembled, options);
    let model = mj.MjModel.from_xml_string(built.xml);
    let data = new mj.MjData(model);
    mj.mj_forward(model, data);
    const apart = this.insideEachOther(model, data, small ? DEEP / 50 : DEEP);
    if (apart.length) {
      model.delete(); data.delete();
      built = buildMachine(assembled, { ...options, apart });
      model = mj.MjModel.from_xml_string(built.xml);
      data = new mj.MjData(model);
    }
    this.delete();
    Object.assign(this, { built, model, data, time: 0 });
    const id = (type, name) => mj.mj_name2id(model, type.value, name);
    const T = mj.mjtObj;
    this.bodies = new Map([...built.names].map(([piece, name]) => [piece, id(T.mjOBJ_BODY, name)]));
    this.things = new Map((settings.things ?? []).filter((t) => t.kind !== 'line').map((t) => [t.id, id(T.mjOBJ_BODY, `t${t.id}`)]));
    this.joints = built.joints.map((j) => { const k = id(T.mjOBJ_JOINT, j.name); return { ...j, number: k, at: model.jnt_qposadr[k], dof: model.jnt_dofadr[k] }; });
    this.drives = this.joints.filter((j) => j.motor).map((j) => drive(j));
    // Teeth and threads rub as hard as they press on each other
    const row = built.xml.match(/<(connect|weld|joint) name="(loop|twin)/g)?.reduce((sum, t) => sum + (t.startsWith('<connect') ? 3 : t.startsWith('<weld') ? 6 : 1), 0) ?? 0;
    this.rubbing = built.couplings.map((c, i) => c.rubs && { tendon: id(T.mjOBJ_TENDON, `rub${i}`), row: row + i, by: c.rubs.by, force: 0, coupling: c }).filter(Boolean);
    this.oneways = this.joints.filter((j) => j.joint.oneway).map((j) => ({ ...j, ...j.joint.oneway }));
    this.springs = assembled.springs.map((joint, i) => ({ joint, tendon: id(T.mjOBJ_TENDON, `spring${i}`) }));
    this.bounces = new Bounces(built.touching, model, (kind, name) => id(kind === 'geom' ? T.mjOBJ_GEOM : T.mjOBJ_PAIR, name));
    mj.mj_forward(model, data); // the magnets want to know where they are
    this.magnets = small ? new MachineMagnets(this) : null;
    this.weight = Array.from(this.bodies.values(), (b) => model.body_mass[b]).reduce((a, b) => a + b, 0) * 9.81;
    this.baseGrip = Array.from(model.geom_friction);
    this.setSlope(this.slope);
    this.setGrip(this.grip);
    this.reset();
  }

  insideEachOther(model, data, deep) {
    const names = [...buildNames(this.assembled)];
    const found = new Map();
    const { contact } = data;
    for (let i = 0; i < data.ncon; i++) {
      const c = contact.get(i);
      const [a, b] = [c.geom1, c.geom2].map((g) => model.geom_bodyid[g] - 1);
      if (c.dist < deep && a >= 0 && b >= 0) {
        const pair = [a, b].map((k) => names[this.mjOrder(model, k + 1)]);
        if (pair[0] && pair[1]) found.set(pair.join(), pair);
      }
      c.delete?.();
    }
    return [...found.values()];
  }

  /** The number in the name of a body: "p12" → 12. */
  mjOrder(model, body) { const name = this.mj.mj_id2name(model, this.mj.mjtObj.mjOBJ_BODY.value, body); return name?.[0] === 'p' ? Number(name.slice(1)) : -1; }

  delete() { this.model?.delete(); this.data?.delete(); this.model = this.data = null; }

  reset() {
    this.mj.mj_resetData(this.model, this.data);
    this.mj.mj_forward(this.model, this.data);
    this.time = 0;
    this.pull = null;
    this.bounces?.reset();
    for (const o of this.oneways) { o.far = 0; this.holdBack(o); }
    for (const d of this.drives) d.reset();
    if (this.magnets) { this.data.xfrc_applied.fill(0); this.magnets.reset(); }
    for (const r of this.rubbing) { r.force = 0; this.model.tendon_frictionloss[r.tendon] = 1e-9; }
  }

  // ---- What you can set ---------------------------------------------------------------------

  /** The ground leans over, in degrees. WHY turning gravity instead: the floor can stay as it is. */
  setSlope(degrees) {
    this.slope = degrees;
    const a = (degrees * Math.PI) / 180;
    const { gravity } = this.model.opt;
    [gravity[0], gravity[1], gravity[2]] = [9.81 * Math.sin(a), 0, -9.81 * Math.cos(a)];
  }

  /** 1 is a normal floor, 0.1 is ice. */
  setGrip(share) {
    this.grip = share;
    const { geom_friction } = this.model;
    for (let g = 0; g < this.model.ngeom; g++) geom_friction[3 * g] = this.baseGrip[3 * g] * share;
  }

  /** Your finger holds a body at a point (in its own directions, m) and pulls it to a place. */
  grab(body, point) { this.pull = { body, point, goal: null }; }
  moveFinger(goal) { if (this.pull) this.pull.goal = goal; }
  letGo() {
    if (this.pull) this.data.xfrc_applied.fill(0);
    this.pull = null;
  }

  // ---- Time -----------------------------------------------------------------------------------

  /** each: called after every step, for circuits and measuring. */
  advance(seconds, each) {
    const { model, data, mj, drives } = this;
    const dt = model.opt.timestep;
    const steps = Math.max(1, Math.round(seconds / dt));
    for (let i = 0; i < steps; i++) {
      const { qpos, qvel, qfrc_applied: force } = data;
      for (const d of drives) force[d.dof] = d.force(qpos[d.at], qvel[d.dof], dt);
      if (this.magnets) data.xfrc_applied.fill(0);
      if (this.pull?.goal) this.drag();
      this.magnets?.step(dt);
      this.bounces.step(data, dt);
      mj.mj_step(model, data);
      if (this.rubbing.length) this.rub();
      for (const o of this.oneways) this.follow(o);
      this.time += dt;
      each?.(dt);
      this.after?.(dt);
    }
  }

  /** A one-way bearing: how far it has come is as far back as it can go. With teeth it falls back to the last one. */
  follow(o) {
    const turned = o.way * this.data.qpos[o.at];
    const far = o.step ? Math.floor(turned / o.step + 1e-6) * o.step : turned;
    if (far <= o.far) return;
    o.far = far;
    this.holdBack(o);
  }

  holdBack({ way, number, far }) { this.model.jnt_range.set(way > 0 ? [far, far + 1e7] : [-far - 1e7, -far], 2 * number); }

  /** How hard teeth and threads rub in the next step, from how hard they press now. */
  rub() {
    const { data: { efc_force: forces }, model: { tendon_frictionloss: loss } } = this;
    for (const r of this.rubbing) {
      r.force += 0.5 * (Math.abs(forces[r.row]) - r.force); // the middle of a few steps, or it could rattle
      loss[r.tendon] = r.by * r.force + 1e-9;
    }
  }

  drag() {
    const { data, pull: { body, point, goal } } = this;
    const p = this.pointOf(body, point);
    const { speed } = this.motionOf(body, p);
    const mass = this.weight / 9.81;
    const most = this.fingerForce ?? STRONGEST * this.weight;
    let [spring, brake] = [mass * FINGER ** 2 * 4, mass * 4 * FINGER];
    if (this.fingerForce) {
      spring = most / REACH;
      // More than this and a light part would shake: the brake acts one step too late
      brake = Math.min(2 * Math.sqrt(spring * mass), (0.2 * this.model.body_subtreemass[body]) / this.model.opt.timestep);
    }
    let f = p.map((x, i) => spring * (goal[i] - x) - brake * speed[i]);
    const size = Math.hypot(...f);
    if (size > most) f = f.map((x) => (x * most) / size);
    const centre = data.xipos.subarray(3 * body, 3 * body + 3);
    const arm = p.map((x, i) => x - centre[i]);
    data.xfrc_applied.set([...f, arm[1] * f[2] - arm[2] * f[1], arm[2] * f[0] - arm[0] * f[2], arm[0] * f[1] - arm[1] * f[0]], 6 * body);
    Object.assign(this.pull, { force: Math.min(size, most), pulls: f });
  }

  /** Where a point of a body is now. */
  pointOf(body, [x, y, z]) {
    const { xpos, xmat } = this.data;
    return [0, 1, 2].map((i) => xpos[3 * body + i] + xmat[9 * body + 3 * i] * x + xmat[9 * body + 3 * i + 1] * y + xmat[9 * body + 3 * i + 2] * z);
  }

  /** The other way round: where a point of the room is in a body. */
  spotIn(body, p) {
    const { xpos, xmat } = this.data;
    const d = p.map((v, i) => v - xpos[3 * body + i]);
    return [0, 1, 2].map((k) => xmat[9 * body + k] * d[0] + xmat[9 * body + 3 + k] * d[1] + xmat[9 * body + 6 + k] * d[2]);
  }

  /** How a body moves at a point of the room: { speed (m/s), turning (rad/s) }. */
  motionOf(body, p) {
    const { data, model } = this;
    const v = data.cvel.subarray(6 * body, 6 * body + 6); // turning, then moving at the centre of its tree
    const root = data.subtree_com.subarray(3 * model.body_rootid[body], 3 * model.body_rootid[body] + 3);
    const r = p.map((x, i) => x - root[i]);
    return { turning: [v[0], v[1], v[2]], speed: [v[3] + v[1] * r[2] - v[2] * r[1], v[4] + v[2] * r[0] - v[0] * r[2], v[5] + v[0] * r[1] - v[1] * r[0]] };
  }

  /** How hard other things press on a body now, in N. Parts that are fixed to it don't count. */
  pressOn(body) {
    const { data, model, mj } = this;
    const { contact } = data;
    let sum = 0;
    for (let i = 0; i < data.ncon; i++) {
      const c = contact.get(i);
      if (model.geom_bodyid[c.geom1] === body || model.geom_bodyid[c.geom2] === body) {
        this.force ??= new mj.DoubleBuffer(6);
        mj.mj_contactForce(model, data, i, this.force);
        sum += Math.abs(this.force.GetView()[0]);
      }
      c.delete?.();
    }
    return sum;
  }

  /** Parts of the machine that push against each other, though nothing joins them: [{ a, b, force (N) }]. */
  bumps() {
    const { data, model, mj } = this;
    const pieces = new Map([...this.bodies].map(([piece, body]) => [body, piece]));
    const found = new Map();
    for (let i = 0; i < data.ncon; i++) {
      const c = data.contact.get(i);
      const [a, b] = [c.geom1, c.geom2].map((g) => pieces.get(model.geom_bodyid[g]));
      c.delete?.();
      if (!a || !b) continue; // the floor, or a thing in the room
      this.force ??= new mj.DoubleBuffer(6);
      mj.mj_contactForce(model, data, i, this.force);
      const key = [a, b].map((p) => `${p.part.id} ${p.half}`).sort().join();
      if (!found.has(key)) found.set(key, { a, b, force: 0 });
      found.get(key).force += Math.abs(this.force.GetView()[0]);
    }
    return [...found.values()];
  }

  /** Something went wrong in the sums: much too fast, or not a number. */
  get lost() {
    const { qvel } = this.data;
    for (let i = 0; i < qvel.length; i++) if (!(Math.abs(qvel[i]) < 1e5)) return true;
    return false;
  }
}

const buildNames = (assembled) => assembled.pieces.map((_, i) => `p${i}`);

/**
 * What makes a motor push. command: what the person asks for with a slider. A circuit takes over by
 * setting "wired" (see machineCircuit.js), with what its wires really give:
 *   dc, round: { amps }   servo: { volts }, and "command" and "on" come from its pulses
 *   stepper: { turned, share } of its field and current   solenoid: { share } of its current
 */
function drive(info) {
  const { motor, constants } = info;
  const kind = motor.type === 'servo' && motor.round ? 'round' : motor.type;
  const d = {
    ...info, kind, id: info.joint.b.part.id, name: info.joint.b.name,
    command: 0,     // dc, round: −1 … 1. servo: where to go, rad (gripper: m). stepper: rad/s. solenoid: 0 or 1
    volts: motor.volts, // of its supply
    amps: 0, torque: 0, speed: 0, angle: 0, on: true, wired: null,
    uses: 0,        // A from its supply. A servo changes the voltage for its motor, so this isn't amps
    reset() { Object.assign(d, { command: kind === 'servo' ? d.rest : 0, amps: 0, uses: 0, torque: 0, field: 0, pace: 0, on: true }); },
    force(angle, speed, dt) {
      d.angle = angle; d.speed = speed;
      const { wired } = d;
      if (kind === 'stepper') {
        if (wired) d.field = wired.turned;
        else {
          // By hand it gets faster bit by bit, as the driver of a real one does: jump to full speed and it skips steps
          const most = 1.2 * d.fastest * dt;
          d.pace += Math.max(-most, Math.min(most, d.command - d.pace));
          d.field += d.pace * dt;
        }
        const share = wired ? wired.share : Number(d.on);
        d.amps = d.uses = share * motor.amps;
        return d.torque = share ? stepperTorque(motor, d.field - angle, speed, share) : 0;
      }
      if (kind === 'solenoid') {
        const share = wired ? wired.share : d.command;
        d.amps = d.uses = share * (motor.volts / motor.ohms);
        return d.torque = -motor.force * share * share; // twice the current: four times the pull
      }
      if (wired?.amps !== undefined) d.amps = d.uses = wired.amps;
      else if (!d.on) d.amps = d.uses = 0;
      else {
        const volts = wired?.volts ?? d.volts;
        const inside = kind === 'servo' ? servoVolts(constants, d.command - angle, speed, volts, motor.linear) : d.command * volts;
        d.amps = inside || kind === 'servo' ? currentOf(constants, inside, speed) : 0;
        if (motor.mostAmps) d.amps = Math.max(-motor.mostAmps, Math.min(motor.mostAmps, d.amps));
        if (kind === 'servo' && !inside && Math.abs(d.amps) < 1e-6) d.amps = 0;
        // Its electronics turn supply voltage into motor voltage, and the power stays the same.
        d.uses = Math.max(0, (inside * d.amps) / volts);
      }
      return d.torque = constants.pull * d.amps;
    },
  };
  d.rest = 0;
  d.field = 0; // of a stepper: where it points, rad
  d.pace = 0;  // and how fast it turns
  d.fastest = kind === 'stepper' ? (motor.most ?? (1000 * 200) / motor.steps) * RPM : null;
  return d;
}
