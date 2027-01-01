// mechanics.js — parts without a wire: wheels, bearings, gears, rails, shafts, screws.
//
// Many of these come in sizes. Then the size is in the id: "screw-m3x10", "bearing-608",
// "gear-20x1x6x5" (20 teeth, size 1, 6 mm wide, hole of 5 mm). partOf() in catalogue.js reads it.

import { gearOutline, pulleyOutline, rackOutline, ringOutline } from './gears.js';
import { ball, block, box, prism, ring, rod, upright } from './solids.js';
import { windingOf } from './springs.js';
import { staysPut, threadOf } from './threads.js';

const UP = [0, 0, 1];
const DOWN = [0, 0, -1];
const STEEL = '#b9bfc7';
const BRASS = '#d1b15a';
const WHITE = '#e9ecef';
const free = (by) => ({ by, from: 'freecad' });
const LIGHT = 'Weight is an estimate.';

export const MECHANICS = [
  {
    id: 'wheel-65', group: 'wheels', name: 'Wheel 65 mm', words: 'wheel tyre tire rubber yellow car drive', ...free('hasecilu'), about: 'The yellow wheel that fits on the TT motor.', mass: 38, unsure: LIGHT,
    solid: [upright(0, 0, 0, 65, 25.2), upright(0, 0, 25.2, 10, 3.9)], picture: [upright(0, 0, 0, 65, 25.2, { bore: 46 }), upright(0, 0, 0, 46, 14, { bore: 10 })],
    holes: [], bores: [{ at: [0, 0, 29.1], dir: UP, d: 5.4, length: 20 }], puts: [{ name: 'On a shaft', kind: 'axis', at: [0, 0, 29.1], dir: UP, gap: 0.6 }],
    grip: 0.9, roll: { d: 65, from: 1.2, length: 22.8 },
  },
  {
    id: 'wheel-small', group: 'wheels', name: 'Wheel 32 mm', words: 'wheel tyre tire rubber small n20 micro', from: 'own', about: 'Small wheel for a 3 mm shaft.', mass: 6, unsure: 'Common size, not one real product.',
    solid: [upright(0, 0, 0, 32, 7, { bore: 24, color: '#22262c' }), upright(0, 0, 0.5, 24, 6, { color: WHITE }), upright(0, 0, 6.5, 7, 3, { color: WHITE })],
    holes: [], bores: [{ at: [0, 0, 9.5], dir: UP, d: 3, length: 9.5 }], puts: [{ name: 'On a shaft', kind: 'axis', at: [0, 0, 9.5], dir: UP, gap: 0.5 }], grip: 0.9, roll: { d: 32, from: 0, length: 7 },
  },
  {
    id: 'caster-ball', group: 'wheels', name: 'Ball caster', words: 'caster ball third wheel support roll', from: 'own', about: 'A ball that rolls every way: the third wheel of a small car.', mass: 15, unsure: 'Common size, not one real product.',
    solid: [block([0, 0, 0], [40, 17, 2.5], WHITE), upright(0, 0, 2.5, 20, 8.5, { color: WHITE })], moves: { solid: [ball([0, 0, 14], 16, STEEL)], at: [0, 0, 14], axis: UP, ball: true },
    holes: [-15, 15].map((x) => ({ at: [x, 0, 2.5], dir: UP, d: 3.2, length: 2.5, screw: 3 })), puts: [{ name: 'Flat', at: [0, 0, 0], dir: DOWN }], grip: 0.15,
  },
  {
    id: 'pulley-gt2-20', group: 'gears', name: 'Belt pulley, smooth', words: 'pulley belt gt2 idler smooth 20', ...free('Márcio Pessoa'), about: 'Guides a belt. With a smooth ring, so the back of the belt runs on it.', mass: 5, unsure: LIGHT,
    solid: [upright(0, 0, 0.2, 18, 1), upright(0, 0, 1.2, 12.25, 6.4), upright(0, 0, 7.6, 18, 1)], holes: [], bores: [{ at: [0, 0, 0], dir: DOWN, d: 5, length: 8.75 }],
    puts: [{ name: 'On a shaft', kind: 'axis', at: [0, 0, 0], dir: DOWN, gap: 0.3 }], pulley: { d: 12.73, teeth: 20, smooth: true },
  },
  {
    id: 'pulley-gt2-16', group: 'gears', name: 'Belt pulley, 16 teeth', words: 'pulley belt gt2 timing 16 motor', ...free('Daniel Stauffer'), about: 'For a toothed belt with 2 mm between the teeth, on a 5 mm shaft.', mass: 6, unsure: LIGHT,
    solid: [upright(0, 0, 0, 13, 7.5), upright(0, 0, 7.5, 9.7, 6.3), upright(0, 0, 13.8, 13, 1.2)], holes: [], bores: [{ at: [0, 0, 0], dir: DOWN, d: 5, length: 15 }],
    puts: [{ name: 'On a shaft', kind: 'axis', at: [0, 0, 0], dir: DOWN, gap: 0.5 }], pulley: { d: 10.19, teeth: 16, from: 7.5, width: 6.3 },
  },
  {
    id: 'coupling-5-8', group: 'gears', name: 'Shaft coupling 5 to 8 mm', words: 'coupling shaft connector flexible 5 8', ...free('Daniel Stauffer'), about: 'Joins a motor shaft of 5 mm to a shaft of 8 mm.', mass: 32, unsure: LIGHT,
    solid: [upright(0, 0, 0.5, 25, 32.8)], holes: [], bores: [{ at: [0, 0, 0.5], dir: DOWN, d: 5, length: 16.4 }, { at: [0, 0, 33.3], dir: UP, d: 8, length: 16.4 }],
    puts: [{ name: '5 mm side', kind: 'axis', at: [0, 0, 0.5], dir: DOWN, gap: 1 }, { name: '8 mm side', kind: 'axis', at: [0, 0, 33.3], dir: UP, gap: 1 }],
  },
  {
    id: 'bearing-lm8uu', group: 'bearings', name: 'Sliding bearing LM8UU', words: 'linear bearing slide lm8uu rod 8 mm', ...free('obijuan'), about: 'Slides along a round rod of 8 mm with hardly any friction.', mass: 16,
    solid: [upright(0, 0, 0, 15, 24, { bore: 8 })], holes: [], bores: [{ at: [0, 0, 24], dir: UP, d: 8, length: 24 }],
    puts: [{ name: 'In a hole', kind: 'axis', at: [0, 0, 24], dir: UP }, { name: 'On a rod', kind: 'axis', at: [0, 0, 0], dir: DOWN, gap: 10 }], rides: { rod: 8 }, bearing: { static: 392, dynamic: 260 },
  },
  {
    id: 'rail-mgn12', group: 'bearings', name: 'Sliding rail 12 mm, 100 mm long', words: 'linear rail guide mgn12 slide', ...free('Adrian McEwen'), about: 'Exact, stiff rail. The carriage below runs on it.', mass: 65,
    solid: [block([0, 0, 0], [100, 12, 8])], holes: [35, 10, -15, -40].map((x) => ({ at: [x, 0, 3.5], dir: UP, d: 3.5, length: 3.5, screw: 3, sunk: { d: 6, length: 4.5 } })), puts: [{ name: 'Flat', at: [0, 0, 0], dir: DOWN }],
    guide: { type: 'mgn12', axis: [1, 0, 0], length: 100 },
  },
  {
    id: 'slide-mgn12', group: 'bearings', name: 'Carriage for the rail', words: 'linear carriage slide mgn12h block', ...free('Adrian McEwen'), about: 'Runs on the 12 mm rail. Screw your part on top.', mass: 54,
    solid: [box([-22.7, -13.5, 0], [22.7, -6.2, 10]), box([-22.7, 6.2, 0], [22.7, 13.5, 10]), box([-22.7, -6.2, 5.2], [22.7, 6.2, 10])],
    holes: [-10, 10].flatMap((x) => [-10, 10].map((y) => ({ at: [x, y, 10], dir: UP, d: 2.5, length: 3.5, screw: 3, tapped: true }))), puts: [{ name: 'On the rail', at: [0, 0, 5], dir: DOWN }, { name: 'Upside down', at: [0, 0, 10], dir: UP }],
    rides: { guide: 'mgn12' }, bearing: { static: 5880, dynamic: 3720 },
  },
  {
    id: 'horn-micro', group: 'gears', name: 'Arm for micro servos', words: 'servo horn arm micro sg90 mg90', from: 'own', about: 'Comes with every small servo. Screw or glue your part to it.', mass: 0.8, unsure: 'Common size: servo makers all differ a little.',
    solid: [upright(0, 0, 0, 7, 4, { color: WHITE }), prism([[0, -2.8], [16, -2], [17.4, -1.4], [18, 0], [17.4, 1.4], [16, 2], [0, 2.8]], 2.4, 1.6, { color: WHITE })],
    holes: [5, 8, 11, 14, 16].map((x) => ({ at: [x, 0, 4], dir: UP, d: 1, length: 1.6, screw: 1.6 })), bores: [{ at: [0, 0, 0], dir: DOWN, d: 4.7, length: 2.4 }], puts: [{ name: 'On the servo', kind: 'axis', at: [0, 0, 0], dir: DOWN, gap: 0.3 }], horn: 'micro',
  },
  {
    id: 'horn-disc', group: 'gears', name: 'Disc for standard servos', words: 'servo horn disc round wheel standard mg996 s3003', from: 'own', about: 'A round plate for a standard servo, with screw holes all around.', mass: 5, unsure: 'Common size: servo makers all differ a little.',
    solid: [upright(0, 0, 0, 9, 3.5, { color: WHITE }), upright(0, 0, 3.5, 24, 2.5, { color: WHITE })],
    holes: [[8, 0], [-8, 0], [0, 8], [0, -8]].map(([x, y]) => ({ at: [x, y, 6], dir: UP, d: 2.5, length: 2.5, screw: 3, tapped: true })), bores: [{ at: [0, 0, 0], dir: DOWN, d: 6, length: 3.5 }], puts: [{ name: 'On the servo', kind: 'axis', at: [0, 0, 0], dir: DOWN, gap: 0.3 }], horn: 'standard',
  },
  {
    id: 'horn-long', group: 'gears', name: 'Arm for standard servos', words: 'servo horn arm long standard mg996 s3003', from: 'own', about: 'A long arm for a standard servo.', mass: 4, unsure: 'Common size: servo makers all differ a little.',
    solid: [upright(0, 0, 0, 9, 6, { color: '#2a2e35' }), prism([[0, -4.5], [30, -3.2], [32, -2.2], [33, 0], [32, 2.2], [30, 3.2], [0, 4.5]], 3.5, 2.5, { color: '#2a2e35' })],
    holes: [12, 18, 24, 29].map((x) => ({ at: [x, 0, 6], dir: UP, d: 2, length: 2.5, screw: 2 })), bores: [{ at: [0, 0, 0], dir: DOWN, d: 6, length: 3.5 }], puts: [{ name: 'On the servo', kind: 'axis', at: [0, 0, 0], dir: DOWN, gap: 0.3 }], horn: 'standard',
  },
];

