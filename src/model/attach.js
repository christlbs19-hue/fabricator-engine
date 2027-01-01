// attach.js — "Attach": something goes along with the moving core of an actuator, or with any other part.
//
// What touches the core goes along by itself. But a core is often hidden in its tube, out of reach. So a
// rod can be made between the two, and a slot in the tube, just as long as the core travels. part.holds says
// what a part is attached to; the Machine page fixes those together, whatever else they touch.

import { assemble } from '../machine/assemble.js';
import { recordOf } from '../machine/record.js';
import { listOf } from './makeActuator.js';
import { cut, overlap } from './combine.js';
import { add, cross, dot, length, sub, unit } from './vec.js';
import { ridersOf } from './riders.js';
import { ModelError } from './modeler.js';

const AIR = 0.3;      // mm all around the rod where it goes through something
const TOUCHES = 0.05; // mm
const FAR = 1000;     // mm
const SOLID = 0.005;  // mm³: less than this is only a touch
const SHARES = [1, 0.75, 0.5, 0.25]; // of the way the core can go, if something is in the way of the rod

const known = new WeakMap(); // list of parts → id → how that part slides. Finding it out takes a moment.

/** How a part slides: { axis, range: [from, to] in mm from where it is now }, or null. */
function travelOf(m, id) {
  if (!known.has(m.parts)) known.set(m.parts, new Map());
  const mine = known.get(m.parts);
  if (!mine.has(id)) mine.set(id, slides(m, id));
  return mine.get(id);
}

function slides(m, id) {
  const { joints } = assemble(recordOf(listOf(m)));
  const j = joints.find((one) => one.glides?.part.id === id);
  if (!j) return null;
  return { axis: j.axis, range: j.b === j.glides ? j.range : [-j.range[1], -j.range[0]] };
}

/** parts: ids of what goes along. to: id of the core, or null to let go. rod: its thickness, or null for none. */
export function attach(m, { parts: ids, to, rod = null }) {
  if (to === null) return { parts: m.parts.map((p) => (ids.includes(p.id) ? { ...p, holds: undefined } : ids.some((id) => p.holds?.includes(id)) ? { ...p, holds: p.holds.filter((id) => !ids.includes(id)) } : p)), select: { parts: ids } };
  if (ids.includes(to)) throw new ModelError('A part can’t be attached to itself.');
  const core = m.part(to);
  let { parts } = m;
  /** A saved actuator that gets a slot is no longer the one in the library: it is open now, as with "Change it". */
  const open = (copy) => { parts = m.loose(copy, parts); };
  for (const id of ids) {
    const item = m.part(id);
    const change = (holds, also = []) => {
      const on = ridersOf(byId(parts), [id]).includes(to) ? item.on : to; // the core sits on the item already
      parts = [...parts.map((p) => (p.id === id ? { ...p, holds: [...new Set([...(p.holds ?? []), holds])], on } : p)), ...also];
    };
    if (!rod || m.measure({ part: id }, { part: to }).distance < TOUCHES) { change(to); continue; }
    const made = rodBetween(m, core, item, rod);
    for (const [part] of made.cuts) if (part.of) open(part.of.copy);
    for (const [part, hole] of made.cuts) parts = m.swap(parts.find((p) => p.id === part.id), cut(m.cad, parts.find((p) => p.id === part.id).shape, hole), parts);
    const bar = { ...m.newPart(made.shape, 'Rod'), holds: [to], on: to };
    change(bar.id, [bar]);
  }
  return { parts, select: { parts: ids } };
}

const byId = (parts) => new Map(parts.map((p) => [p.id, p]));

function rodBetween(m, core, item, thick) {
  if (!(thick > 0)) throw new ModelError('The rod needs a thickness.');
  const { cad } = m;
  const travel = travelOf(m, core.id);
  const middle = m.centreOf([core.id]);
  const axis = travel?.axis ?? core.place?.z ?? null;
  const bar = (way, long, d, from = middle) => cad.makeCylinder(d / 2, long, from, way);
  // Straight ahead, if the item is in line with the core: then the rod needs only a hole
  let end = null;
  for (const way of axis ? [axis, axis.map((v) => -v)] : []) {
    const met = overlap(cad, item.shape, bar(way, FAR, thick));
    if (!(volume(m, met) > SOLID)) continue;
    const { to } = closest(m, middle, met);
    const far = dot(sub(to, middle), way);
    if (far > 0 && (!end || far < end.far)) end = { way, far, along: true };
  }
  if (!end) {
    const { to } = closest(m, middle, item.shape);
    const far = length(sub(to, middle));
    if (far < TOUCHES) throw new ModelError('They are inside each other. Move one of them first.');
    end = { way: unit(sub(to, middle)), far };
  }
  const { way, far } = end;
  // A bit too long and then cut off by both of them: so it fits round ends too
  const rough = cut(cad, cut(cad, bar(way, far + thick / 2, thick), core.shape), item.shape);
  const pieces = m.solidsOf(rough);
  const last = add(middle, way, far - Math.min(0.05, far / 4));
  const shape = pieces.map((piece) => [piece, closest(m, last, piece).distance]).sort((a, b) => a[1] - b[1])[0]?.[0];
  if (!shape || !(volume(m, shape) > SOLID)) throw new ModelError('There is no room for a rod between them.');

  const others = m.parts.filter((p) => p !== core && p !== item);
  const inWay = (room) => others.filter((p) => volume(m, overlap(cad, p.shape, room)) > SOLID);
  const hard = (p) => p.real || p.magnet;
  for (const share of travel && !end.along ? SHARES : [1]) {
    const room = travel && !end.along ? slot(m, { middle, way, far, axis, range: travel.range.map((v) => v * share), wide: thick + 2 * AIR }) : bar(way, far, thick + 2 * AIR);
    const met = inWay(room);
    const block = met.find(hard);
    if (block && share !== SHARES.at(-1) && travel && !end.along) continue;
    if (block) throw new ModelError(`The rod would go through “${block.name}”. Make it thinner, put the item somewhere else, or choose “No rod”.`);
    return { shape, cuts: met.map((p) => [p, room]) };
  }
  return null;
}

/** What a rod sweeps that goes sideways out of a sliding core. */
function slot(m, { middle, way, far, axis, range, wide }) {
  const normal = unit(cross(way, axis));
  const y = cross(normal, way);
  const [slant, up] = [dot(axis, way), dot(axis, y)]; // a rod that is not quite square to the axis
  const points = [[0, range[0], -1], [far, range[0], -1], [far, range[1], 1], [0, range[1], 1]].map(([x, t, side]) => [x + t * slant, t * up + (side * wide) / 2 * Math.sign(up || 1)]);
  return m.sketch({ kind: 'outline', points }, { origin: add(middle, normal, -wide / 2), x: way, normal }).extrude(wide);
}

const volume = (m, shape) => m.solidsOf(shape).reduce((sum, s) => sum + Math.abs(m.cad.measureVolume(s)), 0);

/** The point of a shape that is closest to this one: { to, distance }. */
function closest(m, point, shape) {
  const dot_ = m.cad.makeVertex(point);
  const answer = m.between(dot_, shape);
  return { to: answer.to, distance: answer.distance };
}
