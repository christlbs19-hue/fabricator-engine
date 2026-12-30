// senses.js — what the sensors on a machine feel, worked out from the simulated world.
//
// The names and units are those that the circuit parts expect (see circuit/modules.js):
//   distance { metres } or { metres: null }     balance { accel: [x, y, z] g, gyro: [x, y, z] °/s }
//   angle { angle } °    line { dark, lost } 0 … 1; lost: no floor in sight    touch { pressed }    force { newton }    knob { turn } %

import { partOf } from '../library/catalogue.js';
import { spotOf, wayOf } from '../library/place.js';
import { cross, dot, sub, unit } from '../model/vec.js';
import { darkAt } from './line.js';
import { Rays } from './rays.js';

const DEG = 180 / Math.PI;
const SMOOTH = 0.005; // s: a balance sensor has such a filter inside, against shaking
const EVERY = { distance: 0.02, balance: 0, angle: 0.004, line: 0.004, touch: 0.002, force: 0.01, knob: 0.004 }; // s
const FLAT_LOOK = 0.35; // sound that hits a surface flatter than this never comes back

export class Senses {
  constructor(sim) {
    this.sim = sim;
    this.rays = new Rays(sim);
    this.lines = (sim.settings.things ?? []).filter((t) => t.kind === 'line');
    this.list = sim.assembled.pieces.flatMap((piece) => {
      const sensor = piece.half === 'still' && sensorOf(piece.card);
      if (!sensor) return [];
      const body = sim.bodies.get(piece);
      const { centre } = sim.built.mass.get(piece);
      const { place, card } = piece;
      return [{
        id: piece.part.id, type: sensor.type, card, sensor, piece, body, next: 0, felt: null,
        // As the body sees them: at the start it isn't turned
        at: sensor.at && sub(spotOf(place, sensor.at), centre).map((v) => v / 1000),
        dir: sensor.dir && unit(wayOf(place, sensor.dir)), axes: [place.x, place.y, place.z],
      }];
    });
    for (const s of this.list) this.prepare(s);
    this.step(0);
  }

  prepare(s) {
    if (s.type === 'distance') {
      const lean = ((s.sensor.cone / 2) * Math.PI) / 180;
      const [a, b] = around(s.dir);
      s.ways = [s.dir, ...[[lean, 8], [lean / 2, 4]].flatMap(([far, count]) => Array.from({ length: count }, (_, i) => {
        const turn = ((i + 0.5) * 2 * Math.PI) / count;
        return unit(s.dir.map((v, k) => v + Math.tan(far) * (a[k] * Math.cos(turn) + b[k] * Math.sin(turn))));
      }))];
    }
    if (s.type === 'angle') {
      // The magnet sits on whatever is in front of the sensor at the start
      const seen = this.rays.look(this.sim.pointOf(s.body, s.at), s.dir, { most: 0.02, skip: s.piece });
      s.magnet = seen && this.sim.bodies.get(seen.what);
      [s.side, s.other] = around(s.dir);
    }
    if (s.type === 'knob') s.joint = this.sim.joints.find((j) => j.joint.b.part === s.piece.part);
  }

  /** Call after every physics step. */
  step(dt) {
    const { time } = this.sim;
    if (time < this.last) for (const s of this.list) Object.assign(s, { next: 0, before: null, push: null }); // it was reset
    this.last = time;
    for (const s of this.list) {
      if (time < s.next - 1e-9 && s.felt) continue;
      s.next = time + EVERY[s.type];
      s.felt = this[s.type](s, dt) ?? s.felt;
    }
  }

  way(body, v) {
    const { xmat } = this.sim.data;
    return [0, 1, 2].map((i) => xmat[9 * body + 3 * i] * v[0] + xmat[9 * body + 3 * i + 1] * v[1] + xmat[9 * body + 3 * i + 2] * v[2]);
  }

