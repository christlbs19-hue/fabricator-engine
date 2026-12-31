// electronics.js — which electronics a machine still needs, and where they can go.
// The kinds are the same that "Make the circuit" uses on the Machine page (machine/makeCircuit.js).
// No screen here, so tests can run it.

import { partOf, sizeOf } from '../library/catalogue.js';
import { limitsOfAll } from '../library/solids.js';
import { goalFrame, putOn, spotOf } from '../library/place.js';
import { ridersOf } from './riders.js';
import { add, toFrame } from './vec.js';

const STEP = 2; // mm: how finely we look for a free spot
const AIR = 2;  // mm between two parts, for fingers and wires
const CLEAR = 3; // mm above the lowest point of the machine, so nothing drags over the floor
// The same voltage in other sizes: the first that fits is taken.
const HIGH = [['battery-6s']];  // for motors of 24 V
const MIDDLE = [['battery-4s']];
const STRONG = [['battery-3s'], ['battery-18650', 'battery-18650', 'battery-18650'], ['battery-lipo-500', 'battery-lipo-500', 'battery-lipo-500']];
const NORMAL = [['battery-2s'], ['battery-18650', 'battery-18650'], ['battery-4aa'], ['battery-lipo-500', 'battery-lipo-500']];

const times = (id, n) => Array.from({ length: Math.max(0, n) }, () => id);

/**
 * real: the library ids of all real parts on the machine. Returns { parts: [ids], batteries: [[ids], …] }
 * (batteries: any one of these lists), or null if nothing drives it or nothing is missing.
 */
export function electronicsFor(real) {
  const cards = real.map(partOf);
  const count = (test) => cards.filter(test).length;
  const has = (id) => real.filter((r) => r === id).length;
  const motors = cards.filter((c) => c.circuit === 'motor' && c.motor);
  const [servos, steppers, coils] = ['servo', 'stepper', 'solenoid'].map((kind) => count((c) => c.circuit === kind));
  const own = cards.filter((c) => c.circuit === 'brushless');
  const windings = count((c) => c.circuit === 'coil');
  if (!motors.length && !own.length && !servos && !steppers && !coils && !windings) return null;
  const huge = motors.filter((c) => c.motor.stallAmps > 3.6).length;
  const big = motors.filter((c) => c.motor.stallAmps > 2.5).length - huge;
  const wants = Math.max(0, ...[...motors, ...own].map((c) => c.motor.volts), ...cards.filter((c) => ['servo', 'stepper'].includes(c.circuit) && c.motor?.volts > 7.2).map((c) => c.motor.volts));
  const strong = wants > 7 || steppers > 0 || coils > 0;
  const parts = [
    ...times('driver-l298n', Math.ceil((motors.length - big - huge) / 2) - has('driver-l298n')),
    ...times('driver-drv8871', big + coils + (strong ? windings : 0) - has('driver-drv8871')),
    ...times('driver-drv8833', (strong ? 0 : Math.ceil(windings / 2)) - has('driver-drv8833')),
    ...times('driver-bts7960', huge - has('driver-bts7960')),
    ...times('driver-a4988', steppers - has('driver-a4988')),
    ...times('servo-board', (servos > 4 ? 1 : 0) - has('servo-board')),
    ...times('pico', 1 - has('pico')),
    ...times('converter-lm2596', 1 + Math.ceil(servos / 4) - has('converter-lm2596')),
  ];
  const batteries = cards.some((c) => c.battery) ? [[]] : wants > 16 ? HIGH : wants > 13 ? MIDDLE : strong ? STRONG : NORMAL;
  return parts.length || batteries[0].length ? { parts, batteries } : null;
}

/** Is this point (in the face's own two directions) on the material of the face? Looked up in a table. */
function tableOf(face, { vertices, triangles }) {
  const frame = goalFrame({ point: face.centre, normal: face.normal });
  const [wide, high] = face.size.map((v) => Math.floor(v / STEP));
  const filled = new Uint8Array(wide * high);
  const corner = (n) => toFrame(frame, [0, 1, 2].map((i) => vertices[3 * n + i]));
  const middle = ([i, j]) => [(i + 0.5 - wide / 2) * STEP, (j + 0.5 - high / 2) * STEP];
  for (let t = face.start; t < face.start + face.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => corner(triangles[t + k]));
    const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    const turn = Math.sign(side(a, b, c));
    const [from, to] = [Math.min, Math.max].map((f) => [0, 1].map((i) => f(a[i], b[i], c[i]) / STEP + [wide, high][i] / 2));
    for (let i = Math.max(0, Math.floor(from[0])); i < Math.min(wide, to[0]); i++) {
      for (let j = Math.max(0, Math.floor(from[1])); j < Math.min(high, to[1]); j++) {
        const p = middle([i, j]);
        if ([[a, b], [b, c], [c, a]].every(([q, r]) => side(q, r, p) * turn >= -1e-6)) filled[j * wide + i] = 1;
      }
    }
  }
  const covered = (x0, x1, y0, y1) => {
    const [i0, i1] = [x0, x1].map((x) => Math.floor(x / STEP + wide / 2));
    const [j0, j1] = [y0, y1].map((y) => Math.floor(y / STEP + high / 2));
    if (i0 < 0 || j0 < 0 || i1 >= wide || j1 >= high) return false;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!filled[j * wide + i]) return false;
    return true;
  };
  return { frame, covered };
}

