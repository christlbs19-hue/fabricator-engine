// machineModel.js — turns an assembled machine into MJCF, the text that MuJoCo reads.
//
// Every piece becomes a body of its own, also the ones that are fixed together. WHY: MuJoCo then
// tells us the force between them, and that is what we need to know if a part is strong enough.
// At the start no body is turned: its own directions are those of the room. Lengths here in m.

import { weightOf } from '../library/facts.js';
import { spotOf, wayOf } from '../library/place.js';
import { volumeOf } from '../library/solids.js';
import { cardOf, materialOf, MATERIALS, USUAL } from '../parts/materials.js';
import { floorOf, realStuff } from '../parts/touch.js';
import { unit } from '../model/vec.js';
import { shapesFor } from './collide.js';
import { isBearing } from './pieces.js';
import { massAt, massOfMesh, massOfSolids } from './massOf.js';
import { Contacts } from './contacts.js';
import { constantsOf } from './motors.js';
import { couplingsOf } from './couplings.js';
import { realTeeth, toothText } from './toothContact.js';

const MM = 1e-3;
const SPRING_LOSS = 0.02; // so much of its swing a steel spring loses, compared with one that doesn't swing at all: an estimate
const GRIP = 0.4;         // printed plastic on wood
const n = (v) => Number(v.toPrecision(8));
const text = (list) => list.map(n).join(' ');

/** Weight, centre and inertia of a piece, at its place, in mm and grams. */
export function massOfPiece(piece, materials) {
  if (piece.mesh) return massOfMesh(piece.mesh, materialOf(piece.part, materials).density * 1e-6); // kg/m³ → g/mm³
  const { card } = piece;
  const halves = [card.solid, card.moves?.solid ?? [], card.moves?.twin ?? []];
  const mine = halves[['still', 'moves', 'twin'].indexOf(piece.half)];
  const [all, own] = [halves.flat(), mine].map((list) => list.reduce((sum, s) => sum + volumeOf(s), 0));
  return massAt(massOfSolids(mine, (weightOf(card) * own) / all), piece.place);
}

/**
 * assembled: from assemble(). options: materials { partId: name }, things: list of things lying
 * around, apart: pairs of bodies that must not bump into each other (found by a trial, see
 * machineSim.js), covers: mm³ inside the cover of each own part. small: parts of a few grams that knock
 * against each other a hundred times per second, so everything is stiffer and rubs less.
 */