  /**
   * Sound: the first echo counts. Light: what sends the most light back counts, so a wall ahead and
   * not the bit of floor that is also in view.
   */
  distance({ body, at, ways, sensor, piece, card }) {
    const from = this.sim.pointOf(body, at);
    const sound = card.circuit === 'distanceSound';
    let near = null;
    const bright = new Map(); // what → { light, metres }
    for (const way of ways) {
      const w = this.way(body, way);
      const hit = this.rays.look(from, w, { most: sensor.most, skip: piece });
      if (!hit) continue;
      const facing = Math.abs(dot(hit.normal, w));
      if (sound) { if (facing > FLAT_LOOK) near = Math.min(near ?? Infinity, hit.metres); continue; }
      const seen = bright.get(hit.what) ?? { light: 0, metres: Infinity };
      bright.set(hit.what, { light: seen.light + facing / Math.max(hit.metres, 0.005) ** 2, metres: Math.min(seen.metres, hit.metres) });
    }
    if (bright.size) near = [...bright.values()].reduce((a, b) => (b.light > a.light ? b : a)).metres;
    return { metres: near === null ? null : Math.max(sensor.least, near) };
  }

  balance(s, dt) {
    const { model } = this.sim;
    const { speed, turning } = this.sim.motionOf(s.body, this.sim.pointOf(s.body, s.at));
    const { gravity } = model.opt;
    // It feels what holds it up: lying still, that is 1 g upward
    const push = [0, 1, 2].map((i) => (s.before && dt ? (speed[i] - s.before[i]) / dt : 0) - gravity[i]);
    s.before = speed;
    const share = s.push ? Math.min(1, dt / SMOOTH) : 1;
    s.push = push.map((v, i) => (s.push?.[i] ?? 0) + share * (v - (s.push?.[i] ?? 0)));
    const axes = s.axes.map((a) => this.way(s.body, a));
    return { accel: axes.map((a) => dot(a, s.push) / 9.81), gyro: axes.map((a) => dot(a, turning) * DEG) };
  }

  angle({ body, magnet, side, other }) {
    if (!magnet) return { angle: 0 };
    const seen = this.way(magnet, side);
    return { angle: (Math.atan2(dot(seen, this.way(body, other)), dot(seen, this.way(body, side))) * DEG + 360) % 360 };
  }

  line({ body, at, dir, sensor, piece }) {
    const [from, way] = [this.sim.pointOf(body, at), this.way(body, dir)];
    const hit = this.rays.look(from, way, { most: sensor.most, skip: piece });
    if (!hit) return { dark: 1, lost: true }; // nothing sends its light back
    const [x, y] = from.map((v, i) => (v + way[i] * hit.metres) * 1000);
    if (hit.what !== 'floor') return { dark: 0.3 };
    // It doesn't see a point but a spot
    const spots = [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]];
    return { dark: spots.reduce((sum, [a, b]) => sum + darkAt(this.lines, x + a, y + b), 0) / spots.length };
  }

  touch({ body, at, dir, sensor, piece }) {
    const [a] = around(dir);
    const reach = sensor.size[0] / 2000;
    const back = 0.002;
    return { pressed: [-0.8, 0, 0.8].some((k) => {
      const from = this.sim.pointOf(body, at.map((v, i) => v - dir[i] * back + a[i] * k * reach));
      const hit = this.rays.look(from, this.way(body, dir), { most: back + 0.0006, skip: piece });
      return Boolean(hit);
    }) };
  }

  force({ body }) { return { newton: this.sim.pressOn(body) }; }

  knob({ joint, sensor }) {
    const angle = joint ? this.sim.data.qpos[joint.at] * DEG : 0;
    return { turn: Math.min(100, Math.max(0, 50 + (100 * angle) / sensor.range)) };
  }
}

const sensorOf = (card) => card?.sensor;

/** Two directions across this one, the first as level as possible. */
export function around(dir) {
  const a = unit(cross(Math.abs(dir[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], dir));
  return [a, cross(dir, a)];
}

/** Does a card of the library have a sensor that a circuit can use? */
export const canFeel = (id) => Boolean(partOf(id).sensor);
