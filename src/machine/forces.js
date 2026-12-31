// forces.js — which force goes through every place where two pieces of a machine touch.
//
// MuJoCo moves the machine as stiff pieces and tells, for each one, the force that the piece it
// hangs on gives it. Three things are missing there, and are worked out here:
//   1. If a piece is held in several places (a plate on two feet), the engine uses only one of
//      them. Here all of them share the load, as if each contact were a thin layer of rubber:
//      large contacts take more, and nothing is counted twice.
//   2. A shaft in two bearings is one joint for the engine. Here each bearing gets its part.
//   3. For the engine, gears are only a sum ("this one turns twice as fast"). Here their teeth push.
//
// Forces in N, turning forces in N·mm, places in mm. Wrenches (see wrench.js) are seen from the
// piece: as if it had never moved from its first place.

import { cross, dot, sub, unit } from '../model/vec.js';
import { HERE } from '../library/place.js';
import { touching } from './touch.js';
import { addTo, inverse, multiply, THIN, wrenchAt, zero } from '../model/wrench.js';

const SCREWS_COUNT = 0.001; // plates that touch pass on the force; screws only when there is nothing else
const PRESSURE = Math.tan((20 * Math.PI) / 180); // teeth also push each other apart

/** Points on the wall of a hole, for contacts with a bit of space where nothing really "touches". */
function ringPoints({ at, axis, d, length: long }) {
  const u = unit(cross(axis, Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const v = cross(axis, u);
  const [turns, rows] = [16, Math.max(2, Math.ceil(long / 1.5))];
  const points = [];
  for (let i = 0; i < turns; i++) for (let j = 0; j < rows; j++) {
    const a = (2 * Math.PI * i) / turns;
    const along = ((j + 0.5) / rows - 0.5) * long;
    points.push(at.map((x, k) => x + axis[k] * along + (d / 2) * (u[k] * Math.cos(a) + v[k] * Math.sin(a))));
  }
  return { points, areas: points.map(() => (Math.PI * d * long) / points.length) };
}

/** Where two pieces touch, as a layer: { points, areas, at, area, spread } (spread: its 3 × 3 table against turning). */
function layerOf({ points = [], areas = [], pin, at, own }) {
  let layer = { points, areas };
  if (pin && points.length < 12) layer = ringPoints(pin);
  else if (own) layer = ringPoints(ownPin(own));
  else if (!points.length) layer = ringPoints({ at, axis: [0, 0, 1], d: 4, length: 1 }); // a rail, for example
  const area = Math.max(0.2, layer.areas.reduce((a, b) => a + b, 0));
  const middle = layer.points.length ? [0, 1, 2].map((i) => layer.points.reduce((s, p, k) => s + p[i] * layer.areas[k], 0) / area) : at;
  const spread = new Float64Array(9);
  layer.points.forEach((p, k) => {
    const r = sub(p, middle);
    const [square, a] = [dot(r, r), layer.areas[k]];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) spread[3 * i + j] += a * ((i === j ? square : 0) - r[i] * r[j]);
  });
  for (let i = 0; i < 3; i++) spread[4 * i] += area * THIN ** 2;
  return { ...layer, at: middle, area, spread };
}

/** The joint inside a real part, as if its shaft ran in a hole there: roughly right is enough to share a load. */
function ownPin({ b, at, axis }) {
  const size = b.box.max.map((v, i) => v - b.box.min[i]);
  const middle = b.box.max.map((v, i) => (v + b.box.min[i]) / 2);
  return { at: b.card?.bearing ? middle : at, axis, d: Math.max(1, Math.min(...size)), length: Math.max(1, dot(size, axis.map(Math.abs))) };
}

/** 6 × 6 stiffness of a layer around the zero point: how it answers to moving and turning. */
function stiffnessOf({ at, area, spread }, times) {
  // Turning around the zero point moves the middle of the layer by turn × at
  const S = new Float64Array(36);
  const [x, y, z] = at;
  const X = [[0, z, -y], [-z, 0, x], [y, -x, 0]]; // turn × at, as a table
  for (let i = 0; i < 3; i++) {
    S[7 * i] += area;
    for (let j = 0; j < 3; j++) {
      S[6 * i + 3 + j] += area * X[i][j];
      S[6 * (3 + j) + i] += area * X[i][j];
      let sum = spread[3 * i + j];
      for (let k = 0; k < 3; k++) sum += area * X[k][i] * X[k][j];
      S[6 * (3 + i) + 3 + j] += sum;
    }
  }
  return S.map((v) => v * times);
}

export class Forces {
  /** After sim.build() was called again, make a new one. */
  constructor(sim) {
    this.sim = sim;
    const { assembled } = sim;
    this.groups = assembled.groups.map((pieces) => ({ pieces, links: [] }));
    this.groupOf = new Map(this.groups.flatMap((g) => g.pieces.map((p) => [p, g])));
    this.load = new Map(assembled.pieces.map((p) => [p, zero()])); // everything on a piece except what holds it
    /** Every place that passes on a force: { kind, a, b, at, points, areas, onA, onB, contact?, joint? }. b is null for the table. */
    this.links = [];
    this.fixedLinks();
    this.jointLinks();
    this.toothLinks();
    for (const g of this.groups) this.prepare(g);
    this.spots = new Map(); // piece → [{ at, f }]: where things outside press on it
    this.wide = new Set(assembled.pieces.filter((p) => p.mesh));
  }

  addLink(link) { const l = { ...link, onA: zero(), onB: zero() }; this.links.push(l); return l; }

  fixedLinks() {
    const { assembled } = this.sim;
    for (const c of assembled.contacts) {
      const g = this.groupOf.get(c.a);
      if (c.kind !== 'fixed' || g !== this.groupOf.get(c.b)) continue;
      const fastener = [c.a, c.b].some((p) => p.card?.screw || p.card?.nut);
      g.links.push(this.addLink({ kind: 'fixed', a: c.a, b: c.b, ...layerOf(c), contact: c, times: fastener ? SCREWS_COUNT : 1, fastener }));
    }
    if (assembled.stand !== 'table') return;
    // Everything of the lowest group that reaches the table is screwed to it
    const root = assembled.tree[0].piece;
    const low = Math.min(...assembled.pieces.map((p) => p.box.min[2]));
    const g = this.groupOf.get(root);
    for (const p of g.pieces) {
      if (p !== root && p.box.min[2] > low + 0.2) continue;
      const touch = touching(p, tableUnder(p, low));
      if (!touch && p !== root) continue;
      g.links.push(this.addLink({ kind: 'table', a: p, b: null, ...layerOf(touch ?? { at: p.box.min }), times: 1 }));
    }
    g.table = true;
  }

  jointLinks() {
    const { assembled } = this.sim;
    const make = (joint, base, all) => {
      const holders = all.map((j) => this.addLink({ kind: 'joint', a: j.a, b: j.b, joint: j, ...layerOf(j.own && !j.pin ? { ...j, own: j } : j) }));
      return { joint, holders, ...base, shares: sharesOf(holders), teeth: [] };
    };
    // Joints of the tree, and those that close a ring
    this.hanging = assembled.tree.filter((t) => t.link && t.link.kind !== 'fixed').map(({ piece, parent, link }) => make(link, { piece, parent }, [link, ...(link.also ?? [])]));
    this.closing = assembled.loops.map((j) => make(j, {}, [j]));
  }

  /** Teeth, belts and threads that really work: see couplings.js. What they do to a, they do to b the other way round. */
  toothLinks() {
    const { sim } = this;
    const parentOf = new Map(this.hanging.map((h) => [this.groupOf.get(h.piece), h]));
    /** Everything this piece hangs on, down to the ground: the joints its forces go through. */
    const under = (piece) => {
      const list = [];
      for (let h = parentOf.get(this.groupOf.get(piece)); h; h = parentOf.get(this.groupOf.get(h.parent))) list.push(h);
      return list;
    };
    this.teeth = sim.built.couplings.map((c, i) => {
      const { pair: { a, b, belt }, axis, out, along, r, kind } = c;
      const tooth = { a, b, belt, thread: kind === 'thread', coupling: c, axis, out, along, r, force: 0, rubbing: sim.rubbing.find((x) => x.coupling === c) };
      if (kind === 'thread') tooth.at = b.place.at.map((v, k) => v + b.place.z[k] * (b.card.leadnut.length / 2));
      else {
        const wide = belt ? a.card.pulley.width : a.card.gear.width;
        const middle = a.place.at.map((v, k) => v + axis[k] * ((belt ? a.card.pulley.from ?? 0 : 0) + wide / 2));
        Object.assign(tooth, { wide, at: belt ? middle : middle.map((v, k) => v + out[k] * r) });
        if (belt) tooth.strands = strandsOf(tooth, sub(b.place.at, a.place.at));
      }
      // Where both hang on the same joint, it doesn't feel them: they push against each other
      const [one, two] = [under(a), under(b)];
      for (const h of one) if (!two.includes(h)) h.teeth.push({ tooth, sign: 1 });
      for (const h of two) if (!one.includes(h)) h.teeth.push({ tooth, sign: -1 });
      tooth.row = i;
      return tooth;
    });
  }

  /** How the pieces of a stiff group share a load: worked out once, then only multiplied. */
  prepare(g) {
    const n = g.pieces.length;
    if (!g.links.length) return;
    const number = new Map(g.pieces.map((p, i) => [p, i]));
    // Without a table everything floats: then one piece is the point of view, and the loads add up to 0 anyway
    const known = g.table ? null : g.pieces[0];
    const size = 6 * n;
    const K = new Float64Array(size * size);
    for (const link of g.links) {
      link.stiffness = stiffnessOf(link, link.times);
      const [i, j] = [number.get(link.a), link.b ? number.get(link.b) : null];
      for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) {
        const v = link.stiffness[6 * r + c];
        K[(6 * i + r) * size + 6 * i + c] += v;
        if (j === null) continue;
        K[(6 * j + r) * size + 6 * j + c] += v;
        K[(6 * i + r) * size + 6 * j + c] -= v;
        K[(6 * j + r) * size + 6 * i + c] -= v;
      }
    }
    if (known) for (let r = 0; r < 6; r++) K[r * size + r] += K[r * size + r] + 1;
    Object.assign(g, { number, size, inverse: inverse(K, size), moved: new Float64Array(size) });
  }

  // ---- Every time ---------------------------------------------------------------------------------

  /** Reads the forces of this moment. */
  read() {
    const { sim } = this;
    const { mj, model, data } = sim;
    mj.mj_rnePostConstraint(model, data);
    const inside = data.cfrc_int;
    for (const w of this.load.values()) w.fill(0);
    this.spots.clear();
    for (const { piece, parent, link } of sim.assembled.tree) {
      if (link && link.kind !== 'fixed') continue; // joints are counted below
      if (!parent && sim.assembled.stand === 'free') continue;
      const body = sim.bodies.get(piece);
      const w = this.fromBody(piece, body, inside.subarray(6 * body, 6 * body + 6));
      addTo(this.load.get(piece), w, -1);
      if (parent) addTo(this.load.get(parent), w);
    }
    this.readRings();
    for (const { a, b, now } of this.teeth) {
      addTo(this.load.get(a), this.toStart(a, now.at, now.f, now.m));
      addTo(this.load.get(b), this.toStart(b, now.at, now.f, now.m), -1);
    }
    for (const h of this.hanging) this.readJoint(h, inside);
    for (const g of this.groups) this.share(g);
    this.readOutside();
  }

  /** A force of the engine (around the balance point of its tree, turning first, in N·m), as a wrench of this piece. */
  fromBody(piece, body, six) {
    const { data, model } = this.sim;
    const root = 3 * model.body_rootid[body];
    return this.toStart(piece, data.subtree_com.subarray(root, root + 3), six.subarray(3, 6), six.subarray(0, 3));
  }

  /** From the room, as things are now, to how this piece stood at the start. p in m, f in N, m in N·m. */
  toStart(piece, p, f, m = null) {
    const { data, built } = this.sim;
    const body = this.sim.bodies.get(piece);
    const { xpos, xmat } = data;
    const turn = (v) => [0, 1, 2].map((i) => xmat[9 * body + i] * v[0] + xmat[9 * body + 3 + i] * v[1] + xmat[9 * body + 6 + i] * v[2]);
    const { centre } = built.mass.get(piece);
    const at = turn([p[0] - xpos[3 * body], p[1] - xpos[3 * body + 1], p[2] - xpos[3 * body + 2]]).map((v, i) => 1000 * v + centre[i]);
    return wrenchAt(at, turn(f), m ? turn(m).map((v) => 1000 * v) : undefined);
  }

  readJoint({ holders, piece, parent, shares, teeth }, inside) {
    const { sim } = this;
    const body = sim.bodies.get(piece);
    const six = inside.subarray(6 * body, 6 * body + 6);
    const root = 3 * sim.model.body_rootid[body];
    const com = sim.data.subtree_com.subarray(root, root + 3);
    const mine = this.fromBody(piece, body, six);
    const theirs = this.toStart(parent, com, six.subarray(3, 6), six.subarray(0, 3)).map((v) => -v);
    const [near, far] = [this.load.get(piece), this.load.get(parent)];
    // The engine puts the turning force of gears into the joint. Really it comes from the teeth.
    for (const { tooth, sign } of teeth) {
      const { at, f, m } = tooth.now;
      const [here, there] = [piece, parent].map((p) => this.toStart(p, at, f, m).map((v) => sign * v));
      addTo(mine, here, -1);
      addTo(theirs, there);
      addTo(near, here, -1);
      addTo(far, there);
    }
    holders.forEach((h, i) => {
      const straight = this.groupOf.get(h.b) === this.groupOf.get(piece); // b is on the side that hangs
      multiply(shares[i], straight ? theirs : mine, h.onA);
      multiply(shares[i], straight ? mine : theirs, h.onB);
      // Until here everything went to "piece" and "parent". Give it to the ones that really hold.
      const [onMine, onTheirs, m, t] = straight ? [h.onB, h.onA, h.b, h.a] : [h.onA, h.onB, h.a, h.b];
      if (m !== piece) { addTo(near, onMine, -1); addTo(this.load.get(m), onMine); }
      if (t !== parent) { addTo(far, onTheirs, -1); addTo(this.load.get(t), onTheirs); }
    });
  }

  /** What holds rings together, and what goes through teeth. These come first in MuJoCo's list, in our order. */
  readRings() {
    const { sim } = this;
    const { data, built } = sim;
    let row = 0;
    for (const { joint: { a, b, at, kind }, holders: [h] } of this.closing) {
      const weld = kind === 'slides'; // see helpersOf in machineModel.js
      const body = sim.bodies.get(b);
      const { centre } = built.mass.get(b);
      const p = sim.pointOf(body, weld ? [0, 0, 0] : at.map((v, k) => (v - centre[k]) / 1000));
      const f = Array.from(data.efc_force.subarray(row, row + 3));
      const m = weld ? Array.from(data.efc_force.subarray(row + 3, row + 6)) : null;
      row += weld ? 6 : 3;
      h.onA.set(this.toStart(a, p, f, m));
      h.onB.set(this.toStart(b, p, f, m).map((v) => -v));
    }
    row += built.joints.filter((j) => j.joint.b.half === 'twin').length;
    const rubs = this.teeth.length ? this.readRubbing() : null;
    for (const tooth of this.teeth) this.readTooth(tooth, data.efc_force[row + tooth.row], rubs.get(tooth.rubbing?.tendon) ?? 0);
  }

  /** How hard teeth and threads rub now: the tendon → N·m, or N along a thread. */
  readRubbing() {
    const { mj, data } = this.sim;
    const found = new Map();
    const kind = mj.mjtConstraint.mjCNSTR_FRICTION_TENDON.value;
    const { efc_type: types, efc_id: ids, efc_force: forces, ne, nf } = data;
    for (let i = ne; i < ne + nf; i++) if (types[i] === kind) found.set(ids[i], forces[i]);
    return found;
  }

  /** pull: what the engine needs to keep the sum of this coupling at 0, in N. rub: how hard it rubs. Both as they push b away from a. */
  readTooth(tooth, pull, rub) {
    const { sim } = this;
    const { coupling: { from, slope }, axis, out, along, r, belt, thread, at, strands } = tooth;
    const body = sim.bodies.get(from);
    const { centre } = sim.built.mass.get(from);
    const { xmat } = sim.data;
    const turn = (v) => [0, 1, 2].map((i) => xmat[9 * body + 3 * i] * v[0] + xmat[9 * body + 3 * i + 1] * v[1] + xmat[9 * body + 3 * i + 2] * v[2]);
    const pointOf = (p) => sim.pointOf(body, p.map((v, i) => (v - centre[i]) / 1000));
    tooth.force = Math.abs(pull);
    if (thread) {
      // On the nut: along the rod, and around it. The rod gets the opposite, and that is what "now" is about
      const push = pull + rub * Math.sin(slope);
      const twist = (r / 1000) * (rub * Math.cos(slope) - pull * Math.tan(slope));
      tooth.force = Math.abs(push);
      tooth.pushes = push;
      tooth.now = { at: pointOf(at), f: turn(axis.map((v) => -v * push)), m: turn(axis.map((v) => -v * twist)) };
    } else if (belt) {
      const { p, way } = strands[pull > 0 ? 0 : 1]; // only the side that is pulled tight
      tooth.now = { at: pointOf(p), f: turn(way.map((v) => v * Math.abs(pull))), m: null };
    } else tooth.now = { at: pointOf(at), f: turn(along.map((v, i) => v * pull - out[i] * Math.abs(pull) * PRESSURE)), m: turn(axis.map((v) => v * rub)) };
  }

  share(g) {
    if (!g.links.length || !g.inverse) return;
    const { size, moved, inverse: inv, pieces, number } = g;
    moved.fill(0);
    pieces.forEach((p, i) => {
      const w = this.load.get(p);
      for (let c = 0; c < 6; c++) {
        const v = w[c];
        if (v) for (let r = 0; r < size; r++) moved[r] += inv[r * size + 6 * i + c] * v;
      }
    });
    for (const link of g.links) {
      const [i, j] = [6 * number.get(link.a), link.b ? 6 * number.get(link.b) : null];
      for (let r = 0; r < 6; r++) {
        let sum = 0;
        for (let c = 0; c < 6; c++) sum += link.stiffness[6 * r + c] * (moved[i + c] - (j === null ? 0 : moved[j + c]));
        link.onA[r] = -sum;
        link.onB[r] = sum;
      }
    }
  }

  /** Where the floor, things, other pieces and your finger press on an own part. */
  readOutside() {
    const { sim } = this;
    const { data, model, mj } = sim;
    this.bodyPiece ??= new Map([...sim.bodies].map(([p, b]) => [b, p]));
    const { contact } = data;
    for (let i = 0; i < data.ncon; i++) {
      const c = contact.get(i);
      const sides = [c.geom1, c.geom2].map((g) => this.bodyPiece.get(model.geom_bodyid[g]));
      if (sides.some((p) => this.wide.has(p))) {
        sim.force ??= new mj.DoubleBuffer(6);
        mj.mj_contactForce(model, data, i, sim.force);
        const [n, s, t] = sim.force.GetView();
        const { frame, pos } = c;
        const f = [0, 1, 2].map((k) => frame[k] * n + frame[3 + k] * s + frame[6 + k] * t); // on the second one
        const p = [pos[0], pos[1], pos[2]];
        sides.forEach((piece, k) => { if (this.wide.has(piece)) this.addSpot(piece, p, f.map((v) => (k ? v : -v))); });
      }
      c.delete?.();
    }
    const { pull } = sim;
    if (pull?.goal) {
      const piece = this.bodyPiece.get(pull.body);
      if (this.wide.has(piece)) this.addSpot(piece, sim.pointOf(pull.body, pull.point), Array.from(data.xfrc_applied.subarray(6 * pull.body, 6 * pull.body + 3)));
    }
  }

  addSpot(piece, p, f) {
    const { data, built } = this.sim;
    const body = this.sim.bodies.get(piece);
    const { xpos, xmat } = data;
    const turn = (v) => [0, 1, 2].map((i) => xmat[9 * body + i] * v[0] + xmat[9 * body + 3 + i] * v[1] + xmat[9 * body + 6 + i] * v[2]);
    const { centre } = built.mass.get(piece);
    const spot = { at: turn(p.map((v, i) => v - xpos[3 * body + i])).map((v, i) => 1000 * v + centre[i]), f: turn(f) };
    if (this.spots.has(piece)) this.spots.get(piece).push(spot); else this.spots.set(piece, [spot]);
  }
}

