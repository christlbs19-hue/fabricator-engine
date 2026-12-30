// nets.js — finds out which pins are connected to each other.
//
// A circuit is { name, parts: [{ id: 'R1', type, x, y, turn, values, broken }],
//                wires: [{ a: 'R1.1', b: 'BT1.+' }] }.
// All pins that are joined by wires form one "net": they always have the same voltage.

import { PARTS } from './parts.js';

export const pinId = (part, pin) => `${part.id}.${pin}`;
export const splitPin = (id) => { const i = id.indexOf('.'); return [id.slice(0, i), id.slice(i + 1)]; };
export const pinsOf = (part) => PARTS[part.type].pins.map((pin) => pinId(part, pin));

/** Parts that can be the 0 V of the circuit, best first. */
const ZERO = ['ground', 'battery', 'supply', 'pico', 'signal'];

/**
 * Returns { of: Map pin → net number, list: [{ pins }], zero: number of the 0 V net or -1,
 * loose: pins without a wire }.
 */
export function findNets({ parts, wires }) {
  const parent = new Map();
  const root = (p) => {
    let r = p;
    while (parent.get(r) !== r) r = parent.get(r);
    parent.set(p, r);
    return r;
  };
  for (const part of parts) for (const pin of pinsOf(part)) parent.set(pin, pin);
  const join = (a, b) => { if (parent.has(a) && parent.has(b)) parent.set(root(a), root(b)); };
  for (const { a, b } of wires) join(a, b);
  const grounds = parts.filter((p) => p.type === 'ground').map((p) => pinsOf(p)[0]);
  grounds.slice(1).forEach((g) => join(grounds[0], g));

  const numbers = new Map();
  const of = new Map();
  const list = [];
  for (const pin of parent.keys()) {
    const r = root(pin);
    if (!numbers.has(r)) { numbers.set(r, list.length); list.push({ pins: [] }); }
    of.set(pin, numbers.get(r));
    list[numbers.get(r)].pins.push(pin);
  }
  const wired = new Set(wires.flatMap(({ a, b }) => [a, b]));
  const first = ZERO.flatMap((type) => parts.filter((p) => p.type === type))[0];
  const zero = first ? of.get(pinsOf(first).at(-1)) : -1;
  return { of, list, zero, loose: [...parent.keys()].filter((p) => !wired.has(p)) };
}

/** A free name for a new part: R1, R2 … */
export function freeName(parts, letter) {
  const used = new Set(parts.map((p) => p.id));
  let n = 1;
  while (used.has(letter + n)) n++;
  return letter + n;
}
