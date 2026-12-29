// legStress.js — the stress in the robot's twelve leg tubes, from the real walking forces.
//
// MuJoCo tells us which force and moment (turning force) each joint passes on. From there
// a tube is simple enough for textbook formulas ("beam theory"), so no big calculation is
// needed and it can run after every physics step:
//
//   along the tube:  force ÷ area  +  bending moment × distance from the middle ÷ I
//   around the tube: twist and shear
//
// Directions inside a tube: z points back to the joint, x and y across.

const AROUND = 16;  // spots around the tube
const SECTIONS = 9; // cuts along the tube

export const LEG_MAP = { around: AROUND, sections: SECTIONS };

export class LegStress {
  constructor(sim) {
    this.sim = sim;
    const { robot, ids } = sim;
    const { motorBody, foot } = robot;
    // The motor grips the tube at its top end, so the free part starts at the motor's edge.
    this.links = [['thigh', ids.thighs, motorBody.radius], ['shin', ids.shins, foot.radius]].flatMap(
      ([part, bodies, coveredEnd]) => bodies.map((body, leg) => ({
        name: `${robot.legs[leg].name} ${part}`,
        body,
        from: motorBody.radius,
        to: robot[part].length - coveredEnd,
        length: robot[part].length,
        load: new Float64Array(9), // force (3), moment (3), acceleration (3), at the joint
        stress: new Float32Array(SECTIONS * AROUND), // Pa, for the picture
      })));
    this.angles = Array.from({ length: AROUND }, (_, k) => {
      const a = (2 * Math.PI * k) / AROUND;
      return [Math.cos(a), Math.sin(a)];
    });
    this.forgetWorst();
    sim.afterStep = () => this.measure();
  }

  /** outer and wall in metres. Returns the weight per metre, in kg. */
  setTube({ outer, wall, density }) {
    const inner = Math.max(0, outer - wall);
    this.outer = outer;
    this.area = Math.PI * (outer ** 2 - inner ** 2);
    this.I = (Math.PI / 4) * (outer ** 4 - inner ** 4); // how well the shape resists bending
    this.massPerMetre = this.area * density;
    this.forgetWorst();
    return this.massPerMetre;
  }

  forgetWorst() {
    this.worst = { stress: 0, name: '–' };
    this.recent = { stress: 0, name: '–' };
  }

  /** After every physics step. The load is highest at one of a tube's two ends. */
  measure() {
    if (!this.area) return;
    this.readLoads();
    for (const link of this.links) {
      const stress = Math.max(this.sectionPeak(link, link.from), this.sectionPeak(link, link.to));
      if (stress > this.recent.stress) this.recent = { stress, name: link.name };
      if (stress > this.worst.stress) this.worst = { stress, name: link.name };
    }
  }

  /** The highest stress since the last time someone asked, so short hits aren't missed. */
  takeRecent() {
    const { recent } = this;
    if (recent.stress > 0) this.recent = { stress: 0, name: recent.name };
    return recent;
  }

  /** Fills every link's stress map. Once per picture is enough. */
  fillMap() {
    this.readLoads();
    for (const link of this.links) {
      for (let s = 0; s < SECTIONS; s++) {
        const at = link.from + ((link.to - link.from) * s) / (SECTIONS - 1);
        this.section(link, at, (k, stress) => { link.stress[s * AROUND + k] = stress; });
      }
    }
  }

  // ---- From MuJoCo to one load per tube ------------------------------------

  readLoads() {
    const { mj, model, data, ids } = this.sim;
    mj.mj_rnePostConstraint(model, data); // works out the forces between the parts
    const { cfrc_int: wrench, cacc, cvel, xpos, xmat, subtree_com: com } = data;
    const c = 3 * ids.body; // MuJoCo gives all of these at the robot's centre of mass
    for (const { body: b, load } of this.links) {
      const w = 6 * b;
      const r = [0, 1, 2].map((i) => xpos[3 * b + i] - com[c + i]); // centre → joint
      const force = [wrench[w + 3], wrench[w + 4], wrench[w + 5]];
      const lever = cross(force, r); // = -r × force
      const moment = [0, 1, 2].map((i) => wrench[w + i] + lever[i]);

      const spin = [cvel[w], cvel[w + 1], cvel[w + 2]];
      const swing = cross([cacc[w], cacc[w + 1], cacc[w + 2]], r);
      const turned = cross(spin, r);
      const curve = cross(spin, [0, 1, 2].map((i) => cvel[w + 3 + i] + turned[i]));
      const acceleration = [0, 1, 2].map((i) => cacc[w + 3 + i] + swing[i] + curve[i]); // gravity included

      // Turn everything into the tube's own directions.
      [force, moment, acceleration].forEach((v, n) => {
        for (let i = 0; i < 3; i++) {
          load[3 * n + i] = xmat[9 * b + i] * v[0] + xmat[9 * b + 3 + i] * v[1] + xmat[9 * b + 6 + i] * v[2];
        }
      });
    }
  }

  // ---- From a load to stress -------------------------------------------------

  /** Force (3) and moment (3) passing through a cut, "at" metres from the joint. */
  loadAt({ load }, at) {
    const motor = this.sim.robot.motorBody.mass;
    // The motor and the piece of tube before the cut carry themselves: take them off.
    const mass = motor + this.massPerMetre * at;
    const lever = motor * at + (this.massPerMetre * at * at) / 2;
    const [fx, fy, fz, mx, my, mz, ax, ay, az] = load;
    return [
      fx - mass * ax, fy - mass * ay, fz - mass * az,
      mx - at * fy + lever * ay, my + at * fx - lever * ax, mz,
    ];
  }

  /** Calls use(k, stress in Pa) for each spot around the cut. */
  section(link, at, use) {
    const [Fx, Fy, Fz, Mx, My, Mz] = this.loadAt(link, at);
    const { area, I, outer } = this;
    for (let k = 0; k < AROUND; k++) {
      const [cos, sin] = this.angles[k];
      const along = Fz / area + ((Mx * sin - My * cos) * outer) / I;
      const around = (Mz * outer) / (2 * I) + (2 * (Fy * cos - Fx * sin)) / area;
      use(k, Math.sqrt(along * along + 3 * around * around)); // von Mises: all in one number
    }
  }

  sectionPeak(link, at) {
    let peak = 0;
    this.section(link, at, (k, stress) => { if (stress > peak) peak = stress; });
    return peak;
  }
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