export function buildMachine(assembled, { materials = {}, things = [], apart = [], covers, step = 0.001, small = false, floor = 'wood' } = {}) {
  const { pieces, tree, loops, contacts, springs = [] } = assembled;
  // WHY a bit above the table: what ends exactly at its height would touch it with a force of nearly 0, and that kicks
  const lift = (assembled.stand === 'table' ? 0.02 : 0) - Math.min(...pieces.map((p) => p.box.min[2]));
  const names = new Map(pieces.map((p, i) => [p, `p${i}`]));
  const mass = new Map(pieces.map((p) => [p, massOfPiece(p, materials)]));
  const kilos = [...mass.values()].reduce((sum, m) => sum + m.mass, 0) * MM;
  const touching = new Contacts({ floor: floorOf(floor), usual: floor === 'wood', kilos, step, small });
  const stuffOf = (piece, grip) => (piece.mesh ? materialOf(piece.part, materials) : realStuff(grip));
  const origin = (p) => mass.get(p).centre;
  /** A point of the room, seen from a body. */
  const from = (p, at) => at.map((v, i) => (v - origin(p)[i]) * MM);
  const joints = [];
  const meshes = [];
  const helpers = [];

  const jointText = (piece, j) => {
    const sign = j.back ? -1 : 1; // the numbers of a joint are always those of its b side
    const axis = j.axis.map((v) => v * sign);
    const at = text(from(piece, j.at));
    const name = `j${joints.length}`;
    const motor = j.b.half === 'twin' ? null : j.own?.motor; // the second jaw only follows the first
    const info = { name, joint: j, piece, kind: j.kind, axis, spin: j.spin && j.kind === 'slides', motor, card: j.own };
    joints.push(info);
    if (j.kind === 'ball') return `<joint name="${name}" type="ball" pos="${at}" damping="1e-6"/>`;
    const slides = j.kind === 'slides';
    const scale = slides ? MM : Math.PI / 180;
    const limits = j.oneway ? `limited="true" range="${j.oneway.way > 0 ? '0 1e7' : '-1e7 0'}" solreflimit="0.002 1" solimplimit="0.99 0.9999 0.0005"` : j.range ? `limited="true" range="${text(j.range.map((v) => v * scale))}"` : '';
    const rubs = j.own ? 1 : rubbing(j, materials);
    let inside = `frictionloss="${n((j.drag ?? (slides ? 0.05 : 1e-4)) * rubs)}" damping="${slides ? 0.1 : 1e-6}" armature="${slides ? 1e-3 : 1e-8}"`;
    if (small && !j.own) { // the numbers above are for parts you can hold: here they would hold everything still
      const kilos = mass.get(piece).mass * MM;
      inside = slides ? `frictionloss="${n(rubs * Math.min(0.05, 2 * kilos))}" damping="${n(Math.min(0.1, 5 * kilos))}" armature="${n(Math.min(1e-3, 0.01 * kilos))}"`
        : `frictionloss="${n(rubs * Math.min(1e-4, 2e-3 * kilos))}" damping="${n(Math.min(1e-6, 1e-5 * kilos))}" armature="${n(Math.min(1e-8, 1e-8 * kilos * 1000))}"`;
    }
    if (motor) {
      const { friction, inertia } = motor.stall ? (info.constants = constantsOf(motor)) : { friction: motor.type === 'stepper' ? 0.04 * motor.holding : 0.2, inertia: motor.inertia ?? 0.01 };
      // WHY the solver numbers: normally friction gives way a little, and a gearbox that holds a weight would creep.
      inside = `frictionloss="${n(friction)}" armature="${n(inertia)}" solreffriction="0.004 1" solimpfriction="0.9999 0.9999 0.001"`;
    }
    // It wants to be as long as it is when nothing presses it
    if (j.spring) inside = `stiffness="${n(j.spring * 1000)}" springref="${n((j.own.spring.free - j.own.spring.length) * MM)}" damping="${n(0.4 * Math.sqrt(j.spring * 1000 * (small ? 1e-3 : 0.05)))}"`;
    const spin = info.spin ? `<joint name="${name}s" type="hinge" axis="${text(axis)}" pos="${at}" frictionloss="1e-4" armature="1e-8"/>` : '';
    return `<joint name="${name}" type="${slides ? 'slide' : 'hinge'}" axis="${text(axis)}" pos="${at}" ${limits} ${inside}/>${spin}`;
  };

  const children = Map.groupBy(tree, (t) => t.parent);
  const body = ({ piece, parent, link }) => {
    const { mass: g, centre, inertia } = mass.get(piece);
    const at = parent ? from(parent, centre) : centre.map((v, i) => (v + (i === 2 ? lift : 0)) * MM);
    const own = link && link.kind !== 'fixed' ? jointText(piece, link) : !parent && assembled.stand === 'free' || !parent && tree[0].piece !== piece ? `<freejoint name="f${names.get(piece)}"/>` : '';
    const least = 1e-7 * g * MM; // kg·m²: nothing may be infinitely easy to turn
    const [xx, yy, zz, xy, xz, yz] = inertia.map((v, i) => v * 1e-9 + (i < 3 ? least : 0));
    return `<body name="${names.get(piece)}" pos="${text(at)}">${own}
      <inertial pos="0 0 0" mass="${n(g * MM)}" fullinertia="${text([xx, yy, zz, xy, xz, yz])}"/>
      ${geoms(piece)}<!--teeth ${names.get(piece)}-->${sitesOf(piece)}${(children.get(piece) ?? []).map(body).join('')}${helpersOf(piece)}</body>`;
  };

  // ---- Springs between things that are guided by something else: they pull at two points ----
  const endOf = (j, piece) => spotOf(piece.place, [0, 0, piece.half === 'still' ? 0 : j.own.spring.length]);
  const sitesOf = (piece) => springs.flatMap((j, i) => (j.a === piece || j.b === piece ? [`<site name="spring${i}${j.a === piece ? 'a' : 'b'}" pos="${text(from(piece, endOf(j, piece)))}" size="0.0001"/>`] : [])).join('');
  const heavy = new Map(assembled.groups.flatMap((list) => { const sum = list.reduce((s, p) => s + mass.get(p).mass * MM, 0); return list.map((p) => [p, sum]); }));
  const springText = springs.map((j, i) => {
    const { strength, free, solid } = j.own.spring;
    const [k, moved] = [strength * 1000, Math.min(heavy.get(j.a), heavy.get(j.b))];
    return `<spatial name="spring${i}" limited="true" range="${text([solid * MM, 10])}" stiffness="${n(k)}" springlength="${n(free * MM)}" damping="${n(2 * SPRING_LOSS * Math.sqrt(k * moved))}"${small ? ` solreflimit="${n(3 * step)} 0.7"` : ''}><site site="spring${i}a"/><site site="spring${i}b"/></spatial>`;
  });

  const geoms = (piece) => shapesOf(piece, covers).map((shape, i) => {
    const grip = shape.grip ?? piece.card?.grip ?? GRIP;
    const name = `${names.get(piece)}g${i}`;
    const size = Math.cbrt((piece.mesh ? piece.part.volume : 1000) || 1) * MM;
    const common = `name="${name}" class="machine" ${touching.add({ name, body: names.get(piece), stuff: stuffOf(piece, grip), own: Boolean(piece.mesh), size })}`;
    if (shape.kind === 'cover') {
      const cover = `m${meshes.length}`;
      meshes.push(`<mesh name="${cover}" maxhullvert="64" vertex="${text(shape.points.flatMap((p) => from(piece, p)))}"/>`);
      return `<geom ${common} type="mesh" mesh="${cover}"/>`;
    }
    if (shape.kind === 'ball') return `<geom ${common} type="sphere" pos="${text(from(piece, shape.at))}" size="${n((shape.d / 2) * MM)}"/>`;
    if (shape.kind === 'rod') {
      const end = shape.from.map((v, k) => v + unit(shape.axis)[k] * shape.length);
      return `<geom ${common} type="cylinder" fromto="${text([...from(piece, shape.from), ...from(piece, end)])}" size="${n((shape.d / 2) * MM)}"/>`;
    }
    const middle = shape.min.map((v, k) => (v + shape.max[k]) / 2);
    const half = shape.min.map((v, k) => ((shape.max[k] - v) / 2) * MM);
    const { place } = shape;
    return `<geom ${common} type="box" pos="${text(from(piece, place ? spotOf(place, middle) : middle))}" size="${text(half)}"${place ? ` xyaxes="${text([...place.x, ...place.y])}"` : ''}/>`;
  }).join('\n      ');

  // ---- Rings: joints that close one, held together by a constraint ----
  const held = [];
  const loopNames = [];
  const slideLoops = new Map();
  for (const j of loops) {
    if (j.kind === 'slides') { if (!slideLoops.has(j.a)) slideLoops.set(j.a, []); slideLoops.get(j.a).push(j); continue; }
    held.push(`<connect name="loop${held.length}" body1="${names.get(j.a)}" body2="${names.get(j.b)}" anchor="${text(from(j.a, j.at))}" solref="0.004 1" solimp="0.9999 0.9999 0.001"/>`);
    loopNames.push({ name: `loop${held.length - 1}`, joint: j });
  }
  /** A slide in a ring: a tiny helper runs along the slide, and the other piece is tied to it. */
  const helpersOf = (piece) => (slideLoops.get(piece) ?? []).map((j) => {
    const name = `h${helpers.length}`;
    helpers.push(name);
    held.push(`<weld name="loop${held.length}" body1="${name}" body2="${names.get(j.b)}" solref="0.004 1" solimp="0.9999 0.9999 0.001"/>`);
    return `<body name="${name}" pos="${text(from(piece, origin(j.b)))}"><inertial pos="0 0 0" mass="0.0005" diaginertia="1e-8 1e-8 1e-8"/><joint name="${name}j" type="slide" axis="${text(j.axis)}" ${j.range ? `limited="true" range="${text(j.range.map((v) => v * MM))}"` : ''} damping="0.1"/></body>`;
  }).join('');

  let bodies = tree.filter((t) => !t.parent).map(body).join('\n    ');
  for (const twin of joints.filter((j) => j.joint.b.half === 'twin')) {
    const first = joints.find((j) => j.joint.b.part === twin.joint.b.part && j.joint.b.half === 'moves');
    if (first) held.push(`<joint name="twin${twin.name}" joint1="${twin.name}" joint2="${first.name}" polycoef="0 1 0 0 0" solref="0.004 1" solimp="0.9999 0.9999 0.001"/>`);
  }
  const { list: couplings, notes, pushing } = couplingsOf(assembled, joints);
  // Which teeth have to push by themselves is only known now that every joint has its name
  const real = realTeeth(pushing);
  for (const [piece, list] of real.shapes) {
    bodies = bodies.replace(`<!--teeth ${names.get(piece)}-->`, list.map((points, k) => {
      const name = `${names.get(piece)}t${k}`;
      meshes.push(`<mesh name="${name}" vertex="${text(points.flatMap((p) => from(piece, p)))}"/>`);
      return `<geom name="${name}" type="mesh" mesh="${name}" contype="0" conaffinity="0"/>`;
    }).join(''));
  }
  const sums = couplings.map((c, i) => {
    held.push(`<tendon name="sum${i}" tendon1="sum${i}" polycoef="0 0 0 0 0" solref="0.004 1" solimp="0.9999 0.9999 0.001"/>`);
    return sumText(`sum${i}`, c.terms) + (c.rubs ? sumText(`rub${i}`, c.rubs.terms, 'frictionloss="1e-9" solreffriction="0.004 1" solimpfriction="0.9999 0.9999 0.001"') : '')
      + (c.ends ? sumText(`end${i}`, c.ends.terms, `limited="true" range="${text(c.ends.range.map((v) => v * MM))}"`) : '');
  });
  const halves = pieces.flatMap((p) => pieces.filter((q) => q.part === p.part && q.half > p.half).map((q) => [names.get(p), names.get(q)]));
  const stops = assembled.joints.flatMap((j) => (j.stops ?? []).map((p) => [names.get(j.glides), names.get(p)])); // the joint itself ends there
  const near = [...halves, ...stops, ...contacts.filter((c) => !c.bumps || assembled.joints.some((j) => j.stops?.includes(c.a) || j.stops?.includes(c.b))).map((c) => [names.get(c.a), names.get(c.b)])];
  const never = new Map([...near, ...apart].map(([a, b]) => [[a, b].sort().join(), [a, b]]));

  const around = things.filter((t) => t.kind !== 'line').map((t) => thingText(t, touching)).join('\n    ');

  const xml = `<mujoco model="machine">
  <compiler angle="radian" autolimits="true" balanceinertia="true" boundinertia="1e-11"/>
  <option timestep="${step}" cone="elliptic" impratio="5" integrator="implicitfast" gravity="0 0 -9.81"><flag filterparent="disable"/></option>
  <size memory="24M"/>
  <default>
    <geom ${small ? `solref="${n(2 * step)} 1" solimp="0.99 0.999 0.0005" condim="6"` : 'solref="0.006 1" condim="4"'}/>${small ? `
    <joint solreflimit="${n(3 * step)} 0.7"/>` : ''}
    <default class="machine"><geom contype="2" conaffinity="3" priority="2"/></default>
    <default class="thing"><geom contype="1" conaffinity="3" priority="1"/></default>
  </default>
  <asset>${meshes.join('\n')}</asset>
  <worldbody>
    <geom name="floor" type="plane" size="20 20 0.1" contype="1" conaffinity="3" friction="0.6 0.003 0.0001"/>
    ${bodies}
    ${around}
  </worldbody>
  <contact>${[...never.values()].map(([a, b]) => `<exclude body1="${a}" body2="${b}"/>`).join('')}${touching.pairs(new Set(never.keys()))}${real.pairs.map(([a, i, b, k]) => toothText([`${names.get(a)}t${i}`, `${names.get(b)}t${k}`], step)).join('')}</contact>
  <tendon>${[...sums, ...springText].join('\n')}</tendon>
  <equality>${held.join('\n')}</equality>
</mujoco>`;
  return { xml, touching, names, mass, joints, loops: loopNames, lift, notes: [...(assembled.hints ?? []), ...notes], couplings };
}