const boxOf = (card, place) => {
  const { min, max } = limitsOfAll(card.solid);
  const corners = Array.from({ length: 8 }, (_, n) => spotOf(place, [0, 1, 2].map((k) => ((n >> k) & 1 ? max : min)[k])));
  return { min: [0, 1, 2].map((i) => Math.min(...corners.map((c) => c[i]))), max: [0, 1, 2].map((i) => Math.max(...corners.map((c) => c[i]))) };
};
const meet = (a, b) => [0, 1, 2].every((i) => a.min[i] < b.max[i] + AIR && b.min[i] < a.max[i] + AIR);

/** All flat, level places on own parts, the largest first; tops before undersides. */
function shelvesOf(parts) {
  // An arm on a servo moves: the electronics belong on what carries the servo.
  const moves = new Set(ridersOf(parts, [...parts].filter(([, { picture: { real } }]) => real && partOf(real).moves).map(([id]) => id)));
  return [...parts].filter(([id, p]) => !p.picture.real && !p.of && !moves.has(id)).flatMap(([id, { picture }]) => picture.faces
    .filter((f) => f.kind === 'flat' && Math.abs(f.normal[2]) > 0.99 && Math.min(...f.size) >= 10)
    .map((face) => ({ id, face, picture })))
    .sort((a, b) => Number(a.face.normal[2] < 0) - Number(b.face.normal[2] < 0) || b.face.size[0] * b.face.size[1] - a.face.size[0] * a.face.size[1]);
}

/** Look for a free spot for one part: { real, place, on }, or null. */
function spotFor(id, shelves, taken, own, floor, fromMiddle) {
  const card = partOf(id);
  const put = card.puts.find((p) => p.name === 'Flat' || p.name === 'Lying') ?? card.puts[0];
  for (const { id: on, face, table } of shelves) {
    const goal = { point: face.centre, normal: face.normal };
    // Another own part may stand on this one, or hang below it.
    const inWay = [...taken, ...own.filter((p) => p.id !== on)];
    let best = null;
    for (const turn of [0, 90]) {
      const start = putOn(put, goal, { turn });
      const box = boxOf(card, start);
      const flat = [box.min, box.max].map((p) => toFrame(table.frame, p));
      const [x0, x1, y0, y1] = [0, 1].flatMap((i) => [Math.min(flat[0][i], flat[1][i]), Math.max(flat[0][i], flat[1][i])]);
      for (let x = -face.size[0] / 2 - x0 + 1; x + x1 <= face.size[0] / 2 - 1; x += STEP) {
        for (let y = -face.size[1] / 2 - y0 + 1; y + y1 <= face.size[1] / 2 - 1; y += STEP) {
          const away = Math.hypot(x + (x0 + x1) / 2, y + (y0 + y1) / 2) * (fromMiddle ? 1 : -1);
          if (best && away >= best.away) continue;
          if (!table.covered(x + x0, x + x1, y + y0, y + y1)) continue;
          const by = add(table.frame.x.map((v) => v * x), table.frame.y, y);
          const moved = { min: add(box.min, by), max: add(box.max, by) };
          if (moved.min[2] < floor || inWay.some((b) => meet(moved, b))) continue;
          best = { away, place: { ...start, at: add(start.at, by) }, box: moved };
        }
      }
    }
    if (best) return { real: id, on, place: best.place, box: best.box };
  }
  return null;
}

/**
 * parts: Map id → { picture } of the whole model. needed: from electronicsFor().
 * Returns { list: [{ real, place, on }], left: [ids that fit nowhere] }.
 */
export function placeElectronics(parts, { parts: ids, batteries }) {
  const shelves = shelvesOf(parts).map((s) => ({ ...s, table: tableOf(s.face, s.picture) }));
  const boxes = [...parts].map(([id, { picture: { real, min, max } }]) => ({ id, real, min, max }));
  const floor = Math.min(...boxes.map((b) => b.min[2])) + CLEAR;
  const [others, own] = [boxes.filter((b) => b.real), boxes.filter((b) => !b.real)];
  let best = null;
  for (const battery of batteries) {
    for (const fromMiddle of [true, false]) {
      const all = [...battery, ...ids].sort((a, b) => area(b) - area(a));
      const taken = [...others];
      const list = [];
      const left = [];
      for (const id of all) {
        const found = spotFor(id, shelves, taken, own, floor, fromMiddle);
        if (!found) { left.push(id); continue; }
        const { box, ...rest } = found;
        taken.push(box);
        list.push(rest);
      }
      if (!best || left.length < best.left.length) best = { list, left };
      if (!left.length) return best;
    }
  }
  return best;
}

const area = (id) => { const [x, y] = sizeOf(partOf(id)); return x * y; };
