// motors.js — everything that moves by itself. See catalogue.js for what the words mean.
//
// Torque in N·m, speed in turns per minute, current in A, as in the datasheets.
// 1 kg·cm is 0.0981 N·m: how hard a weight of 1 kg pulls on an arm of 1 cm.

import { block, box, prism, rod, upright } from './solids.js';

const KG_CM = 0.0980665;
const UP = [0, 0, 1];
const DOWN = [0, 0, -1];
const GREY = '#3b4048';
const STEEL = '#b9bfc7';

/** A servo's speed is given as seconds for 60°. */
const rpm = (secondsFor60) => 10 / secondsFor60;

/** Room for the wire where it leaves the servo at its end x, from height z on. */
const SERVO_WIRE = (x, z) => [box([Math.min(x, x + 6 * Math.sign(x)), -3.5, z], [Math.max(x, x + 6 * Math.sign(x)), 3.5, z + 4])];

/** Two or four screws through the ears of a servo. */
const ears = (xs, ys, z, length, d, screw) => xs.flatMap((x) => ys.map((y) => ({ at: [x, y, z + length], dir: UP, d, length, screw })));

const servoPuts = (earX, underEars, sideY) => [
  { name: 'Sunk in', note: 'The ears lie on the face, the body goes through it.', at: [earX, 0, underEars], dir: DOWN },
  { name: 'Standing', at: [0, 0, 0], dir: DOWN },
  { name: 'On its side', at: [0, sideY, underEars / 2], dir: [0, 1, 0] },
];

/** Strong digital servos: all in the same standard size, 40 × 20 × 40.5 mm and 60 g. */
const digital = (id, name, motor, color, about, unsure) => ({
  id, name, words: `servo strong digital big metal gears high torque arm leg dsservo ${id.slice(6)}`, from: 'own', about, mass: 60,
  solid: [box([-20, -10, 0], [20, 10, 36.6], '#23272e'), box([-27, -10, 26.6], [27, 10, 29.1], '#23272e'), box([-20.1, -10.1, 9], [20.1, 10.1, 24], color)],
  moves: { solid: [upright(10, 0, 36.6, 5.9, 3.9, { color: '#d9b45a' })], at: [10, 0, 37], axis: UP },
  holes: ears([-24.5, 24.5], [-5, 5], 26.6, 2.5, 4.3, 4),
  puts: servoPuts(0, 26.6, 10.1), passage: SERVO_WIRE(20.1, 2),
  motor: { type: 'servo', volts: 5, freeAmps: 0.2, range: 180, gears: 'metal', ...motor },
  unsure, circuit: 'servo',
});