// ---- Parts in sizes ------------------------------------------------------------------------

/** Ball bearings: hole, outside, width in mm; what they carry in N: turning (C) and standing still (C0). */
export const BEARINGS = {
  681: { d: 1, D: 3, B: 1, dynamic: 88, static: 23, mass: 0.03, sure: true, drag: 2e-6 },
  682: { d: 2, D: 5, B: 1.5, dynamic: 186, static: 50, mass: 0.12, sure: true, drag: 5e-6 },
  623: { d: 3, D: 10, B: 4, dynamic: 540, static: 180, mass: 1.5, sure: true, drag: 3e-5 },
  624: { d: 4, D: 13, B: 5, dynamic: 806, static: 280, mass: 3.1 },
  625: { d: 5, D: 16, B: 5, dynamic: 1140, static: 380, mass: 5, sure: true },
  608: { d: 8, D: 22, B: 7, dynamic: 3450, static: 1370, mass: 12, sure: true },
  6800: { d: 10, D: 19, B: 5, dynamic: 1720, static: 830, mass: 5.5 },
  6803: { d: 17, D: 26, B: 5, dynamic: 2890, static: 1570, mass: 8, sure: true },
};

/** One-way roller clutches: outside, width in mm; torque: what they hold in N·m; drag: how hard they turn the free way. */
const ONEWAYS = {
  3: { name: 'HF0306', D: 6.5, B: 6, torque: 0.18, drag: 5e-4 },
  4: { name: 'HF0406', D: 8, B: 6, torque: 0.34, drag: 7e-4 },
  6: { name: 'HF0612', D: 10, B: 12, torque: 1.76, drag: 2e-3 },
  8: { name: 'HF0812', D: 12, B: 12, torque: 3.15, drag: 3e-3 },
};
const ONLY = 'The shaft in it only turns to the left (against the clock), seen from its marked side. The other way it holds.';
/** Three orange dots on the side from which "to the left" is meant. */
const MARK = (inner, outer, high) => [0, 120, 240].map((w) => upright(((inner + outer) / 4) * Math.cos((w * Math.PI) / 180), ((inner + outer) / 4) * Math.sin((w * Math.PI) / 180), high - 0.1, (outer - inner) * 0.35, 0.12, { color: '#f0913a' }));

