// actuatorFacts.js — what an actuator that you built can do: how strong, how fast, what turns.
//
// It comes from the same joints and couplings as the physics. Turn the motor once, and the
// couplings tell how far everything else goes. Then the forces: teeth and threads that hold each
// other in balance, and rub as hard as they press. No physics engine needed, so the Model page can
// do it at once. A test compares it with the simulation (tests/actuators.test.js).

import { add, dot, length, sub } from '../model/vec.js';
import { MATERIALS } from '../parts/materials.js';
import { staysPut } from '../library/threads.js';
import { assemble } from './assemble.js';
import { couplingsOf, Ways } from './couplings.js';
import { massOfPiece } from './machineModel.js';
import { strongest } from './motors.js';
import { halfName } from './pieces.js';
import { toothShape } from './strength.js';

const TINY = 1e-9;
const straight = (a, b) => Math.abs(dot(a, b)) > 0.999;

/** The joints as machineModel.js makes them: axis is the way they count. */
const jointsOf = (tree) => tree.filter((t) => t.link && t.link.kind !== 'fixed').map(({ piece, link }, i) => ({
  name: `j${i}`, joint: link, piece, kind: link.kind, spin: link.spin && link.kind === 'slides',
  axis: link.axis.map((v) => (link.back ? -v : v)), motor: link.b.half === 'twin' ? null : link.own?.motor,
}));

/** Solves rows · x = right, as well as it goes; what nothing decides stays small. */
function solve(rows, right, count) {
  // Least squares with a hint of "keep it small" (so three planets share their load equally)
  const m = Array.from({ length: count }, (_, i) => Array.from({ length: count + 1 }, (_, j) => (i === j ? 1e-12 : 0)));
  const scale = rows.map((r) => Math.hypot(...r) || 1);
  rows.forEach((row, k) => {
    const r = row.map((v) => v / scale[k]);
    for (let i = 0; i < count; i++) {
      if (!r[i]) continue;
      for (let j = 0; j < count; j++) m[i][j] += r[i] * r[j];
      m[i][count] += (r[i] * right[k]) / scale[k];
    }
  });
  for (let c = 0; c < count; c++) {
    let best = c;
    for (let r = c + 1; r < count; r++) if (Math.abs(m[r][c]) > Math.abs(m[best][c])) best = r;
    [m[c], m[best]] = [m[best], m[c]];
    if (Math.abs(m[c][c]) < 1e-15) continue;
    for (let r = 0; r < count; r++) {
      if (r === c || !m[r][c]) continue;
      const f = m[r][c] / m[c][c];
      for (let j = c; j <= count; j++) m[r][j] -= f * m[c][j];
    }
  }
  return m.map((row, i) => (Math.abs(row[i]) < 1e-15 ? 0 : row[count] / row[i]));
}

/**
 * record: { parts } as for the Machine page. Gives {
 *   assembled, motors: [{ joint, outputs: [{ piece, pieces, kind, axis, at, per, steps }] }], mass, notes }
 * per: how far it goes for one radian of the motor: rad, or m. steps: how many couplings are between.
 */
export function analyse(record, joins = {}) {
  const assembled = assemble(record, { joins, stand: 'table' });
  const { tree, pieces } = assembled;
  const joints = jointsOf(tree);
  const { list: couplings, notes } = couplingsOf(assembled, joints);
  const names = joints.flatMap((j) => (j.spin ? [j.name, `${j.name}s`] : [j.name]));
  const at = new Map(names.map((name, i) => [name, i]));
  const row = (terms) => { const r = names.map(() => 0); for (const t of terms) r[at.get(t.name)] += t.times; return r; };
  const rules = couplings.map((c) => row(c.terms));
  for (const j of joints) { // the second jaw follows the first
    const first = j.joint.b.half === 'twin' && joints.find((x) => x.joint.b.part === j.joint.b.part && x.joint.b.half === 'moves');
    if (first) rules.push(row([{ name: j.name, times: 1 }, { name: first.name, times: -1 }]));
  }
  const ways = new Ways(tree, joints);
  const motors = joints.filter((j) => j.motor).map((joint) => {
    const k = at.get(joint.name);
    const held = joints.filter((j) => j.motor && j !== joint).map((j) => row([{ name: j.name, times: 1 }]));
    const free = names.map((_, i) => i).filter((i) => i !== k);
    const all = [...rules, ...held];
    const found = solve(all.map((r) => free.map((i) => r[i])), all.map((r) => -r[k]), free.length);
    const rate = names.map(() => 0);
    rate[k] = 1;
    free.forEach((i, n) => { rate[i] = found[n]; });
    const stuck = all.some((r) => Math.abs(r.reduce((s, v, i) => s + v * rate[i], 0)) > 1e-6 * Math.hypot(...r));
    const base = ways.root(joint.joint.a.half === 'still' && joint.joint.b.half !== 'still' ? joint.joint.a : joint.joint.b);
    return { joint, rate, stuck, base, outputs: stuck ? [] : outputsOf({ ways, joints, joint, rate, at, base, tree, couplings }) };
  });
  const mass = pieces.reduce((sum, p) => sum + massOfPiece(p).mass, 0);
  return { assembled, couplings, joints, motors, mass, notes, names, row, ways };
}