export const MOTORS = [
  {
    id: 'servo-sg90', name: 'Micro servo SG90', words: 'servo tower pro 9g small blue plastic gears arm', by: 'Gafeju', from: 'freecad',
    about: 'The small blue servo of most first robots. Plastic gears: fine for light arms and grippers.',
    mass: 9,
    solid: [box([-11.5, -5.9, 0], [11, 5.9, 22.7]), box([-16.2, -5.9, 15.9], [16.2, 5.9, 18.4]), upright(5.1, 0, 22.7, 11.8, 4), upright(-1.2, 0, 22.7, 5, 4)],
    moves: { solid: [upright(5.1, 0, 26.7, 4.6, 3.2)], at: [5.1, 0, 27], axis: UP },
    holes: ears([-13.9, 13.4], [0], 15.9, 2.5, 2, 2),
    puts: servoPuts(0, 15.9, 5.9), passage: SERVO_WIRE(-11.5, 3),
    motor: { type: 'servo', volts: 4.8, stall: 1.8 * KG_CM, free: rpm(0.1), stallAmps: 0.65, freeAmps: 0.09, range: 180, gears: 'plastic' },
    unsure: 'Datasheets disagree: 1.2 to 1.8 kg·cm. A shop measured 0.36 A, but so much strength needs more energy than that. We count with 0.65 A, an estimate.', circuit: 'servo',
  },
  {
    id: 'servo-metal', name: 'Micro servo, metal gears', words: 'servo mg90 mg90s mg90d small strong arm', by: 'Adafruit', from: 'adafruit', product: 1143,
    about: 'As small as an SG90, a bit stronger, and its gears don’t strip so easily.',
    mass: 13,
    solid: [box([-11.1, -6, 0], [11.4, 6, 22.7]), box([-15.6, -6, 18.8], [15.6, 6, 21]), upright(-5.15, 0, 22.7, 11.6, 4)],
    moves: { solid: [upright(-5.15, 0, 26.7, 4.9, 4)], at: [-5.15, 0, 27.2], axis: UP },
    holes: ears([-14.8, 14.8], [0], 18.8, 2.2, 1.8, 2),
    puts: servoPuts(0, 18.8, 6), passage: SERVO_WIRE(-11.1, 0.8),
    motor: { type: 'servo', volts: 4.8, stall: 2.1 * KG_CM, free: rpm(0.1), stallAmps: 0.7, freeAmps: 0.1, range: 180, gears: 'metal' },
    unsure: 'Speed and current are estimates.', circuit: 'servo',
  },
  {
    id: 'servo-standard', name: 'Standard servo S3003', words: 'servo futaba big arm rc', by: 'obijuan', from: 'freecad',
    about: 'The classic size for arms and legs. Many stronger servos have the same body.',
    mass: 37,
    solid: [box([-21.3, -10, 0], [19, 10, 35.9]), box([-28.9, -10, 25.8], [26.6, 10, 28.4]), upright(8.32, 0, 35.9, 13, 1.6)],
    moves: { solid: [upright(8.32, 0, 37.5, 6, 4.24)], at: [8.32, 0, 38], axis: UP },
    holes: ears([-25.57, 23.32], [-5.05, 5.05], 25.8, 2.6, 4.3, 4),
    puts: servoPuts(0, 25.8, 10), passage: SERVO_WIRE(19, 1.5),
    motor: { type: 'servo', volts: 4.8, stall: 3.2 * KG_CM, free: rpm(0.23), stallAmps: 0.8, freeAmps: 0.12, range: 180, gears: 'plastic' },
    unsure: 'Current is an estimate.', circuit: 'servo',
  },
  {
    id: 'servo-strong', name: 'Strong servo MG996R', words: 'servo big metal gears high torque arm leg', from: 'own',
    about: 'Standard size with metal gears, about three times as strong as an S3003. Needs a strong supply.',
    mass: 55,
    solid: [box([-20.35, -9.85, 0], [20.35, 9.85, 36], GREY), box([-27, -9.85, 26.6], [27, 9.85, 29.1], GREY), upright(10.2, 0, 36, 13, 1.9, { color: GREY }), box([-14, -9.9, 6], [14, 9.9, 20], '#c96a2b')],
    moves: { solid: [upright(10.2, 0, 37.9, 5.9, 4, { color: '#d9b45a' })], at: [10.2, 0, 38.3], axis: UP },
    holes: ears([-24.5, 24.5], [-5, 5], 26.6, 2.5, 4.3, 4),
    puts: servoPuts(0, 26.6, 9.85), passage: SERVO_WIRE(20.35, 2),
    motor: { type: 'servo', volts: 4.8, stall: 9.4 * KG_CM, free: rpm(0.17), stallAmps: 2.5, freeAmps: 0.2, range: 180, gears: 'metal' },
    unsure: 'Many copies are weaker than the datasheet says.', circuit: 'servo',
  },
  digital('servo-20kg', 'Digital servo, 20 kg (DS3218)', { stall: 18 * KG_CM, free: rpm(0.16), stallAmps: 3 }, '#a3262e',
    'Twice as strong as an MG996R in the same size, with metal gears. For arms, and legs of walking robots.',
    'Shops disagree: 18 to 19 kg·cm at 5 V. One shop says 1.8 A, but so much strength needs more energy than that. We count with 3 A, an estimate. The height of the ears is that of other servos of this size.'),
  digital('servo-35kg', 'Digital servo, 35 kg (DS3235)', { stall: 29 * KG_CM, free: rpm(0.16), stallAmps: 4.5 }, '#2f5f9e',
    'The strongest in standard size here: 35 kg·cm at 7.4 V, and 29 at 5 V, which is what our circuits give it.',
    'The datasheet says 1.9 A, but so much strength needs more energy than that. We count with 4.5 A, as another maker gives up to 5 A. Speed at 5 V and height of the ears are estimates.'),
  {
    id: 'servo-round', name: 'Servo that keeps turning', words: 'continuous rotation servo springrc sm-s4303r wheel drive', by: 'obijuan', from: 'freecad',
    about: 'Looks like a servo, but turns on and on: the signal sets the speed. Easy for wheels.',
    mass: 41,
    solid: [box([-22.6, -10.4, 0], [18.5, 10.4, 39.6]), box([-30, -10.4, 28.9], [26, 10.4, 31.4]), upright(8.53, 0, 39.6, 12.2, 2.2)],
    moves: { solid: [upright(8.53, 0, 41.8, 6, 4.5)], at: [8.53, 0, 42.3], axis: UP },
    holes: ears([-26.5, 22.5], [-5, 5], 28.9, 2.5, 4.3, 4),
    puts: servoPuts(0, 28.9, 10.4), passage: SERVO_WIRE(18.5, 5),
    motor: { type: 'servo', round: true, volts: 6, stall: 5.1 * KG_CM, free: 54, stallAmps: 1.2, freeAmps: 0.15, gears: 'plastic' },
    unsure: 'Current is an estimate.', circuit: 'servo',
  },
  {
    id: 'motor-tt', name: 'Yellow gear motor (TT)', words: 'dc motor gearbox tt yellow wheel car drive', by: 'Adafruit', from: 'adafruit', product: 3777,
    about: 'The motor of most small robot cars, with a gearbox of 1 to 48. The 65 mm wheel fits right on.',
    mass: 30.6,
    solid: [box([-17.5, -9.3, 0], [30.5, 9.3, 22.4]), box([30.5, -1.4, 7.5], [35.3, 1.4, 14.9]), rod([-33.3, 0, 11.2], [1, 0, 0], 20, 16)],
    moves: { solid: [rod([19.3, 9.3, 11.2], [0, 1, 0], 5.4, 9), rod([19.3, -9.3, 11.2], [0, -1, 0], 5.4, 9)], at: [19.3, 10.3, 11.2], axis: [0, 1, 0], also: { at: [19.3, -11, 11.2], axis: [0, -1, 0] } },
    holes: [2.4, 20].map((z) => ({ at: [-1.3, 9.3, z], dir: [0, 1, 0], d: 3, length: 18.6, screw: 3 })),
    puts: [
      { name: 'Upright side', at: [0, 9.3, 11.2], dir: [0, 1, 0] }, { name: 'Other side', at: [0, -9.3, 11.2], dir: [0, -1, 0] },
      { name: 'Lying', at: [0, 0, 0], dir: DOWN },
    ],
    passage: [rod([19.3, -13, 11.2], [0, 1, 0], 8, 26), rod([8.05, -11, 11.2], [0, 1, 0], 4.4, 3)],
    axle: { d: 5.4, made: 'plastic' },
    motor: { type: 'dc', volts: 6, stall: 0.8 * KG_CM, free: 200, stallAmps: 1.5, freeAmps: 0.16, gears: 'plastic' }, circuit: 'motor',
  },
  {
    id: 'motor-micro', name: 'Micro gear motor 298:1', words: 'dc motor gearbox n20 pololu small metal', by: 'Almisuifre', from: 'freecad',
    about: 'Tiny motor with metal gears: slow and surprisingly strong. For small grippers and wheels.',
    mass: 9.5,
    solid: [box([-6, -5, 1.3], [6, 5, 24]), upright(0, 0, 0, 5, 1.3), upright(0, 0, 24, 4, 0.7)],
    moves: { solid: [upright(0, 0, 24.7, 3, 9.2)], at: [0, 0, 25.2], axis: UP },
    holes: [[-4.5, 0], [4.5, 0]].map(([x, y]) => ({ at: [x, y, 24], dir: UP, d: 1.6, length: 3, screw: 1.6, tapped: true })),
    puts: [{ name: 'Shaft through', at: [0, 0, 24], dir: UP }, { name: 'Lying', at: [0, -5, 12], dir: [0, -1, 0] }],
    motor: { type: 'dc', volts: 6, stall: 4 * KG_CM, free: 100, stallAmps: 1.6, freeAmps: 0.1, gears: 'metal' }, circuit: 'motor',
  },
  {
    id: 'motor-37', name: 'Gear motor 37 mm with encoder', words: 'dc motor gearbox encoder strong 12v cqrobot pololu wheel big', by: 'Charles Fox', from: 'freecad',
    about: 'For heavier robots. The sensor at the back counts how far it turned.',
    mass: 205,
    solid: [upright(0, 1.76, 63.6, 37, 26.5), upright(0, 1.76, 20, 34.6, 43.6), box([-6, -13, 0], [6, -10, 20])],
    moves: { solid: [upright(0, -5.24, 90.1, 12, 6), upright(0, -5.24, 96.1, 6, 16)], at: [0, -5.24, 97], axis: UP },
    holes: [[-15.5, 1.76], [-7.75, -11.67], [7.75, -11.67], [15.5, 1.76], [-7.75, 15.18], [7.75, 15.18]].map(([x, y]) => ({ at: [x, y, 90.1], dir: UP, d: 2.5, length: 3, screw: 3, tapped: true })),
    puts: [{ name: 'Shaft through', at: [0, 1.76, 90.1], dir: UP }, { name: 'Lying', at: [0, 20.26, 60], dir: [0, 1, 0] }],
    motor: { type: 'dc', volts: 12, stall: 27 * KG_CM, free: 150, stallAmps: 5.5, freeAmps: 0.2, gears: 'metal', encoder: 64 * 70 },
    unsure: 'Numbers of a Pololu motor of the same size (70:1). The shaft bracket in the maker’s file is left out.', circuit: 'motor',
  },
  {
    id: 'motor-brushless', name: 'Brushless motor 2212', words: 'bldc outrunner drone propeller fast esc 920kv', from: 'own',
    about: 'Very fast and light, for propellers. Needs its own driver (ESC) with three wires.',
    mass: 55,
    solid: [upright(0, 0, 0, 24, 6, { color: '#2a2d33' }), prism([[-12, -4], [12, -4], [12, 4], [-12, 4]], 0, 2.5, { color: '#2a2d33' })],
    moves: { solid: [upright(0, 0, 6, 27.8, 20, { color: '#c9a24a' }), upright(0, 0, 26, 3.17, 13, { color: STEEL })], at: [0, 0, 26], axis: UP },
    holes: [[-8, 0], [8, 0], [0, -9.5], [0, 9.5]].map(([x, y]) => ({ at: [x, y, 0], dir: DOWN, d: 2.5, length: 4, screw: 3, tapped: true })),
    puts: [{ name: 'Standing', at: [0, 0, 0], dir: DOWN }],
    motor: { type: 'dc', brushless: true, volts: 11.1, stall: 0.9, free: 10200, stallAmps: 87, freeAmps: 0.6 },
    unsure: 'Typical for this size, not one real product. Its highest force is calculated from 920 turns per volt and 0.13 Ω.',
  },
  {
    id: 'stepper-17', name: 'Stepper motor NEMA 17', words: 'stepper step nema17 42 3d printer exact', by: 'Adafruit', from: 'adafruit', product: 324,
    about: 'Turns in exact steps of 1.8°, without a sensor. If you ask too much, it skips steps and doesn’t know it.',
    mass: 220,
    solid: [prism([[-21.15, -16.5], [-16.5, -21.15], [16.5, -21.15], [21.15, -16.5], [21.15, 16.5], [16.5, 21.15], [-16.5, 21.15], [-21.15, 16.5]], 0, 33), upright(0, 0, 33, 22, 2)],
    moves: { solid: [upright(0, 0, 35, 5, 20)], at: [0, 0, 36], axis: UP },
    holes: [-15.5, 15.5].flatMap((x) => [-15.5, 15.5].map((y) => ({ at: [x, y, 33], dir: UP, d: 2.67, length: 4, screw: 3, tapped: true }))),
    puts: [{ name: 'Shaft through', at: [0, 0, 33], dir: UP }, { name: 'Lying', at: [0, 21.15, 16.5], dir: [0, 1, 0] }, { name: 'Standing', at: [0, 0, 0], dir: DOWN }],
    motor: { type: 'stepper', volts: 12, steps: 200, holding: 0.2, ohms: 35, amps: 0.35, inertia: 3.5e-6 },
    unsure: 'Weight and inertia are estimates.',
    circuit: 'stepper',
  },
  {
    id: 'stepper-23', name: 'Stepper motor NEMA 23', words: 'stepper step nema23 57 cnc strong', by: 'hasecilu', from: 'freecad',
    about: 'A strong stepper for machines. Needs a big driver and supply.',
    mass: 700,
    solid: [box([-31.3, -28.2, 0], [25.1, 28.2, 50.75]), box([25.1, -8.2, 0], [31.3, 8.2, 9]), upright(-3.09, 0, 50.75, 38, 2)],
    moves: { solid: [upright(-3.09, 0, 52.75, 8, 24.1)], at: [-3.09, 0, 53.5], axis: UP },
    holes: [-26.66, 20.48].flatMap((x) => [-23.57, 23.57].map((y) => ({ at: [x, y, 50.75], dir: UP, d: 5, length: 50.75, screw: 5 }))),
    puts: [{ name: 'Shaft through', at: [-3.09, 0, 50.75], dir: UP }, { name: 'Lying', at: [-3.09, 28.2, 25], dir: [0, 1, 0] }],
    motor: { type: 'stepper', volts: 24, steps: 200, holding: 1.26, ohms: 0.9, amps: 2.8, inertia: 3e-5 },
    unsure: 'Numbers of a typical motor of this size (23HS22-2804S). Inertia is an estimate.',
    circuit: 'stepper',
  },
  {
    id: 'stepper-28', name: 'Small stepper 28BYJ-48', words: 'stepper step 28byj uln2003 slow cheap', by: 'Gafeju', from: 'freecad',
    about: 'Cheap stepper with a gearbox of 1 to 64: about 2048 steps for one turn. Slow, but holds well.',
    mass: 33,
    solid: [upright(0, 1.5, 0, 28, 19), box([-8.8, -15.5, 2.5], [8.8, -8, 19]), box([-21, -2, 18.2], [21, 5, 19]), upright(0, 9.5, 19, 9, 1.5)],
    moves: { solid: [upright(0, 9.5, 20.5, 5, 8.5)], at: [0, 9.5, 21.5], axis: UP },
    holes: [-17.5, 17.5].map((x) => ({ at: [x, 1.5, 19], dir: UP, d: 4.2, length: 0.8, screw: 4 })),
    puts: [{ name: 'Shaft through', at: [0, 1.5, 19], dir: UP }, { name: 'Standing', at: [0, 1.5, 0], dir: DOWN }],
    motor: { type: 'stepper', volts: 5, steps: 2048, holding: 0.0343, ohms: 50, amps: 0.1, coils: 2, inertia: 2e-6, most: 15, gears: 'plastic' },
    unsure: 'Weight and highest speed are estimates.',
    circuit: 'stepper',
  },
  {
    id: 'solenoid', name: 'Push-pull solenoid', words: 'solenoid magnet push pull linear lock hammer', by: 'Adafruit', from: 'adafruit', product: 413,
    about: 'A coil that pulls its core in by 10 mm. For locks, hammers and kickers.',
    mass: 144,
    solid: [box([-14.5, -12, 17.7], [14.5, 12, 56.2]), upright(0, 0, 56.2, 16.9, 1)],
    moves: { solid: [upright(0, 0, 57.2, 10.8, 12.1), upright(0, 0, 0, 8, 17.7)], at: [0, 0, 69.3], axis: UP, slides: [-10, 0] },
    holes: [-9.75, 9.75].flatMap((y) => [28.7, 46.7].map((z) => ({ at: [14.5, y, z], dir: [1, 0, 0], d: 2.5, length: 2.5, screw: 3, tapped: true }))),
    puts: [{ name: 'On its side', at: [14.5, 0, 37], dir: [1, 0, 0] }, { name: 'Core through', at: [0, 0, 56.2], dir: UP }],
    motor: { type: 'solenoid', volts: 12, force: 6, ohms: 12, throw: 10 }, circuit: 'solenoid',
  },
  {
    id: 'pump', name: 'Small vacuum pump', words: 'pump air vacuum suction gripper', by: 'hasecilu', from: 'freecad',
    about: 'Sucks air, for grippers with a suction cup.',
    mass: 190,
    solid: [box([-34.8, -11.8, 0], [34.8, 40.2, 40]), rod([-9.9, -42.2, 19.6], [0, 1, 0], 37.5, 30.4)],
    holes: [14, 26].map((z) => ({ at: [30.9, -11.8, z], dir: [0, -1, 0], d: 3.2, length: 12, screw: 3 })),
    puts: [{ name: 'Standing', at: [0, 14, 0], dir: DOWN }],
    unsure: 'Weight is an estimate. It moves no air here: only its place and weight count.', circuit: 'motor',
  },
  {
    id: 'fan-40', name: 'Fan 40 mm', words: 'fan cooling air 40 blower', by: 'obijuan', from: 'freecad', about: 'Keeps drivers and boards cool.', mass: 8,
    solid: [block([0, 0, 0], [40, 40, 10])],
    holes: [-16, 16].flatMap((x) => [-16, 16].map((y) => ({ at: [x, y, 10], dir: UP, d: 4.3, length: 10, screw: 4 }))),
    puts: [{ name: 'Flat', at: [0, 0, 0], dir: DOWN }], unsure: 'Weight is an estimate. The air it moves is not simulated.', circuit: 'motor',
  },
  {
    id: 'fan-50', name: 'Fan 50 mm', words: 'fan cooling air 50 blower', by: 'obijuan', from: 'freecad', about: 'A bit bigger, a bit quieter.', mass: 14,
    solid: [block([0, 0, 0], [50, 50, 10])],
    holes: [-20.2, 20.2].flatMap((x) => [-20.2, 20.2].map((y) => ({ at: [x, y, 10], dir: UP, d: 3.6, length: 10, screw: 3 }))),
    puts: [{ name: 'Flat', at: [0, 0, 0], dir: DOWN }], unsure: 'Weight is an estimate. The air it moves is not simulated.', circuit: 'motor',
  },
  {
    id: 'gripper', name: 'Gripper with servo', words: 'gripper claw hand jaws grab grip fingers', from: 'own',
    about: 'Two jaws that open 40 mm. Its servo moves one jaw, and a gear moves the other the same way back.',
    mass: 68,
    solid: [box([-20, -13, 0], [20, 13, 24], GREY), box([-26, -9, 24], [26, 9, 28], '#8b929c')],
    moves: { solid: [box([2, -6, 28], [6, 6, 62], '#d98236')], at: [2, 0, 40], axis: [1, 0, 0], slides: [0, 20], twin: [box([-6, -6, 28], [-2, 6, 62], '#d98236')] },
    holes: [-15, 15].flatMap((x) => [-9, 9].map((y) => ({ at: [x, y, 0], dir: DOWN, d: 2.5, length: 8, screw: 3, tapped: true }))),
    puts: [{ name: 'Standing', at: [0, 0, 0], dir: DOWN }],
    motor: { type: 'servo', linear: true, volts: 4.8, stall: 14, free: 100, stallAmps: 0.7, freeAmps: 0.1, gears: 'metal' },
    unsure: 'Our own simple gripper, not one real product. Pinches with at most 14 N, at 100 mm per second.', circuit: 'servo',
  },
];
