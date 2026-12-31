// modules.js — ready-made boards: sensors, drivers, a screen. Written like the parts in parts.js.
//
//   board: true   it is a board of its own; on your circuit board only its row of pins is needed
//   bus           a program talks to it, see pico/bus.js: { kind, wires, address }
//   gives         the pins that give power to others
//   senses        what the Machine page has to find out for it: see machine/senses.js

import * as B from './moduleModels.js';
import { choice, slider, supplyCheck } from './partHelp.js';
import { box } from './symbols.js';
import { write } from './values.js';

const GROUP = 'Boards, sensors';
const far = (cm) => ({ metres: cm >= 400 ? null : cm / 100 }); // the end of the slider: nothing there
const cm = slider('far', 'Something is at', ' cm', 2, 400);
const RAD = Math.PI / 180;

/** Pins with an I2C chip. The first four are always the same. */
const i2c = (kind, address) => ({ kind, wires: ['SDA', 'SCL'], address });
const addresses = (first, second) => choice('address', 'Address', [[String(first), `0x${first.toString(16)}`], [String(second), `0x${second.toString(16)}`]]);

/** Lying still, a balance sensor feels gravity. Leaning, a part of it moves to x or y. */
const leaning = (p) => () => ({ accel: [-Math.sin(p.pitch * RAD), Math.sin(p.roll * RAD) * Math.cos(p.pitch * RAD), Math.cos(p.roll * RAD) * Math.cos(p.pitch * RAD)], gyro: [0, 0, 0] });
const metres = ({ metres: m }) => (m === null ? 'free' : `${Math.round(m * 1000) / 10} cm`);

const SENSOR = { group: GROUP, letter: 'U', board: true, label: () => '' };

