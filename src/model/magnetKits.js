// magnetKits.js — "Make an actuator" without a motor: coil A, coil B, and between them C, a magnet or
// a piece of iron. With a holder, springs if you like, and something that makes use of the shaking.
//
// Two layouts, because the two are pulled in different ways:
//   magnet: it sits in a room between the coils. Close to a coil it is pulled and pushed hardest.
//   iron:   a longer rod that reaches into both coils. There it is pulled many times harder than from
//           outside. Caps on the ends stop it before it lies in the middle of a coil, where nothing pulls.
//
// Everything lies along x: coil A first, then the middle, then coil B, then what comes out.
// Sideways (towards −y) come one after the other: push rod, link, crank or lever, wall, output.
// All in mm.

import { partOf } from '../library/catalogue.js';
import { coated } from '../library/magnetics.js';
import { FRONT } from './builder.js';
import { ModelError } from './modeler.js';

const SIDE = { origin: [0, 0, 0], x: [0, 1, 0], y: [0, 0, 1], normal: [1, 0, 0] }; // looks along the drive
const BASE = 2;     // thickness of the base plate
const LOOSE = 0.4;  // C is so much smaller than its tube, and a hole that turns so much larger than its pin
const GAP = 0.3;    // between things that move past each other
const SHAFT = 2;    // what comes out, in ball bearings 682
const SEAT = { d: 5, deep: 1.5 };
const LINK = 1.5;   // thickness of the link
const CLICK = { d: 10, teeth: 30, wide: 2 };
const click = `ratchet-${CLICK.d}x${SHAFT}x${CLICK.teeth}x${CLICK.wide}`;

/** Sizes that work for each kind, tried out in the simulation: what to start with. */
export const GOOD = {
  magnet: { none: { d: 4, turns: 200, wire: 0.1, gap: 2 }, steps: { d: 4, turns: 200, wire: 0.1, gap: 2 }, crank: { d: 8, turns: 300, wire: 0.2, gap: 3 } },
  iron: { none: { d: 4, turns: 600, wire: 0.15, gap: 2 }, steps: { d: 6, turns: 900, wire: 0.2, gap: 1.5 }, crank: { d: 10, turns: 800, wire: 0.3, gap: 2.5 } },
};
export const goodFor = ({ middle, out }) => ({ ...(GOOD[middle][out] ?? GOOD[middle].none), core: false, springs: false });

export const OUTPUTS = [['none', 'Only shaking'], ['rod', 'A rod that pushes'], ['crank', 'Turning, with a crank'], ['steps', 'Turning in steps']];

const along = (x, z) => ({ at: [x, 0, z], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] });
const against = (x, z) => ({ at: [x, 0, z], x: [0, 1, 0], y: [0, 0, -1], z: [-1, 0, 0] });
/** A pin or shaft that starts at y and goes sideways, away from you. */
const sideways = (x, y, z) => ({ at: [x, y, z], x: [1, 0, 0], y: [0, 0, 1], z: [0, -1, 0] });

/** Two round ends joined by straight sides, as an outline. */
function bone([ax, az], ra, [bx, bz], rb) {
  const far = Math.hypot(bx - ax, bz - az);
  const way = Math.atan2(bz - az, bx - ax);
  const lean = Math.acos((ra - rb) / far);
  const arc = (x, z, r, from, to) => Array.from({ length: 13 }, (_, i) => { const a = from + ((to - from) * i) / 12; return [x + r * Math.cos(a), z + r * Math.sin(a)]; });
  return [...arc(bx, bz, rb, way - lean, way + lean), ...arc(ax, az, ra, way + lean, way + 2 * Math.PI - lean)];
}

