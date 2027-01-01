// lid.js — "Close it": a lid that fits an opening, with what is inside left where it is.
//
// Here is only what the page needs to know first: which opening is meant, and how much room there is under
// the lid. The making is do_lid() in modeler.js. The lid stays a part of its own, because in reality you
// have to put the component in before you close it. It is attached, so it goes along and stays on.

import { LEAST } from '../library/warnings.js';
import { least, sized } from './range.js';
import { add, dot, flatFrame, fromFrame, sub, toFrame } from './vec.js';

const AIR = 0.2;      // mm between the lip and the wall, so that a printed one goes in
const SHORTEST = 0.3; // mm: a shorter lip holds nothing

const numbers = (list, from, count) => Array.from({ length: count }, (_, n) => [...list.slice(3 * (from + n), 3 * (from + n) + 3)]);

/** One rim of an opening: its place and size along the two directions of the face. */
function loopOf(picture, face, ids) {
  const frame = flatFrame(face.centre, face.normal);
  const points = picture.edges.filter((e) => ids.includes(e.id)).flatMap((e) => numbers(picture.lines, e.start, e.count)).map((p) => toFrame(frame, p));
  if (!points.length) return null;
  const [min, max] = [Math.min, Math.max].map((f) => [0, 1].map((i) => f(...points.map((p) => p[i]))));
  return { frame, min, max, area: (max[0] - min[0]) * (max[1] - min[1]) };
}

const holds = ({ frame, min, max }, point) => toFrame(frame, point).slice(0, 2).every((v, i) => v > min[i] - 0.01 && v < max[i] + 0.01);

/**
 * The opening you mean when you tap a face or an edge: the flat face around it, its rim, or its bottom.
 * Gives { face: the one around it, edge: one of its rim, loop }, or null if there is none.
 */
export function openingAt(picture, { face: faceId = null, edges = [] } = {}) {
  if (!picture || picture.real) return null;
  const flat = picture.faces.filter((f) => f.kind === 'flat' && f.openings?.length);
  const all = (faces) => faces.flatMap((face) => face.openings.map((ids) => ({ face, edge: ids[0], ids, loop: loopOf(picture, face, ids) }))).filter((o) => o.loop);
  const largest = (list) => list.sort((a, b) => b.loop.area - a.loop.area)[0] ?? null;
  if (edges.length === 1) return largest(all(flat).filter((o) => o.ids.includes(edges[0])));
  const face = picture.faces.find((f) => f.id === faceId);
  if (face?.kind !== 'flat') return null;
  const own = largest(all(flat.filter((f) => f === face)));
  if (own) return own;
  // The bottom of a pocket: the nearest rim above it
  const above = (o) => dot(sub(o.face.centre, face.centre), face.normal);
  return all(flat.filter((f) => dot(f.normal, face.normal) > 0.9999)).filter((o) => above(o) > 0.01 && holds(o.loop, face.centre)).sort((a, b) => above(a) - above(b))[0] ?? null;
}

/** How high other things reach inside the opening, in mm above its rim (below 0: under it). others: pictures. */
export function highestIn({ face, loop }, others) {
  let top = -Infinity;
  for (const { vertices } of others) {
    let [low, high] = [Infinity, -Infinity];
    const [from, to] = [[Infinity, Infinity], [-Infinity, -Infinity]];
    for (const p of numbers(vertices, 0, vertices.length / 3)) {
      const up = dot(sub(p, face.centre), face.normal);
      const at = toFrame(loop.frame, p);
      [low, high] = [Math.min(low, up), Math.max(high, up)];
      for (const i of [0, 1]) [from[i], to[i]] = [Math.min(from[i], at[i]), Math.max(to[i], at[i])];
    }
    // What lies next to the opening, or wholly above it, isn't in it
    if (low > -0.01 || [0, 1].some((i) => to[i] < loop.min[i] + 0.01 || from[i] > loop.max[i] - 0.01)) continue;
    top = Math.max(top, high);
  }
  return top;
}

const tidy = (v) => Math.floor(v * 10 + 1e-6) / 10;

/** opening: from openingAt(). others: pictures of all other parts. */
export function lidTool(part, opening, others) {
  const { face, edge, loop } = opening;
  const wide = Math.min(loop.max[0] - loop.min[0], loop.max[1] - loop.min[1]);
  const top = highestIn(opening, others);
  const room = top === -Infinity ? Infinity : -top - AIR;
  const most = tidy(Math.min(Math.max(2, sized(2)), wide / 4));
  const lip = tidy(Math.min(most, room));
  const middle = fromFrame(loop.frame, [0, 1].map((i) => (loop.min[i] + loop.max[i]) / 2));
  const small = loop.area < 0.4 * face.size[0] * face.size[1];
  return {
    title: 'Close it',
    hidesChoice: true,
    values: {
      cover: small ? 'opening' : 'whole', fit: lip >= SHORTEST ? 'lip' : 'flat',
      thickness: Math.max(0.8, Math.min(Math.max(2, sized(2)), tidy(wide / 8))), edge: Math.max(1, Math.min(Math.max(3, sized(3)), tidy(wide / 6))), lip: Math.max(SHORTEST, lip), air: AIR,
    },
    get note() {
      return `A lid of its own, attached to this part: what is inside stays there. ${this.values.fit === 'lip' ? 'Its lip reaches into the opening, so it can’t slide off.' : 'Flat, so glue or screw it on.'}`;
    },
    choices: [
      { key: 'cover', label: 'How large', options: [['whole', 'The whole side'], ['opening', 'Only the opening']] },
      { key: 'fit', label: 'Underneath', options: [['lip', 'With a lip'], ['flat', 'Flat']] },
    ],
    get fields() {
      const { cover, fit } = this.values;
      return [
        { key: 'thickness', label: 'Thickness', min: LEAST },
        ...(cover === 'opening' ? [{ key: 'edge', label: 'Edge around the opening', min: LEAST }] : []),
        ...(fit === 'lip' ? [{ key: 'lip', label: 'Length of the lip', min: LEAST }, { key: 'air', label: 'Air around the lip', min: 0 }] : []),
      ];
    },
    get warnings() {
      const { fit, lip: long, thickness } = this.values;
      const list = [];
      if (top > 0.01) list.push(`Something in it sticks out by ${Number(top.toFixed(1))} mm, through this lid. Make the walls higher, or, if it should stick out, tap it afterwards and press “Make room”.`);
      else if (fit === 'lip' && long > room + AIR + 1e-6) list.push(`There is only ${Number((-top).toFixed(1))} mm above what is inside: this lip runs into it.`);
      else if (fit === 'flat' && lip < SHORTEST) list.push('What is inside comes up too high for a lip, so this lid is flat.');
      if (thickness < 0.8) list.push('Thinner than 0.8 mm a printed lid bends easily.');
      return list;
    },
    arrows() {
      return [{ at: () => add(middle, face.normal, this.values.thickness), direction: face.normal, value: () => this.values.thickness, onDrag: (mm) => ({ thickness: Math.max(least(0.1), mm) }) }];
    },
    sizes() { return [{ label: 'Thickness', value: () => this.values.thickness, set: (v) => ({ thickness: v }), min: LEAST, arrow: 0 }]; },
    step() {
      const { cover, fit, thickness, edge: border, lip: long, air } = this.values;
      return { type: 'lid', part, face: face.id, edge, thickness, border: cover === 'opening' ? border : null, lip: fit === 'lip' ? long : 0, air };
    },
  };
}