/** A sum of joints, which MuJoCo calls a tendon. */
const sumText = (name, terms, more = '') => `<fixed name="${name}" ${more}>${terms.map((t) => `<joint joint="${t.name}" coef="${n(t.times)}"/>`).join('')}</fixed>`;

/** How much more or less than printed plastic these two rub: a bushing of Teflon or of rubber. */
export function rubbing({ a, b }, materials) {
  const [one, two] = [a, b].map((p) => (p?.mesh && !p.part.magnet ? materialOf(p.part, materials).grip / MATERIALS[USUAL].grip : 1));
  return Math.sqrt(one * two);
}

/** What a piece bumps into things with. */
function shapesOf(piece, covers) {
  const { card } = piece;
  if (piece.mesh) return shapesFor(piece.part, covers.get(piece.part.id)).map((s) => (s.kind === 'cover' ? { ...s, points: pointsOf(piece.mesh) } : s));
  if (card.screw || card.nut || (isBearing(card) && piece.half === 'moves') || card.spring) return []; // too small to matter
  const put = (s) => (s.kind === 'box' ? { ...s, place: piece.place } : s.kind === 'ball' ? { ...s, at: spotOf(piece.place, s.at) } : { ...s, from: spotOf(piece.place, s.from), axis: wayOf(piece.place, s.axis) });
  if (card.roll) return [put({ kind: 'rod', from: [0, 0, card.roll.from], axis: [0, 0, 1], d: card.roll.d, length: card.roll.length })];
  if (piece.half === 'moves' && card.motor && !card.moves.slides) return []; // a bare shaft
  if (card.round) {
    const { d, length } = card.round;
    const hole = Math.max(0, ...piece.solids.map((s) => (s.from[2] === 0 && s.d === d ? s.bore : 0)));
    if (!hole || card.coil?.core) return [put({ kind: 'rod', from: [0, 0, 0], axis: [0, 0, 1], d, length })];
    return blocksBetween(piece.place, hole / 2, d / 2, 0, length); // something may pass through it
  }
  return piece.solids.flatMap((s) => {
    if (s.kind === 'ring') return blocksAround(piece.place, s, card.ring);
    if (s.kind !== 'prism') return put(s);
    if (s.hole) return wallsOf(piece.place, s, card.coil);
    const { teeth, size } = card.gear ?? {};
    if (teeth) return put({ kind: 'rod', from: [0, 0, s.from], axis: [0, 0, 1], d: (teeth + 2) * size, length: s.length });
    return { kind: 'cover', points: s.outline.flatMap(([x, y]) => [s.from, s.from + s.length].map((z) => spotOf(piece.place, [x, y, z]))) };
  });
}