/** The sizes that follow from what was chosen. */
export function magnetSizes({ middle, d, turns, wire, gap, core, out, springs }) {
  const bar = Math.max(1.2, 0.3 * d); // the push rod is square
  const rod = out !== 'none';
  const spring = springs ? Number((d - 0.4).toFixed(1)) : 0;
  if (middle === 'iron') {
    const [hole, length] = [Number((d + 2 * LOOSE).toFixed(1)), Math.round(Math.max(1.5 * d, 2 * gap + 1))];
    const coil = `coil-${hole}x${length}x${turns}x${wire}x0`;
    const card = partOf(coil);
    if (!card) throw new ModelError('This coil can’t be wound. Take fewer turns or thinner wire.');
    const bore = rod ? bar * Math.SQRT2 + 0.8 : 1; // through the cap; also lets the air out
    if (bore > d - 1) throw new ModelError('C is too small for a rod. Make it 4 mm or more.');
    const room = 2; // the wall between the coils, which guides C
    const long = length + room;
    return { bar, long, length, coil, wide: card.round.d, room, piece: `iron-${d}x${long}x0`, spring, from: length / 2, cap: 1.6, bore, stop: length / 2 - gap, stopWide: hole - 0.4 };
  }
  const hole = Number((rod ? bar * Math.SQRT2 + 0.8 : Math.max(0.2, 0.4 * d)).toFixed(1));
  const long = d;
  if (rod && core) throw new ModelError('With an iron core there is no way out for the rod. Take the core out, or choose “Only shaking”.');
  if (hole > d - 0.6) throw new ModelError('C is too small for a rod. Make it 4 mm or more.');
  // As short as they can be with enough layers to be wider than C: near is strong
  const thick = coated(wire);
  const layers = Math.ceil((d + LOOSE + 0.4 - hole) / 2 / thick);
  const length = Math.ceil(Math.max(1.5, Math.ceil(turns / layers) * thick + 0.02) * 10) / 10;
  const coil = `coil-${hole}x${length}x${turns}x${wire}x${core ? 1 : 0}`;
  const card = partOf(coil);
  if (!card) throw new ModelError('This coil can’t be wound. Take fewer turns or thinner wire.');
  if (card.round.d < d + LOOSE + 0.1) throw new ModelError('These coils are narrower than C, so C can’t be put in. More turns, or thicker wire.');
  return { bar, hole, long, length, coil, wide: card.round.d, room: long + 2 * gap, piece: `magnet-${d}x${long}x0x42x0`, spring, from: length + gap, cap: 0, stop: length };
}