/** Both straight sides of a belt: where it leaves pulley a, and which way it goes to b. First the one that turns a forwards. */
function strandsOf({ a, b, axis, out, at }, between) {
  const [r, s] = [a.card.pulley.d / 2, b.card.pulley.d / 2];
  const far = dot(between, out);
  const side = cross(axis, out);
  const cos = (r - s) / far;
  return [-1, 1].map((sign) => {
    const n = out.map((v, i) => v * cos + sign * side[i] * Math.sqrt(1 - cos * cos));
    return { p: at.map((v, i) => v + n[i] * r), way: unit(out.map((v, i) => v * far + n[i] * (s - r))) };
  });
}

/** A bit of table, just as large as the piece above it. */
function tableUnder({ box }, low) {
  const slab = { min: [box.min[0] - 1, box.min[1] - 1, low - 5], max: [box.max[0] + 1, box.max[1] + 1, low] };
  return { key: 'table', part: null, solids: [{ kind: 'box', ...slab }], place: HERE, box: slab };
}

/** Which part of a joint's wrench each of its holders gets: a 6 × 6 table for each. */
function sharesOf(holders) {
  const same = Float64Array.from({ length: 36 }, (_, i) => (i % 7 ? 0 : 1));
  if (holders.length === 1) return [same];
  const all = holders.map((h) => stiffnessOf(h, 1));
  const inv = inverse(all.reduce((s, m) => s.map((v, i) => v + m[i])), 6);
  return all.map((m) => {
    const out = new Float64Array(36);
    for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) for (let k = 0; k < 6; k++) out[6 * r + c] += m[6 * r + k] * inv[6 * k + c];
    return out;
  });
}