/** A ring is hollow, and what turns in it must not bump into a cover: so it is made of blocks. */
function blocksAround(place, { d, from, length }, { teeth, size }) {
  return blocksBetween(place, ((teeth + 2.5) * size) / 2, d / 2, from, length);
}

/** A coil that isn't round: its four sides and four corners, so that something can go through its hole. */
function wallsOf(place, { from, length }, { wide, deep, corner, outside }) {
  const thick = (outside - wide) / 2;
  const [x, y] = [wide / 2, deep / 2];
  const hull = (points) => ({ kind: 'cover', points: points.flatMap(([u, v]) => [from, from + length].map((z) => spotOf(place, [u, v, z]))) });
  const straight = [[1, 0, x, y], [0, 1, y, x]].flatMap(([ox, oy, far, half]) => (half - corner < 1e-6 ? [] : [1, -1].map((s) => hull([far, far + thick].flatMap((out) => [half - corner, corner - half].map((side) => (ox ? [s * out, side] : [side, s * out])))))));
  const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([sx, sy]) => hull([0, 30, 60, 90].flatMap((w) => [corner, corner + thick].map((r) => [sx * (x - corner + r * Math.cos((w * Math.PI) / 180)), sy * (y - corner + r * Math.sin((w * Math.PI) / 180))]))));
  return [...straight, ...corners];
}