/** Builds it in an empty modeler. Gives { notes, teeth, facts }, like the others. */
export function magnetKit(b, values) {
  const { d, gap, out, springs, tempo } = values;
  const s = magnetSizes(values);
  const wall = Math.max(1.2, 0.2 * d);
  const half = Math.max(s.wide, d + LOOSE) / 2 + 0.1 + wall;
  const pin = Number(Math.max(1, 0.2 * d).toFixed(1));
  const eye = pin / 2 + 1.2;
  const reach = out === 'crank' ? Number(((gap - 0.3) * 0.88).toFixed(2)) : 0; // of the crank
  if (out === 'crank' && reach < 0.8) throw new ModelError('For a crank C has to move further. Make the gap 1.5 mm or more.');
  const disc = Math.max(5, reach + eye + 0.5);
  const high = BASE + Math.max(half, out === 'crank' ? disc + 0.6 : 0); // the middle line
  const end = 2 * s.length + s.room;

  // ---- The drive itself ----
  const width = Math.max(2 * half + 10, 16);
  const holder = b.plate(0, 0, end, { frame: SIDE, outline: [[-half, BASE], [half, BASE], [half, high + half], [-half, high + half]] });
  const at = (x) => ({ ...SIDE, origin: [x, 0, high] });
  b.drill(holder, [[0, 0, d + LOOSE]], at(end));
  b.drill(holder, [[0, 0, s.wide + 0.2]], at(end), s.length);
  b.drill(holder, [[0, 0, s.wide + 0.2]], { origin: [0, 0, high], x: [0, -1, 0], y: [0, 0, 1], normal: [-1, 0, 0] }, s.length);
  // Windows on top, to see the coils and C. Narrower than C and with rims between them, so C stays in its tube
  const windows = [[1.5, s.length - 0.8], [s.length + 0.6, s.length + s.room - 0.6], [end - s.length + 0.8, end - 1.5]].filter(([from, to]) => to - from > 1);
  if (windows.length) {
    b.m.commit({ type: 'extrude', part: holder, frame: { origin: [0, 0, high + half], x: [1, 0, 0], y: [0, 1, 0], normal: [0, 0, 1] }, distance: -half,
      shapes: windows.map(([from, to]) => ({ kind: 'rectangle', x: (from + to) / 2, y: 0, width: to - from, height: 0.6 * d, angle: 0 })) });
  }
  b.name(holder, 'Holder');
  b.name(b.real(s.coil, along(0, high)), 'Coil A');
  b.name(b.real(s.coil, against(end, high)), 'Coil B');
  const { from } = s;
  if (s.cap) for (const [x, normal, side] of [[0, 1, 'A'], [end, -1, 'B']]) {
    // Outside a plate, and on it a tube that reaches into the coil
    const frame = { origin: [x - normal * s.cap, 0, high], x: [0, normal, 0], y: [0, 0, 1], normal: [normal, 0, 0] };
    const cap = b.plate(0, 0, s.cap, { frame, outline: [[-half, -half], [half, -half], [half, half], [-half, half]] });
    if (s.stop > 0.05) b.m.commit({ type: 'extrude', part: cap, frame: { ...frame, origin: [x, 0, high] }, shapes: [{ kind: 'circle', x: 0, y: 0, diameter: s.stopWide }], distance: s.stop });
    b.drill(cap, [[0, 0, s.bore]], { ...frame, origin: [x + normal * Math.max(0, s.stop), 0, high] });
    b.name(cap, `Cap ${side}`);
  }
  b.name(b.real(s.piece, along(from, high)), values.middle === 'iron' ? 'C, iron' : 'C, magnet');
  if (springs) {
    const grams = partOf(s.piece).mass * 1.15; // with what hangs on it, about
    const strength = Number((((grams / 1000) * (2 * Math.PI * tempo) ** 2) / 1000 / 2).toPrecision(2));
    const id = `spring-${s.spring}x${gap}x${strength}`;
    if (s.spring - 0.3 < (s.bore ?? s.hole) || !partOf(id)) throw new ModelError('No spring fits here. Make the gap larger, or let it swing slower.');
    b.real(id, along(s.stop, high));
    b.real(id, along(from + s.long, high));
  }
  const notes = [s.cap ? 'Glue the coils into the holder, and the caps onto its ends.' : 'Glue the coils into the holder.'];
  const left = s.cap + 4;
  const plate = (right, sides = 0) => b.name(b.plate(right + left, width + sides, BASE, { at: [(right - left) / 2, -sides / 2, 0], holes: [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([i, k]) => [i * ((right + left) / 2 - 2.5), k * ((width + sides) / 2 - 2.5), 2.4]) }), 'Base plate');
  if (out === 'none') { plate(end + s.cap + 4); return { notes, teeth: null }; }

  // ---- The rod out of coil B, with an eye at its end ----
  const start = from + s.long;
  const x = end + s.cap + gap + eye + 1;
  const bar = s.bar / 2;
  const tail = bone([x - 0.01, high], eye, [x, high], eye - 0.005).filter(([px, pz]) => px > x - eye * 0.7 || Math.abs(pz - high) > bar);
  const round = tail.filter(([px, pz]) => px > x - Math.sqrt(eye ** 2 - bar ** 2) + 1e-6 || Math.abs(pz - high) > bar + 1e-6).sort((p, q) => Math.atan2(p[1] - high, p[0] - x) - Math.atan2(q[1] - high, q[0] - x));
  const rod = b.plate(0, 0, s.bar, { frame: FRONT, at: [0, bar, 0], outline: [[start, high - bar], [x - Math.sqrt(eye ** 2 - bar ** 2), high - bar], ...round, [x - Math.sqrt(eye ** 2 - bar ** 2), high + bar], [start, high + bar]] });
  b.name(rod, 'Push rod');
  b.drill(rod, [[x, high, pin]], { ...FRONT, origin: [0, -bar, 0] });
  notes.push(s.cap ? 'Glue the push rod to C before cap B goes on.' : 'Glue the push rod to C, through the hole of coil B.');
  if (out === 'rod') { plate(end + s.cap + 4); return { notes, teeth: null }; }

  // ---- The link ----
  const long = Math.max(8, 4 * reach);
  const near = -bar - GAP; // where the link starts, sideways
  const behind = near - LINK - GAP; // and where crank or lever starts
  const [ox, oz] = out === 'crank' ? [x + Math.sqrt(long ** 2 - reach ** 2), high] : [x + long, high + CLICK.d / 2 + eye + 1.8];
  const [px, pz] = out === 'crank' ? [ox, high + reach] : [ox, high];
  const link = b.plate(0, 0, LINK, { frame: FRONT, at: [0, near, 0], outline: bone([x, high], eye, [px, pz], eye) });
  b.drill(link, [[x, high, pin + LOOSE], [px, pz, pin + LOOSE]], { ...FRONT, origin: [0, near - LINK, 0] });
  b.name(link, 'Link');
  b.name(b.real(`shaft-${pin}x${Number((s.bar + GAP + LINK).toFixed(2))}`, sideways(x, bar, high)), 'Pin 1');

  // ---- Crank, or a lever with a ratchet in it ----
  const deep = out === 'crank' ? 4 : CLICK.wide;
  const face = { ...FRONT, origin: [0, behind - deep, 0] };
  const back = { origin: [0, behind, 0], x: [-1, 0, 0], y: [0, 0, 1], normal: [0, 1, 0] };
  let inside = behind - 2; // where the shaft starts
  if (out === 'crank') {
    const wheel = b.round(2 * disc, deep, [ox, behind, oz], FRONT);
    b.drill(wheel, [[ox, oz, SHAFT]], face, 2);
    b.drill(wheel, [[-px, pz, pin]], back, 1.8);
    b.name(wheel, 'Crank');
    b.name(b.real(`shaft-${pin}x${Number((LINK + GAP + 1.8).toFixed(2))}`, sideways(px, near, pz)), 'Pin 2');
  } else {
    const lever = b.plate(0, 0, deep, { frame: FRONT, at: [0, behind, 0], outline: bone([ox, oz], CLICK.d / 2 + 1.5, [px, pz], eye) });
    b.drill(lever, [[ox, oz, CLICK.d], [px, pz, pin]], face);
    b.name(lever, 'Lever');
    b.name(b.real(`shaft-${pin}x${Number((LINK + GAP + deep).toFixed(2))}`, sideways(px, near, pz)), 'Pin 2');
    b.name(b.real(click, sideways(ox, behind, oz)), 'Ratchet that pushes');
    inside = behind + 0.2;
  }

  // ---- The wall that carries the shaft ----
  const front = behind - deep - 0.5;
  const thick = 4.5;
  const rim = CLICK.d / 2 + 2;
  const post = b.plate(0, 0, thick, { frame: FRONT, at: [0, front, 0], outline: [[ox - rim, BASE], [ox + rim, BASE], [ox + rim, oz + rim], [ox - rim, oz + rim]] });
  const rear = { ...FRONT, origin: [0, front - thick, 0] };
  b.drill(post, [[ox, oz, SHAFT + 1.5]], rear);
  b.drill(post, [[-ox, oz, SEAT.d]], { ...back, origin: [0, front, 0] }, SEAT.deep);
  b.drill(post, [[ox, oz, CLICK.d]], rear, CLICK.wide);
  b.name(post, 'Wall');
  b.real('bearing-682', sideways(ox, front, oz));
  // WHY a ratchet for the crank too: one coil pair can't choose a direction, it would start either way
  b.name(b.real(click, sideways(ox, front - thick + CLICK.wide, oz)), 'Ratchet that holds');
  const tip = front - thick - 6;
  b.name(b.real(`shaft-${SHAFT}x${Number((inside - tip).toFixed(2))}`, sideways(ox, inside, oz)), 'Shaft');
  b.name(b.round(12, 2, [ox, front - thick - 1, oz], FRONT, [[0, 0, SHAFT], [4, 0, 2], [-4, 0, 2]]), 'Output disc');
  const right = ox + Math.max(rim, disc) + 1;
  const sides = 2 * Math.max(0, -(front - thick) + 1 - width / 2);
  plate(right, sides);
  notes.push('Glue the holder and the wall onto the base plate.', out === 'crank' ? 'Start slowly: about 10 times per second. Once it turns, you can go faster.' : 'The ratchets have fine teeth: print them slowly.');
  const step = 360 / CLICK.teeth;
  const swing = (2 * Math.asin(Math.min(1, gap / (oz - high))) * 180) / Math.PI;
  const facts = out === 'crank' ? [['One round of the coils', 'one turn of the shaft']] : [['One round of the coils', `about ${step * Math.max(1, Math.floor(swing / step))}°, in clicks of ${step}°`]];
  return { notes, teeth: null, facts };
}