/**
 * Metric screws and nuts (ISO 4762, 4032). head: its diameter; key: across the flats of the nut.
 * area: what really carries at the thread, in mm². free: hole it slides through; bite: hole in
 * plastic it cuts its own thread into.
 */
export const SCREWS = {
  1.6: { head: 3, high: 1.6, key: 3.2, nut: 1.3, area: 1.27, free: 1.8, bite: 1.3 },
  2: { head: 3.8, high: 2, key: 4, nut: 1.6, area: 2.07, free: 2.4, bite: 1.7 },
  2.5: { head: 4.5, high: 2.5, key: 5, nut: 2, area: 3.39, free: 2.9, bite: 2.1 },
  3: { head: 5.5, high: 3, key: 5.5, nut: 2.4, area: 5.03, free: 3.4, bite: 2.5 },
  4: { head: 7, high: 4, key: 7, nut: 3.2, area: 8.78, free: 4.5, bite: 3.4 },
  5: { head: 8.5, high: 5, key: 8, nut: 4.7, area: 14.2, free: 5.5, bite: 4.3 },
  6: { head: 10, high: 6, key: 10, nut: 5.2, area: 20.1, free: 6.6, bite: 5.2 },
  8: { head: 13, high: 8, key: 13, nut: 6.8, area: 36.6, free: 9, bite: 7 },
};