function blocksBetween(place, inner, outer, from, length) {
  const [count, middle, half] = [16, (inner + outer) / 2, (outer - inner) / 2];
  return Array.from({ length: count }, (_, i) => {
    const a = (2 * Math.PI * i) / count;
    const x = wayOf(place, [Math.cos(a), Math.sin(a), 0]);
    const y = wayOf(place, [-Math.sin(a), Math.cos(a), 0]);
    const wide = inner * Math.tan(Math.PI / count);
    return { kind: 'box', min: [middle - half, -wide, from], max: [middle + half, wide, from + length], place: { at: place.at, x, y, z: place.z } };
  });
}

function pointsOf({ vertices }) {
  const seen = new Map();
  for (let i = 0; i < vertices.length; i += 3) {
    const p = [vertices[i], vertices[i + 1], vertices[i + 2]];
    seen.set(p.map((v) => v.toFixed(3)).join(), p);
  }
  return [...seen.values()];
}

/** The model that only finds out how large the smooth cover of each own part is, in mm³. */
export function coversXML(parts) {
  return `<mujoco><asset>${parts.map((p, i) => `<mesh name="m${i}" inertia="convex" vertex="${text(pointsOf(p).flat())}"/>`).join('')}</asset>
  <worldbody>${parts.map((p, i) => `<body name="b${i}"><freejoint/><geom type="mesh" mesh="m${i}" density="1"/></body>`).join('')}</worldbody></mujoco>`;
}