/** What runs around its own fixed middle or straight along, when the motor turns. A planet doesn't. */
function outputsOf({ ways, joints, joint, rate, at, base, tree, couplings }) {
  const far = new Map([[joint.name, 0]]);
  for (let again = true; again;) { // how many couplings from the motor
    again = false;
    for (const { terms } of couplings) {
      const known = terms.map((t) => far.get(t.name)).filter((v) => v !== undefined);
      if (!known.length) continue;
      for (const t of terms) if (!far.has(t.name)) { far.set(t.name, Math.min(...known) + 1); again = true; }
    }
  }
  const roots = [...new Set(tree.map((t) => ways.root(t.piece)))].filter((r) => r !== base && ways.between(base, r));
  const found = roots.flatMap((root) => {
    const moves = ways.moves(base, root).map((m) => ({ ...m, now: rate[at.get(m.name)] })).filter((m) => Math.abs(m.now) > TINY);
    if (!moves.length || !moves.every((m) => m.kind === moves[0].kind && straight(m.axis, moves[0].axis))) return [];
    const [{ kind, axis, at: spot }] = moves;
    if (kind === 'ball') return [];
    if (kind === 'turns' && moves.some((m) => { const r = sub(m.at, spot); return length(add(r, axis, -dot(r, axis))) > 0.6; })) return [];
    const per = moves.reduce((s, m) => s + m.now * Math.sign(dot(m.axis, axis)), 0);
    if (Math.abs(per) < TINY) return [];
    return [{ piece: root, pieces: tree.filter((t) => ways.root(t.piece) === root).map((t) => t.piece), kind, axis, at: spot, per, moves, steps: Math.max(...moves.map((m) => far.get(m.name) ?? 0)) }];
  });
  // The last one in the chain is usually what it is for. A bare motor shaft is only that if nothing follows.
  const weight = (o) => o.pieces.reduce((s, p) => s + massOfPiece(p).mass, 0);
  return found.sort((a, b) => b.steps - a.steps || (b.kind === 'slides') - (a.kind === 'slides') || weight(b) - weight(a));
}

/**
 * How strong and fast an output is. ratio: turns of the motor for one of it. force: N·m or N when the
 * motor is at its limit. good: which share of the work arrives. weak: teeth that break before that.
 */