const hexagon = (across) => Array.from({ length: 6 }, (_, i) => {
  const [a, r] = [(i * Math.PI) / 3, across / 2 / Math.cos(Math.PI / 6)];
  return [r * Math.cos(a), r * Math.sin(a)];
});
const between = (v, min, max) => v >= min && v <= max;
// Sizes are free: these only keep out what can't be calculated or drawn. What is hard to make: warnings.js
const [LEAST, MOST] = [0.01, 2000]; // mm
const PRINTED = 'Not a bought part: it is printed together with your own parts, and it is in the STL file.';
const steel = (mm3) => mm3 * 7.85e-3;

/** kind → a function that makes the part from the numbers in its id, or null if they are impossible. */
export const SIZED = {
  screw(size, length) {
    const s = SCREWS[size];
    if (!s || !between(length, 0.5, 1000)) return null;
    return {
      group: 'screws', name: `Screw M${size} × ${length}`, words: 'screw bolt metric fasten', about: `Steel screw with a round head. Hole to slide through: ${s.free} mm. Hole in plastic where it bites: ${s.bite} mm.`,
      solid: [upright(0, 0, 0, size, length, { color: STEEL }), upright(0, 0, length, s.head, s.high, { color: STEEL })], holes: [],
      mass: steel((Math.PI / 4) * (size ** 2 * length * 0.9 + s.head ** 2 * s.high * 0.8)), puts: [{ name: 'In a hole', kind: 'axis', at: [0, 0, length], dir: DOWN, into: true }], screw: { size, length },
    };
  },
  nut(size) {
    const s = SCREWS[size];
    return s && {
      group: 'screws', name: `Nut M${size}`, words: 'nut hex metric fasten', about: `Goes on a screw M${size}. ${s.key} mm across.`, solid: [prism(hexagon(s.key), 0, s.nut, { bore: size, color: STEEL })], holes: [],
      mass: steel((0.866 * s.key ** 2 - (Math.PI / 4) * size ** 2) * s.nut), puts: [{ name: 'On a screw', kind: 'axis', at: [0, 0, 0], dir: DOWN }], nut: { size },
    };
  },
  standoff(size, length) {
    const s = SCREWS[size];
    if (!s || !between(length, 0.5, 500)) return null;
    return {
      group: 'screws', name: `Spacer M${size} × ${length}`, words: 'standoff spacer distance pillar board', about: 'Holds a board away from what is below it. Screws go in from both ends.', solid: [prism(hexagon(s.key), 0, length, { bore: size * 0.85, color: BRASS })],
      holes: [], mass: 8.5e-3 * (0.866 * s.key ** 2 - 0.57 * size ** 2) * length, puts: [{ name: 'Standing', at: [0, 0, 0], dir: DOWN }], nut: { size },
    };
  },
  bearing(type) {
    const b = BEARINGS[type];
    if (!b) return null;
    const [inner, outer] = [b.d + 0.3 * (b.D - b.d), b.D - 0.3 * (b.D - b.d)];
    return {
      group: 'bearings', name: `Ball bearing ${type}`, words: 'ball bearing turn axle shaft skate', about: `For a shaft of ${b.d} mm. ${b.D} mm outside, ${b.B} mm wide.`,
      solid: [upright(0, 0, 0, b.D, b.B, { bore: outer, color: STEEL }), upright(0, 0, 0.4, outer, b.B - 0.8, { bore: (inner + outer) / 2, color: '#2b2f36' })],
      moves: { solid: [upright(0, 0, 0, inner, b.B, { bore: b.d, color: '#d6dade' }), upright(0, 0, 0.4, (inner + outer) / 2, b.B - 0.8, { bore: inner, color: '#2b2f36' })], at: [0, 0, 0], axis: UP, free: true, ...(b.drag && { drag: b.drag }) },
      holes: [], bores: [{ at: [0, 0, b.B], dir: UP, d: b.d, length: b.B }], mass: b.mass, puts: [{ name: 'In a hole', kind: 'axis', at: [0, 0, 0], dir: DOWN, into: true }, { name: 'On a shaft', kind: 'axis', at: [0, 0, 0], dir: DOWN, gap: 0.3 }],
      bearing: { static: b.static, dynamic: b.dynamic }, ...(!b.sure && { unsure: 'What it carries is a typical value.' }),
    };
  },
  shaft(d, length) {
    if (!between(d, LEAST, MOST) || !between(length, LEAST, 5000)) return null;
    return {
      group: 'gears', name: `Steel shaft ${d} × ${length} mm`, words: 'shaft rod axle steel round pin', about: 'A straight steel rod: an axle, or a guide for a sliding bearing.', solid: [upright(0, 0, 0, d, length, { color: STEEL })], holes: [],
      mass: steel((Math.PI / 4) * d * d * length), puts: [{ name: 'In a hole', kind: 'axis', at: [0, 0, 0], dir: DOWN, into: true, slides: true }, { name: 'Standing', at: [0, 0, 0], dir: DOWN }, { name: 'Lying', at: [0, -d / 2, length / 2], dir: [0, -1, 0] }], shaft: { d },
    };
  },
  gear(teeth, size, width, bore) {
    if (!Number.isInteger(teeth) || !between(teeth, 5, 400) || !between(size, 0.02, 50) || !between(width, LEAST, MOST) || !between(bore, 0, (teeth - 2.6) * size)) return null;
    return {
      group: 'gears', name: `Gear, ${teeth} teeth`, words: 'gear wheel teeth cog spur transmission printed', about: `Size (module) ${size}, ${width} mm wide. Gears only fit together if their size is the same. ${PRINTED}`, print: true,
      solid: [prism(gearOutline(teeth, size), 0, width, { bore, color: '#d9a441' })], holes: [], bores: bore ? [{ at: [0, 0, 0], dir: DOWN, d: bore, length: width }] : [],
      puts: [...(bore ? [{ name: 'On a shaft', kind: 'axis', at: [0, 0, 0], dir: DOWN, gap: 0.5 }] : []), { name: 'Flat', at: [0, 0, 0], dir: DOWN }], gear: { teeth, size, width },
    };
  },
  rack(teeth, size, width) {
    if (!Number.isInteger(teeth) || !between(teeth, 2, 400) || !between(size, 0.02, 50) || !between(width, LEAST, MOST)) return null;
    const back = 2 * size + 1;
    return {
      group: 'gears', name: `Rack, ${teeth} teeth`, words: 'rack teeth straight gear linear printed', about: `A straight gear: turns turning into sliding. Size (module) ${size}. ${PRINTED}`, print: true,
      solid: [prism(rackOutline(teeth, size, back), 0, width, { color: '#d9a441' })], holes: [], puts: [{ name: 'Flat', at: [0, 0, 0], dir: DOWN }, { name: 'On its back', at: [0, -1.25 * size - back, width / 2], dir: [0, -1, 0] }], rack: { teeth, size, width },
    };
  },
  ring(teeth, size, width, outside) {
    const room = (teeth + 2.5) * size; // the deepest place between its teeth
    if (!Number.isInteger(teeth) || !between(teeth, 20, 400) || !between(size, 0.02, 50) || !between(width, LEAST, MOST) || !between(outside, room + 0.2 * size, room + MOST)) return null;
    const wall = (outside - room) / 2;
    const r = (outside + room) / 4;
    return {
      group: 'gears', name: `Ring gear, ${teeth} teeth`, words: 'ring gear internal teeth inside planetary annulus epicyclic printed', about: `Teeth on the inside, for gears that run around in it. Size (module) ${size}, ${outside} mm outside. ${PRINTED}`, print: true,
      solid: [ring(ringOutline(teeth, size), outside, 0, width, { color: '#8fa3bd' })], ring: { teeth, size, width, outside },
      holes: wall < 6.5 ? [] : [[r, 0], [0, r], [-r, 0], [0, -r]].map(([x, y]) => ({ at: [x, y, width], dir: UP, d: 3.4, length: width, screw: 3 })),
      puts: [{ name: 'Flat', at: [0, 0, 0], dir: DOWN }, { name: 'In a hole', kind: 'axis', at: [0, 0, 0], dir: DOWN, into: true }],
    };
  },
  leadscrew(d, lead, length) {
    if (!between(d, 0.5, 200) || !between(lead, 0.05, 3 * d) || !between(length, 1, 5000)) return null;
    const { core, starts } = threadOf({ d, lead });
    return {
      group: 'gears', name: `Threaded rod ${d} × ${length} mm`, words: 'lead screw leadscrew threaded rod trapezoid t8 tr8 spindle linear actuator push lift', about: `One turn brings its nut ${lead} mm further${starts > 1 ? `: ${starts} threads side by side` : ''}. ${staysPut({ d, lead }) ? 'It holds a load without power.' : 'A load can push it back when the motor is off.'}`,
      solid: [upright(0, 0, 0, d, length, { color: STEEL })], holes: [], mass: steel((Math.PI / 4) * ((d + core) / 2) ** 2 * length), unsure: 'Drawn without its thread.',
      puts: [{ name: 'In a hole', kind: 'axis', at: [0, 0, 0], dir: DOWN, into: true, slides: true }, { name: 'Standing', at: [0, 0, 0], dir: DOWN }, { name: 'Lying', at: [0, -d / 2, length / 2], dir: [0, -1, 0] }],
      shaft: { d, core }, lead: { d, lead, length },
    };
  },
  leadnut(d, lead) {
    if (!between(d, 0.5, 200) || !between(lead, 0.05, 3 * d)) return null;
    const k = Math.min(1, d / 3); // smaller than any you can buy: a 3 mm one, made smaller
    const like = Math.max(3, d);
    const long = k * Math.max(8, Math.round(1.5 * like + 3));
    const [body, flange] = [k * Math.round(1.1 * like + 1.4), k * Math.round(1.5 * like + 10)];
    const [low, thick] = [k * Math.round((long / k) * 0.65), k * 3.5];
    const r = (body + flange) / 4;
    return {
      group: 'gears', name: `Nut for a threaded rod of ${d} mm`, words: 'lead screw nut leadscrew brass flange t8 tr8 trapezoid', about: `Brass, with a flange to screw it on. Only fits a rod with the same diameter and ${lead} mm for every turn.`,
      solid: [upright(0, 0, 0, body, long, { bore: d, color: BRASS }), upright(0, 0, low, flange, thick, { bore: d, color: BRASS })], unsure: 'Size of the common 8 mm nut, others are scaled from it.',
      mass: 8.5e-3 * (Math.PI / 4) * ((body ** 2 - d ** 2) * long + (flange ** 2 - body ** 2) * thick),
      holes: [[r, 0], [0, r], [-r, 0], [0, -r]].map(([x, y]) => ({ at: [x, y, low + thick], dir: UP, d: k * 3.4, length: thick, ...(k === 1 && { screw: 3 }) })),
      bores: [{ at: [0, 0, 0], dir: DOWN, d, length: long }],
      puts: [{ name: 'On its rod', kind: 'axis', at: [0, 0, 0], dir: DOWN }, { name: 'Sunk in', at: [0, 0, low], dir: DOWN }, { name: 'From behind', at: [0, 0, low + thick], dir: UP }], leadnut: { d, lead, length: long },
    };
  },
  pulley(teeth, width, bore) {
    const d = (teeth * 2) / Math.PI;
    if (!Number.isInteger(teeth) || !between(teeth, 10, 400) || !between(width, 1, 200) || !between(bore, 0, d - 2)) return null;
    const rim = d + 3;
    return {
      group: 'gears', name: `Belt pulley, ${teeth} teeth`, words: 'pulley belt gt2 timing wheel teeth transmission printed', about: `For a toothed belt (GT2, 2 mm between the teeth) up to ${width - 1} mm wide. Put two in one line, and the Machine page runs a belt around them. ${PRINTED}`, print: true,
      solid: [upright(0, 0, 0, rim, 1.2, { bore, color: '#d9a441' }), prism(pulleyOutline(teeth), 1.2, width, { bore, color: '#d9a441' }), upright(0, 0, 1.2 + width, rim, 1.2, { bore, color: '#d9a441' })],
      holes: [], bores: bore ? [{ at: [0, 0, 0], dir: DOWN, d: bore, length: width + 2.4 }] : [],
      puts: [...(bore ? [{ name: 'On a shaft', kind: 'axis', at: [0, 0, 0], dir: DOWN, gap: 0.5 }] : []), { name: 'Flat', at: [0, 0, 0], dir: DOWN }], pulley: { d, teeth, from: 1.2, width },
    };
  },
  /** length: as it is built in; pressed: so much shorter than it would like to be. */
  spring(d, length, strength, pressed = 0) {
    if (!between(d, 0.3, 300) || !between(length, 0.3, MOST) || !between(strength, 1e-5, 10000) || !between(pressed, 0, 3 * length)) return null;
    const free = length + pressed;
    const { wire, turns, solid, sure } = windingOf(d, free, strength);
    const low = Math.min(solid, 0.9 * length);
    return {
      group: 'bearings', name: `Spring ${d} × ${length} mm`, words: 'spring coil push compress shock suspension vibration bounce',
      about: `Pushes back with ${strength} N for every millimetre. ${sure ? `Steel wire of ${wire} mm, ${turns.toFixed(1)} turns that bend.` : 'Hard to make in this size: take another strength, length or diameter.'}${pressed ? ` It is ${pressed} mm shorter than when it is free, so it already pushes with ${Number((pressed * strength).toPrecision(2))} N.` : ''}`,
      solid: [upright(0, 0, 0, d, length / 2, { bore: d - 2 * wire, color: '#8d96a3' })], moves: { solid: [upright(0, 0, length / 2, d, length / 2, { bore: d - 2 * wire, color: '#a7b0bc' })], at: [0, 0, length], axis: UP, slides: [low - length, pressed], spring: strength },
      holes: [], mass: steel(Math.PI * (d - wire) * (turns + 1.5) * (Math.PI / 4) * wire ** 2), puts: [{ name: 'Standing', at: [0, 0, 0], dir: DOWN }], spring: { d, wire, turns, strength, length, free, solid: low },
      unsure: 'It is held at both ends, so it can pull too. It can’t bend sideways, and magnets don’t pull at it.',
    };
  },
  oneway(d) {
    const c = ONEWAYS[d];
    if (!c) return null;
    const mid = (d + c.D) / 2;
    return {
      group: 'bearings', name: `One-way bearing for ${d} mm`, words: 'one way clutch bearing freewheel roller hf ratchet turn only steps', about: `Type ${c.name}, ${c.D} mm outside, ${c.B} mm wide. ${ONLY} It is pressed in, and wants a normal bearing next to it.`,
      solid: [upright(0, 0, 0, c.D, c.B, { bore: mid, color: STEEL }), ...MARK(mid, c.D, c.B)],
      moves: { solid: [upright(0, 0, 0, mid, c.B, { bore: d, color: '#2b2f36' })], at: [0, 0, 0], axis: UP, free: true, drag: c.drag, oneway: { step: 0 } },
      holes: [], bores: [{ at: [0, 0, c.B], dir: UP, d, length: c.B }], mass: steel((Math.PI / 4) * (c.D ** 2 - d ** 2) * c.B) * 0.7,
      puts: [{ name: 'In a hole', kind: 'axis', at: [0, 0, 0], dir: DOWN, into: true }, { name: 'In a hole, other way round', kind: 'axis', at: [0, 0, c.B], dir: UP, into: true }, { name: 'On a shaft', kind: 'axis', at: [0, 0, 0], dir: DOWN, gap: 0.3 }],
      oneway: { holds: c.torque }, unsure: 'How much it can hold and how hard it turns are typical values.',
    };
  },
  ratchet(D, d, teeth, width) {
    if (!between(D, 1, 500) || !between(d, 0.05, D * 0.4) || !Number.isInteger(teeth) || !between(teeth, 6, 200) || !between(width, LEAST, 500)) return null;
    const [hub, seat] = [0.62 * D, 0.8 * D];
    const deep = Math.min(0.06 * D, (1.2 * hub) / teeth);
    // Teeth like a saw: steep on one side
    const outline = Array.from({ length: teeth }, (_, i) => [[(i / teeth), hub / 2 - deep], [((i + 0.97) / teeth), hub / 2]]).flat().map(([t, r]) => [r * Math.cos(-2 * Math.PI * t), r * Math.sin(-2 * Math.PI * t)]).reverse();
    const pawl = (way) => { const [c, s] = [Math.cos(way), Math.sin(way)]; return prism([[hub / 2 - deep + 0.05, -0.02 * D], [seat / 2 + 0.02 * D, 0.14 * D], [seat / 2 + 0.02 * D, 0.2 * D], [hub / 2 - deep + 0.05, 0.03 * D]].map(([x, y]) => [x * c - y * s, x * s + y * c]), 0, width, { color: '#d9a441' }); };
    return {
      group: 'bearings', name: `Ratchet, ${teeth} teeth`, words: 'ratchet pawl one way clutch freewheel click steps printed', about: `${ONLY} It clicks from tooth to tooth, ${Number((360 / teeth).toFixed(1))}° each. ${D} mm outside, hole of ${d} mm. ${PRINTED}`, print: true,
      solid: [upright(0, 0, 0, D, width, { bore: seat, color: '#8fa3bd' }), pawl(0), pawl(Math.PI)], moves: { solid: [prism(outline, 0, width, { bore: d, color: '#e6c27a' })], at: [0, 0, 0], axis: UP, free: true, drag: 1.25e-6 * hub, oneway: { step: (2 * Math.PI) / teeth } },
      holes: [], bores: [{ at: [0, 0, width], dir: UP, d, length: width }],
      puts: [{ name: 'In a hole', kind: 'axis', at: [0, 0, 0], dir: DOWN, into: true }, { name: 'In a hole, other way round', kind: 'axis', at: [0, 0, width], dir: UP, into: true }, { name: 'On a shaft', kind: 'axis', at: [0, 0, 0], dir: DOWN, gap: 0.3 }, { name: 'Flat', at: [0, 0, 0], dir: DOWN }],
      oneway: { holds: 5 * width * deep * (hub / 2) * 1e-3 }, unsure: 'How hard its springs press on the teeth, and what they hold, are estimates.',
    };
  },
};