export const MODULES = {
  servoBoard: {
    ...SENSOR, name: 'Servo board, 16 servos', words: 'pca9685 servo driver pwm i2c', label: () => 'PCA9685',
    about: 'Drives 16 servos with two wires from the Pico. V+ is the power for the servos, VCC only for the chip.',
    symbol: box('PCA9685', { top: ['VCC', 'V+'], left: ['SDA', 'SCL'], right: Array.from({ length: 16 }, (_, i) => String(i)), bottom: ['GND'], wide: 80 }),
    pins: ['VCC', 'GND', 'SDA', 'SCL', 'V+', ...Array.from({ length: 16 }, (_, i) => String(i))],
    fields: [addresses(0x40, 0x41)], values: { address: '64' }, model: () => B.servoBoard(), bus: i2c('servoBoard', (p) => Number(p.address)),
    check: (m) => supplyCheck(2.5, 5.5)(m) ?? (m.volts('V+', 'GND') > 6.5 ? { state: 'bad', text: `V+ gets ${write(m.volts('V+', 'GND'), 'V')}. Servos and this board take at most 6 V.` } : null),
    foot: 'cable22', pads: [1, 2, 3, 4, 5, ...Array.from({ length: 16 }, (_, i) => i + 7)],
  },
  motorDriver: {
    ...SENSOR, name: 'Motor driver, two motors', words: 'l298n h-bridge motor board', label: () => 'L298N',
    about: 'Two motors, both ways. IN1 high and IN2 low: motor 1 goes forward. ENA and ENB are on if nothing is connected; PWM there sets the speed. It keeps about 2 V for itself.',
    symbol: box('L298N', { top: ['VM', '5V'], left: ['ENA', 'IN1', 'IN2', null, 'ENB', 'IN3', 'IN4'], right: ['OUT1', 'OUT2', null, null, 'OUT3', 'OUT4'], bottom: ['GND'], wide: 80 }),
    pins: ['VM', 'GND', '5V', 'ENA', 'IN1', 'IN2', 'ENB', 'IN3', 'IN4', 'OUT1', 'OUT2', 'OUT3', 'OUT4'], fields: [], values: {},
    model: () => B.driverBoard({
      pins: 13, plus: 0, minus: 1, five: 2, least: 5, high: { volts: 1.0, ohms: 0.5 }, low: { volts: 0.8, ohms: 0.45 }, draws: 0.03,
      inputs: [{ pin: 3, pulled: true }, { pin: 4 }, { pin: 5 }, { pin: 6, pulled: true }, { pin: 7 }, { pin: 8 }],
      halves: [[0, 1, 9], [0, 2, 10], [3, 4, 11], [3, 5, 12]].map(([on, way, out]) => ({ out, up: (v) => v[on] && v[way], down: (v) => v[on] && !v[way] })),
    }),
    check(m) {
      const most = Math.max(...['OUT1', 'OUT2', 'OUT3', 'OUT4'].map((pin) => Math.abs(m.amps(pin))));
      if (most > 2.1) return { state: most > 3 ? 'bad' : 'careful', text: `${write(most, 'A')} through one output. It can take 2 A.` };
      return supplyCheck(5, 35, ['VM', 'GND'])(m);
    },
    gives: ['5V'], foot: 'header13', pads: Array.from({ length: 13 }, (_, i) => i + 1),
  },
  motorDriverOne: {
    ...SENSOR, name: 'Motor driver, one motor', words: 'drv8871 h-bridge strong motor board', label: () => 'DRV8871',
    about: 'One motor, both ways, up to 3.6 A for a moment. PWM on IN1 is forward, on IN2 backward, both low: it rolls out.',
    symbol: box('DRV8871', { top: ['VM'], left: ['IN1', 'IN2'], right: ['OUT1', 'OUT2'], bottom: ['GND'], wide: 80 }),
    pins: ['VM', 'GND', 'IN1', 'IN2', 'OUT1', 'OUT2'], fields: [], values: {},
    // WHY it works from 5 V here and not from 6.5 V: with four AA batteries under load it would switch
    // on and off all the time. Its datasheet says 6.5 V.
    model: () => B.driverBoard({
      pins: 6, plus: 0, minus: 1, least: 5, high: { volts: 0, ohms: 0.28 }, low: { volts: 0, ohms: 0.28 },
      inputs: [{ pin: 2 }, { pin: 3 }], halves: [[2, 3, 4], [3, 2, 5]].map(([a, b, out]) => ({ out, up: (v) => v[a - 2] && !v[b - 2], down: (v) => v[b - 2] })),
    }),
    check(m) {
      const most = Math.max(Math.abs(m.amps('OUT1')), Math.abs(m.amps('OUT2')));
      if (most > 3.7) return { state: 'bad', text: `${write(most, 'A')}: more than the 3.6 A it can give for a moment. A real one switches off.` };
      return supplyCheck(6.5, 45, ['VM', 'GND'])(m);
    },
    foot: 'header6', pads: [1, 2, 3, 4, 5, 6],
  },
  motorDriverSmall: {
    ...SENSOR, name: 'Motor driver, two small ones', words: 'drv8833 h-bridge small motor coil electromagnet board', label: () => 'DRV8833',
    about: 'Two H-bridges for small motors or coils, both ways, up to 1.2 A each, already from 2.7 V. AIN1 high and AIN2 low: one way. Both high: the current goes on in a circle. Both low: it is let go. SLP has to be high.',
    symbol: box('DRV8833', { top: ['VM', 'SLP'], left: ['AIN1', 'AIN2', null, 'BIN1', 'BIN2'], right: ['AOUT1', 'AOUT2', null, 'BOUT1', 'BOUT2'], bottom: ['GND'], wide: 90 }),
    pins: ['VM', 'GND', 'SLP', 'AIN1', 'AIN2', 'BIN1', 'BIN2', 'AOUT1', 'AOUT2', 'BOUT1', 'BOUT2'], fields: [], values: {},
    model: () => B.driverBoard({
      pins: 11, plus: 0, minus: 1, least: 2.6, high: { volts: 0, ohms: 0.2 }, low: { volts: 0, ohms: 0.16 }, draws: 0.002,
      inputs: [{ pin: 2 }, { pin: 3 }, { pin: 4 }, { pin: 5 }, { pin: 6 }],
      halves: [[1, 2, 7], [2, 1, 8], [3, 4, 9], [4, 3, 10]].map(([a, b, out]) => ({ out, up: (v) => v[0] && v[a] && !v[b], down: (v) => v[0] && v[b] })),
    }),
    check(m) {
      const most = Math.max(...['AOUT1', 'AOUT2', 'BOUT1', 'BOUT2'].map((pin) => Math.abs(m.amps(pin))));
      if (most > 1.3) return { state: most > 2 ? 'bad' : 'careful', text: `${write(most, 'A')} through one output. It can take 1.2 A, and 2 A for a moment.` };
      return supplyCheck(2.7, 10.8, ['VM', 'GND'])(m);
    },
    foot: 'header11', pads: Array.from({ length: 11 }, (_, i) => i + 1),
  },
  motorDriverBig: {
    ...SENSOR, name: 'Motor driver, very strong', words: 'bts7960 ibt-2 h-bridge 43a strong motor board', label: () => 'BTS7960',
    about: 'One strong motor, both ways, up to 43 A for a moment. PWM on RPWM is forward, on LPWM backward. EN stands for R_EN and L_EN: connect both to 3.3 V. It needs a heat sink above about 10 A.',
    symbol: box('BTS7960', { top: ['VM', 'VCC'], left: ['RPWM', 'LPWM', 'EN'], right: ['OUT1', 'OUT2'], bottom: ['GND'], wide: 80 }),
    pins: ['VM', 'GND', 'VCC', 'RPWM', 'LPWM', 'EN', 'OUT1', 'OUT2'], fields: [], values: {},
    model: () => B.driverBoard({
      pins: 8, plus: 0, minus: 1, least: 5.5, high: { volts: 0, ohms: 0.008 }, low: { volts: 0, ohms: 0.008 },
      inputs: [{ pin: 3 }, { pin: 4 }, { pin: 5 }], halves: [[0, 6], [1, 7]].map(([way, out]) => ({ out, up: (v) => v[2] && v[way], down: (v) => v[2] && !v[way] })),
    }),
    check(m) {
      const most = Math.max(Math.abs(m.amps('OUT1')), Math.abs(m.amps('OUT2')));
      if (most > 43) return { state: 'bad', text: `${write(most, 'A')}: more than the 43 A it can give for a moment. A real one switches off.` };
      return supplyCheck(5.5, 27, ['VM', 'GND'])(m) ?? supplyCheck(3, 5.5)(m);
    },
    foot: 'header8', pads: [1, 2, 3, 4, 5, 6, 7, 8],
  },
  stepperDriver: {
    ...SENSOR, name: 'Stepper driver', words: 'a4988 step direction microstep', label: () => 'A4988',
    about: 'One pulse on STEP is one step, DIR says which way. It keeps the current in the coils right by itself. EN low or open: on.',
    symbol: box('A4988', { top: ['VDD', 'VM'], left: ['STEP', 'DIR', '~EN'], right: ['1A', '1B', '2A', '2B'], bottom: ['GND'], wide: 80 }),
    pins: ['VDD', 'GND', 'VM', 'STEP', 'DIR', '~EN', '1A', '1B', '2A', '2B'],
    fields: [choice('parts', 'One pulse is', [['1', 'a whole step'], ['2', '½ step'], ['4', '¼ step'], ['8', '⅛ step'], ['16', '1⁄16 step']]), slider('amps', 'Current', ' A', 0.1, 2, 0.05)],
    values: { parts: '1', amps: 0.35 }, model: (p) => B.stepperDriver(p),
    check: (m) => supplyCheck(3, 5.5, ['VDD', 'GND'])(m) ?? supplyCheck(8, 35, ['VM', 'GND'])(m),
    foot: 'header10', pads: Array.from({ length: 10 }, (_, i) => i + 1),
  },
  distanceSound: {
    ...SENSOR, name: 'Distance sensor, sound', words: 'hc-sr04 ultrasonic sonar distance', label: () => 'HC-SR04',
    about: 'A short pulse on TRIG, then ECHO is high for 58 µs per cm. Give it 3.3 V from a Pico: with 5 V its ECHO is too high for the Pico. (Very old ones only work with 5 V.)',
    symbol: box('HC-SR04', { top: ['VCC'], left: ['TRIG', 'ECHO'], bottom: ['GND'], wide: 80 }),
    pins: ['VCC', 'TRIG', 'ECHO', 'GND'], fields: [cm], values: { far: 50 }, model: (p) => B.soundDistance(() => far(p.far)), show: (m) => metres(m.device.feels()),
    bus: { kind: 'sonar', wires: ['TRIG', 'ECHO'] }, senses: 'distance', check: supplyCheck(3, 5.5), foot: 'header4', pads: [1, 2, 3, 4],
  },
  distanceLight: {
    ...SENSOR, name: 'Distance sensor, light', words: 'vl53l4cd vl53 tof laser distance i2c', label: () => 'VL53L4CD',
    about: 'Measures with invisible laser light, up to 1.3 m. Programs use the file vl53l4cd.py.',
    symbol: box('VL53L4CD', { top: ['VCC'], left: ['SDA', 'SCL'], bottom: ['GND'], wide: 80 }),
    pins: ['VCC', 'GND', 'SDA', 'SCL'], fields: [cm], values: { far: 30 }, model: (p) => B.busBoard(() => far(p.far), { draws: 0.02 }), show: (m) => metres(m.device.feels()),
    bus: i2c('lightDistance', () => 0x29), senses: 'distance', check: supplyCheck(2.6, 5.5), foot: 'header4', pads: [1, 2, 4, 3],
  },
  obstacle: {
    ...SENSOR, name: 'Obstacle sensor', words: 'infrared ir near obstacle', label: () => 'IR',
    about: 'OUT is low when something is nearer than the distance you set, and high when the way is free.',
    symbol: box('Obstacle', { top: ['VCC'], right: ['OUT'], bottom: ['GND'], wide: 80 }),
    pins: ['VCC', 'GND', 'OUT'], fields: [cm, slider('near', 'Near means', ' cm', 2, 30)], values: { far: 100, near: 10 },
    model: (p) => B.shareSensor(() => far(p.far), ({ metres: m }) => (m !== null && m * 100 < p.near ? 0 : 1), { ohms: 200 }), show: (m) => metres(m.device.feels()),
    senses: 'distance', check: supplyCheck(3, 5.5), foot: 'header3', pads: [1, 2, 3],
  },
  balance: {
    ...SENSOR, name: 'Balance sensor', words: 'mpu6050 mpu-6050 imu gyro acceleration tilt i2c', label: () => 'MPU-6050',
    about: 'Feels which way is down, and how fast it turns. Programs use the file mpu6050.py.',
    symbol: box('MPU-6050', { top: ['VCC'], left: ['SDA', 'SCL'], bottom: ['GND'], wide: 80 }),
    pins: ['VCC', 'GND', 'SDA', 'SCL'], fields: [slider('pitch', 'Leans forward', '°', -90, 90), slider('roll', 'Leans sideways', '°', -90, 90)], values: { pitch: 0, roll: 0 },
    model: (p) => B.busBoard(leaning(p)), bus: i2c('balance', () => 0x68), senses: 'balance', check: supplyCheck(2.6, 5.5), foot: 'header4', pads: [1, 2, 4, 3],
  },
  angleSensor: {
    ...SENSOR, name: 'Angle sensor', words: 'as5600 magnet encoder angle i2c', label: () => 'AS5600',
    about: 'Feels how far a small magnet above it has turned, in 4096 steps, without touching.',
    symbol: box('AS5600', { top: ['VCC'], left: ['SDA', 'SCL'], bottom: ['GND'], wide: 80 }),
    pins: ['VCC', 'GND', 'SDA', 'SCL'], fields: [slider('angle', 'The magnet is at', '°', 0, 359)], values: { angle: 0 },
    model: (p) => B.busBoard(() => ({ angle: p.angle })), show: (m) => `${Math.round(m.device.feels().angle)}°`, bus: i2c('angle', () => 0x36), senses: 'angle', check: supplyCheck(3, 5.5), foot: 'header4', pads: [1, 2, 4, 3],
  },
  lineSensor: {
    ...SENSOR, name: 'Line sensor', words: 'tcrt5000 tcrt1000 infrared black white line follower reflect', label: () => 'TCRT',
    about: 'Looks at the floor close below it. OUT is high over black and low over white.',
    symbol: box('Line', { top: ['VCC'], right: ['OUT'], bottom: ['GND'], wide: 80 }),
    pins: ['VCC', 'GND', 'OUT'], fields: [slider('dark', 'How dark it is below')], values: { dark: 10 },
    model: (p) => B.shareSensor(() => ({ dark: p.dark / 100 }), ({ dark }) => 0.06 + 0.86 * dark), show: (m) => `${Math.round(m.device.feels().dark * 100)}% dark`,
    senses: 'line', check: supplyCheck(3, 5.5), foot: 'header3', pads: [1, 2, 3],
  },
  forceSensor: {
    ...SENSOR, name: 'Force sensor', words: 'fsr pressure touch weight foot', letter: 'R', label: () => 'FSR',
    about: 'A resistor that conducts better the harder you press: about 6 kΩ at 10 N. Put 10 kΩ in line with it and measure in between.',
    symbol: box('Force', { left: ['1'], right: ['2'], wide: 60 }), pins: ['1', '2'], fields: [slider('newton', 'Pressed with', ' N', 0, 50)], values: { newton: 0 },
    model: (p) => B.forceSheet(() => ({ newton: p.newton })), show: (m) => `${write(m.device.feels().newton, 'N', 2)}`, senses: 'force', foot: 'header2', pads: [1, 2],
  },
  converter: {
    ...SENSOR, named: true, name: 'Voltage converter', words: 'buck step down 5v lm2596 power', label: (p) => `${p.volts} V`,
    about: 'Makes a steady lower voltage and wastes hardly anything. For a Pico: 5 V on VSYS. For servos: 5 or 6 V.',
    symbol: box('Converter', { left: ['IN'], right: ['OUT'], bottom: ['GND'], wide: 120 }), pins: ['IN', 'GND', 'OUT'],
    fields: [choice('volts', 'Gives', [['3.3', '3.3 V'], ['5', '5 V'], ['6', '6 V'], ['7.4', '7.4 V'], ['9', '9 V'], ['12', '12 V']])], values: { volts: '5' },
    model: (p) => B.converter(() => Number(p.volts), { most: 3 }),
    check(m) {
      const [vin, out] = [m.volts('IN', 'GND'), m.volts('OUT', 'GND')];
      if (vin > 36) return { state: 'bad', breaks: true, text: 'At most 35 V on IN.' };
      if (vin > 0.5 && vin < Number(m.values.volts) + 0.3) return { state: 'careful', text: `It can only make less, and it gets just ${write(vin, 'V')}.` };
      return -m.amps('OUT') > 3 || (vin > 4 && out < Number(m.values.volts) * 0.8) ? { state: 'careful', text: `Too much is asked of it: ${write(-m.amps('OUT'), 'A')}. It gives at most 3 A.` } : null;
    },
    gives: ['OUT'], foot: 'header3', pads: [1, 2, 3],
  },
  screen: {
    ...SENSOR, name: 'Small screen', words: 'oled ssd1306 display 128 64 text i2c', letter: 'DS', label: () => 'OLED',
    about: '128 × 64 dots, for text and simple pictures. Programs use the file ssd1306.py.',
    symbol: box('OLED', { top: ['VCC'], left: ['SDA', 'SCL', null, null], bottom: ['GND'], wide: 140 }),
    pins: ['VCC', 'GND', 'SDA', 'SCL'], fields: [], values: {}, model: () => B.busBoard(() => null, { draws: 0.02 }), bus: i2c('screen', () => 0x3c), check: supplyCheck(2.6, 5.5), foot: 'header4', pads: [2, 1, 4, 3],
  },
};
for (const kind of Object.values(MODULES)) if (kind.bus && kind.bus.kind !== 'sonar') kind.words += ' i2c';