export function strengthOf(made, motor, out) {
  const { couplings, names, row } = made;
  const { joint, rate } = motor;
  const m = joint.motor;
  // Forces in balance: at every joint the couplings, the motor and what the output pushes against add up to 0
  const rows = names.map((name) => [
    ...couplings.map((c) => row(c.terms)[names.indexOf(name)]),
    out.moves.filter((x) => x.name === name).reduce((s, x) => s + Math.sign(dot(x.axis, out.axis)), 0),
  ]);
  const scale = Math.max(TINY, ...couplings.flatMap((c) => c.terms.map((t) => Math.abs(t.times))));
  const forces = couplings.length ? solve(rows.map((r) => r.map((v, i) => (i < couplings.length ? v / scale : v))), names.map((n) => (n === joint.name ? -1 : 0)), couplings.length + 1).slice(0, -1).map((f) => f / scale) : [];
  const lost = couplings.reduce((sum, c, i) => sum + (c.rubs ? Math.abs(forces[i]) * c.rubs.by * Math.abs(row(c.rubs.terms).reduce((s, v, k) => s + v * rate[k], 0)) : 0), 0);
  const good = 1 / (1 + lost);
  const most = strongest(m);
  const straightOne = Boolean(m.linear || m.type === 'solenoid');
  const weak = couplings.flatMap((c, i) => (c.kind === 'mesh' ? [c.pair.a, c.pair.b].map((wheel) => {
    const { teeth, size, width } = wheel.card.gear ?? { ...(wheel.card.ring ?? wheel.card.rack), teeth: 1000 };
    const takes = (MATERIALS.pla.limit / 1e6) * Math.min(width, ...[c.pair.a, c.pair.b].map((p) => (p.card.gear ?? p.card.ring ?? p.card.rack).width)) * size * toothShape(teeth);
    return { wheel, share: (Math.abs(forces[i]) * most) / takes };
  }) : [])).sort((a, b) => b.share - a.share)[0];
  const threads = couplings.filter((c) => c.kind === 'thread');
  return {
    straight: out.kind === 'slides', motorStraight: straightOne, ratio: 1 / Math.abs(out.per), good,
    force: (most * good) / Math.abs(out.per),
    speed: m.free === undefined ? null : Math.abs(out.per) * (m.linear ? m.free / 1000 : (m.free * 2 * Math.PI) / 60), // rad/s or m/s
    range: m.range && !m.round ? ((m.range * Math.PI) / 180) * Math.abs(out.per) : joint.joint.range && straightOne ? ((joint.joint.range[1] - joint.joint.range[0]) / 1000) * Math.abs(out.per) : null,
    weak: weak?.share > 1 ? { ...weak, at: (most * good) / Math.abs(out.per) / weak.share } : null,
    holds: threads.length > 0 && threads.every((c) => staysPut(c.pair.rod.card.lead)),
  };
}

const number = (v, digits = 2) => String(Number(v.toPrecision(digits)));

/** The same as words for the library: [[name, value]]. */
export function factsIn(made, motor, out) {
  const s = strengthOf(made, motor, out);
  const steps = motor.joint.motor.type === 'stepper';
  const geared = Math.abs(s.ratio - 1) > 1e-6 && !s.motorStraight;
  return [
    ['What moves', nameOf(out)],
    ...(s.straight
      ? [[steps ? 'Holds and pushes up to' : 'Pushes up to', `${number(s.force)} N: lifts ${number(s.force / 9.81)} kg`], ...(s.speed === null ? [] : [['Fastest', `${number(s.speed * 1000)} mm per second`]])]
      : [[steps ? 'Holds up to' : 'Gets stuck at', `${number(s.force)} N·m: lifts ${number(s.force / 0.0981)} kg on an arm of 1 cm`], ...(s.speed === null ? [] : [['Fastest', `${number((s.speed * 60) / (2 * Math.PI), 3)} turns per minute`]])]),
    ...(s.range ? [[s.straight ? 'Way' : 'Turns', s.straight ? `${number(s.range * 1000)} mm` : `${number((s.range * 180) / Math.PI, 3)}°`]] : []),
    ...(s.straight && !s.motorStraight ? [['One turn of the motor', `${number((2 * Math.PI * 1000) / s.ratio, 3)} mm`]] : geared ? [['Gears', `${number(s.ratio, 3)} turns of the motor for one`]] : []),
    ...(made.couplings.length ? [['Arrives', `about ${Math.round(100 * s.good)}% of the work of the motor`]] : []),
    ...(s.holds ? [['Without power', 'It stays where it is']] : []),
    ...(s.weak ? [['Careful', `Teeth in PLA break at about ${number(s.weak.at)} ${s.straight ? 'N' : 'N·m'}, before the motor gets stuck. Wider or bigger teeth hold more.`]] : []),
  ];
}

/** "Carrier", or "Servo (shaft)": the biggest own part counts, else the last real one. */
export function nameOf({ pieces }) {
  const own = pieces.find((p) => /^Output/.test(p.part.name)) ?? pieces.filter((p) => p.mesh).sort((a, b) => b.part.volume - a.part.volume)[0];
  const piece = own ?? pieces.find((p) => p.half === 'still') ?? pieces[0];
  return `${piece.name}${halfName(piece)}`;
}