/** What the page offers when you add a sized part. */
export const SIZED_CHOICES = {
  screw: { name: 'Screw', fields: [{ label: 'Size', options: Object.keys(SCREWS).map(Number).filter((s) => s >= 2).sort((a, b) => a - b).map((s) => [s, `M${s}`]), value: 3 }, { label: 'Length', value: 10, min: 0.5, max: 1000 }], write: (s, l) => `screw-m${s}x${l}` },
  nut: { name: 'Nut', fields: [{ label: 'Size', options: Object.keys(SCREWS).map(Number).filter((s) => s >= 2).sort((a, b) => a - b).map((s) => [s, `M${s}`]), value: 3 }], write: (s) => `nut-m${s}` },
  standoff: { name: 'Spacer', fields: [{ label: 'Size', options: [[2, 'M2'], [2.5, 'M2.5'], [3, 'M3'], [4, 'M4']], value: 2.5 }, { label: 'Length', value: 10, min: 0.5, max: 500 }], write: (s, l) => `standoff-m${s}x${l}` },
  bearing: { name: 'Ball bearing', fields: [{ label: 'Type', options: Object.keys(BEARINGS).map((t) => [Number(t), `${t} (${BEARINGS[t].d} mm)`]).sort((a, b) => BEARINGS[a[0]].d - BEARINGS[b[0]].d), value: 608 }], write: (t) => `bearing-${t}` },
  shaft: { name: 'Steel shaft', fields: [{ label: 'Diameter', value: 5, min: LEAST, max: MOST }, { label: 'Length', value: 60, min: LEAST, max: 5000 }], write: (d, l) => `shaft-${d}x${l}` },
  gear: { name: 'Gear', fields: [{ label: 'Teeth', value: 20, min: 5, max: 400, step: 1, unit: '' }, { label: 'Size (module)', value: 1, min: 0.02, max: 50, step: 0.1 }, { label: 'Width', value: 6, min: LEAST, max: MOST }, { label: 'Hole', value: 5, min: 0, max: MOST }], write: (...n) => `gear-${n.join('x')}` },
  rack: { name: 'Rack (straight gear)', fields: [{ label: 'Teeth', value: 15, min: 2, max: 400, step: 1, unit: '' }, { label: 'Size (module)', value: 1, min: 0.02, max: 50, step: 0.1 }, { label: 'Width', value: 6, min: LEAST, max: MOST }], write: (...n) => `rack-${n.join('x')}` },
  ring: { name: 'Ring gear (teeth inside)', fields: [{ label: 'Teeth', value: 60, min: 20, max: 400, step: 1, unit: '' }, { label: 'Size (module)', value: 1, min: 0.02, max: 50, step: 0.1 }, { label: 'Width', value: 8, min: LEAST, max: MOST }, { label: 'Outside', value: 78, min: 0.5, max: 5000 }], write: (...n) => `ring-${n.join('x')}` },
  leadscrew: { name: 'Threaded rod', fields: [{ label: 'Diameter', value: 8, min: 0.5, max: 200 }, { label: 'One turn moves the nut', value: 8, min: 0.05, max: 600, step: 0.5 }, { label: 'Length', value: 150, min: 1, max: 5000 }], write: (...n) => `leadscrew-${n.join('x')}` },
  leadnut: { name: 'Nut for a threaded rod', fields: [{ label: 'Diameter', value: 8, min: 0.5, max: 200 }, { label: 'One turn moves it', value: 8, min: 0.05, max: 600, step: 0.5 }], write: (...n) => `leadnut-${n.join('x')}` },
  pulley: { name: 'Belt pulley', fields: [{ label: 'Teeth', value: 40, min: 10, max: 400, step: 1, unit: '' }, { label: 'Belt width', value: 7, min: 1, max: 200 }, { label: 'Hole', value: 5, min: 0, max: MOST }], write: (...n) => `pulley-${n.join('x')}` },
  spring: { name: 'Spring', fields: [{ label: 'Diameter', value: 10, min: 0.3, max: 300 }, { label: 'Length, built in', value: 25, min: 0.3, max: MOST }, { label: 'Strength', unit: 'N per mm', value: 1, min: 0.001, max: 10000, step: 0.1 }, { label: 'Already pressed by', value: 0, min: 0, max: MOST, step: 0.5 }], write: (...n) => `spring-${(n[3] ? n : n.slice(0, 3)).join('x')}` },
  oneway: { name: 'One-way bearing', fields: [{ label: 'For a shaft of', options: Object.keys(ONEWAYS).map(Number).map((d) => [d, `${d} mm`]), value: 3 }], write: (d) => `oneway-${d}` },
  ratchet: { name: 'Ratchet (one way, in clicks)', fields: [{ label: 'Outside', value: 12, min: 1, max: 500 }, { label: 'Hole', value: 2, min: 0.05, max: 200 }, { label: 'Teeth', value: 36, min: 6, max: 200, step: 1, unit: '' }, { label: 'Width', value: 2, min: LEAST, max: 500 }], write: (...n) => `ratchet-${n.join('x')}` },
};