// ---- Things that lie around -----------------------------------------------------------------

/** { id, kind: 'box' | 'ball' | 'rod', size: [x, y, z] mm, at: [x, y] mm, grams, still? } */
function thingText({ id, kind, size, at, z = null, grams, still, turn = 0, material = 'pine', bounce }, touching) {
  const half = size.map((v) => (v / 2) * MM);
  const pos = text([at[0] * MM, at[1] * MM, z === null ? half[2] + 1e-4 : z * MM]);
  const stuff = { ...cardOf(material), ...(bounce !== undefined && { bounce }) };
  const touch = touching.add({ name: `t${id}`, body: `t${id}`, stuff, thing: true, size: Math.min(...size) * MM, kilos: grams * MM, rolls: kind === 'box' ? 0.0001 : 0.0003 });
  const shape = { box: `type="box" size="${text(half)}"`, ball: `type="sphere" size="${n(half[0])}"`, rod: `type="cylinder" size="${n(half[0])} ${n(half[2])}"` }[kind];
  return `<body name="t${id}" pos="${pos}" euler="0 0 ${n((turn * Math.PI) / 180)}">${still ? '' : `<freejoint name="ft${id}"/>`}<geom name="t${id}" class="thing" ${shape} mass="${n(grams * MM)}" ${touch}/></body>`;
}
