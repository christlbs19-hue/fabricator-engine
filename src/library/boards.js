// boards.js — controllers, drivers, sensors, power, screens and buttons.
// Weights without a source are estimates and say so (unsure).

import { block, box, rod, upright } from './solids.js';

const UP = [0, 0, 1];
const DOWN = [0, 0, -1];
const LIGHT = 'Weight is an estimate.';
const FLAT = [{ name: 'Flat', note: 'Give it a few millimetres of air if there are solder points below.', at: [0, 0, 0], dir: DOWN }];

/** Screw holes at all corners (±x, ±y) of a board, or at the places in a list. */
const at = (places, z, d, screw, length = 1.6) => places.map(([x, y]) => ({ at: [x, y, z], dir: UP, d, length, screw }));
/** Rows of solder points under a board, as flat blocks: it stands on them, not on its green plate. */
const solder = (high, ...rows) => rows.map(([x0, y0, x1, y1]) => box([x0, y0, 0], [x1, y1, high]));
const corners = (x, y) => [[-x, -y], [x, -y], [-x, y], [x, y]];

/** Adafruit's small sensor boards are all alike: board, two plugs at the ends, a chip. */
const qt = (depth, holeY, chip = [5, 5, 1.2]) => ({
  solid: [block([0, 0, 0], [25.4, depth, 1.6]), box([-12.6, -3, 1.6], [-7.7, 3, 4.5]), box([7.7, -3, 1.6], [12.6, 3, 4.5]), block([0, 0, 1.6], chip)],
  holes: at(corners(10.16, holeY), 1.6, 2.5, 2.5), puts: FLAT,
  passage: [box([-20, -3.5, 1.2], [-7.7, 3.5, 5]), box([7.7, -3.5, 1.2], [20, 3.5, 5])],
});
const ada = (product) => ({ by: 'Adafruit', from: 'adafruit', product });
const free = (by) => ({ by, from: 'freecad' });

export const BOARDS = [
  // ---- Controllers ----
  {
    id: 'pico', group: 'boards', name: 'Raspberry Pi Pico', words: 'pico rp2040 controller brain microcontroller python board', ...free('integrated-circuit'),
    about: 'The brain of most robots here. On the Circuit page you can program it in Python.', mass: 3,
    solid: [box([-24.9, -10.5, 0], [26.1, 10.5, 1]), box([-26.15, -3.8, 1], [-20.5, 3.8, 3.7]), box([-15, -5, 1], [5, 5, 2.4])],
    holes: at([[-22.9, -5.7], [24.1, -5.7], [-22.9, 5.7], [24.1, 5.7]], 1, 2.1, 2, 1), puts: FLAT,
    passage: [box([-46, -5.5, -1], [-24, 5.5, 6])], circuit: 'pico',
  },
  {
    id: 'arduino-nano', group: 'boards', name: 'Arduino Nano', words: 'arduino nano controller brain atmega', ...free('Almisuifre'), about: 'Small, well known, with pins to plug into a breadboard.', mass: 7,
    solid: [box([-23.15, -9, 8.6], [23.15, 9, 10.2]), box([-20, -9, 0], [20, -6.5, 8.6]), box([-20, 6.5, 0], [20, 9, 8.6]), box([14, -4.5, 10.2], [23.15, 4.5, 14]), box([-23, -4, 10.2], [-17, 4, 18.5])],
    holes: [], puts: FLAT,
  },
  {
    id: 'arduino-mega', group: 'boards', name: 'Arduino Mega', words: 'arduino mega 2560 controller brain many pins', ...free('obijuan'), about: 'Large, with very many pins.', mass: 37,
    solid: [box([-47.1, -26.6, 1.6], [54.4, 26.6, 3.6]), box([-54.4, 5.4, 3.6], [-37.9, 17.4, 14.1]), box([-49.2, -23.4, 0], [-34.7, -13.9, 14.8]), box([45.4, -20.4, 3.6], [50.5, 25.4, 11.9]), box([-24.7, 22.8, 3.6], [40, 25.4, 11.9]), box([-20, -25.4, 3.6], [43, -22.8, 11.9])],
    holes: at([[18.8, 8.8], [18.8, -19.1], [49.2, -24.2], [-32, 24.1], [-33.3, -24.2], [42.9, 24.1]], 3.6, 3.2, 3, 2), puts: FLAT,
    passage: [box([-75, 5, 3], [-50, 18, 15]), box([-72, -24, -1], [-47, -13, 15])],
  },
  {
    id: 'esp32', group: 'boards', name: 'ESP32 board', words: 'esp32 wifi bluetooth devkit controller brain', ...free('Charles Fox'), about: 'A fast controller with Wi-Fi and Bluetooth.', mass: 10, unsure: LIGHT,
    solid: [box([-25.2, -14.1, 8.5], [26.2, 14.1, 10.1]), box([0.8, -9, 10.1], [26.2, 9, 13.2]), box([-19.5, -14, 0], [18.6, -11.4, 8.5]), box([-19.5, 11.4, 0], [18.6, 14, 8.5]), box([-26.2, -3.8, 10.1], [-20.4, 3.8, 12.7])],
    holes: [], puts: FLAT, passage: [box([-48, -5.5, 8.5], [-25, 5.5, 14.5])],
  },
  {
    id: 'feather', group: 'boards', name: 'Feather RP2040', words: 'feather adafruit rp2040 controller brain battery lipo charger', ...ada(4884), about: 'Like a Pico, with a battery plug and charger on board.', mass: 5,
    solid: [box([-24.8, -11.4, 0], [26, 11.4, 1.6]), box([-26, -4.5, 0.7], [-18.1, 4.5, 4.9]), box([-17.9, 3.4, 1.6], [-10, 11, 6.4]), box([6.1, -3.5, 1.6], [13.1, 3.5, 2.6])],
    holes: [...at([[23.4, 8.9], [23.4, -8.9]], 1.6, 2.54, 2.5), ...at([[-22.3, 8.9], [-22.3, -8.9]], 1.6, 2.5, 2.5)], puts: FLAT, passage: [box([-46, -5.5, -0.5], [-24, 5.5, 6])],
  },
  {
    id: 'pi-4', group: 'boards', name: 'Raspberry Pi 4', words: 'raspberry pi 4 computer linux camera vision brain', ...free('integrated-circuit'), about: 'A complete small computer. For cameras and heavy thinking.', mass: 46,
    solid: [box([-41.9, -26.8, 1.9], [43.1, 29.2, 3.7]), box([24.7, 10.9, 3.7], [46.3, 27.1, 17.2]), box([28.6, -25.4, 3.7], [46.4, -10.1, 19.2]), box([28.6, -7.5, 3.7], [46.4, 7.8, 19.2]), box([-20.2, -1.6, 3.7], [-5.2, 13.4, 6]), box([-34, 22, 3.7], [17, 27, 12]), ...solder(1.9, [-34, 22, 17, 27], [28, -25, 40, 26])],
    holes: at([[19.6, -23.2], [-38.4, -23.2], [19.6, 25.8], [-38.4, 25.8]], 3.7, 2.7, 2.5, 1.8), puts: FLAT, passage: [box([43, -27, 1], [70, 28, 20])],
  },
  {
    id: 'pi-camera', group: 'sensors', name: 'Camera for Raspberry Pi', words: 'camera eye vision picture wide angle', ...free('Peter Burda'), about: 'Wide view of 170°. Only for a Raspberry Pi, not for a Pico.', mass: 12, unsure: LIGHT,
    solid: [box([-12.5, -13.5, 8], [12.5, 10.5, 9]), upright(0, 1.5, 0, 24, 21)],
    holes: at([[10.5, 8.5], [-10.5, 8.5], [-10.5, -5], [10.5, -5]], 9, 2.5, 2, 1), puts: [{ name: 'Flat', at: [0, 0, 8], dir: DOWN }],
  },
  {
    id: 'breadboard', group: 'boards', name: 'Breadboard, half size', words: 'breadboard prototype wires', ...ada(64), about: 'To try circuits without soldering.', mass: 40, unsure: LIGHT,
    solid: [block([0, 0, 0], [85, 55, 9.7])], holes: [], puts: FLAT,
  },
  // ---- Drivers ----
  {
    id: 'servo-board', group: 'drivers', name: 'Servo board, 16 servos', words: 'pca9685 servo driver board i2c pwm 16', ...ada(815), about: 'Lets a Pico drive 16 servos with only two wires. The walking robot uses two of these.', mass: 9, unsure: LIGHT,
    solid: [block([0, 0, 0], [62.2, 25.4, 1.6]), box([-25, -12.7, 1.6], [25, -4, 11]), box([-5, 3, 1.6], [5, 12, 12.1])],
    holes: at(corners(27.94, 9.5), 1.6, 2.5, 2.5), puts: FLAT, circuit: 'servoBoard',
  },
  {
    id: 'driver-l298n', group: 'drivers', name: 'Motor driver L298N', words: 'l298n motor driver h-bridge two motors', ...free('Charles Fox'), about: 'Drives two motors both ways. Old and warm: it keeps about 2 V for itself.', mass: 27,
    solid: [box([-21.5, -21.5, 1.4], [21.5, 21.5, 3]), box([-11.5, 1.5, 3], [11.5, 17.5, 28]), box([-10, -3.5, 3], [10, 1.5, 18.7]), box([-18, -21, 3], [-2.8, -13.4, 13]), box([-21, -8.5, 3], [-13.4, 1.7, 13]), box([13.4, -8.5, 3], [21, 1.7, 13]), ...solder(1.4, [-10, -3, 10, 1], [-18, -21, -3, -14], [-21, -8, -14, 1], [14, -8, 21, 1])],
    holes: at(corners(18.5, 18.5), 3, 3.2, 3), puts: FLAT, circuit: 'motorDriver',
  },
  {
    id: 'driver-drv8871', group: 'drivers', name: 'Motor driver DRV8871', words: 'drv8871 motor driver h-bridge one motor strong', ...ada(3190), about: 'One motor, both ways, up to 3.6 A for a moment, and it hardly gets warm.', mass: 4, unsure: LIGHT,
    solid: [box([-10.2, -12.1, 2], [10.2, 12.1, 3.6]), box([-7.9, 4.5, 0], [7.7, 11.8, 12.1]), box([0.6, -4.2, 3.6], [8, 2.4, 9.2])],
    holes: at([[-7.6, -9.5], [7.6, -9.5]], 3.6, 2.5, 2.5), puts: FLAT, circuit: 'motorDriverOne',
  },
  {
    id: 'driver-drv8833', group: 'drivers', name: 'Small motor driver DRV8833', words: 'drv8833 motor driver h-bridge two small motors coils electromagnets', from: 'own', about: 'Two H-bridges for small motors or your own coils: both ways, up to 1.2 A each, already from 2.7 V.', mass: 1.5,
    solid: [block([0, 0, 0], [26, 18, 1.6], '#1f3a5f'), block([0, 0, 1.6], [5, 6.5, 1.1], '#20242a'), block([-8, -6, 1.6], [3, 1.6, 0.6], '#d9d9d9'), block([8, -6, 1.6], [3, 1.6, 0.6], '#d9d9d9')],
    holes: [], puts: FLAT, circuit: 'motorDriverSmall', unsure: 'Drawn by us in the size of a common board. Yours can be a bit different.',
  },
  {
    id: 'driver-a4988', group: 'drivers', name: 'Stepper driver A4988', words: 'a4988 stepper driver step direction', ...ada(6109), about: 'Makes a stepper motor step: one pulse, one step.', mass: 5, unsure: LIGHT,
    solid: [box([-13.3, -12.1, 1.9], [13.3, 12.1, 3.5]), box([-7.8, 5.1, 0], [7.8, 11.3, 12]), box([-12.6, -1.1, 3.5], [-7.6, 3.9, 8.6]), box([-2.2, -2.5, 3.5], [3, 2.7, 4.4])],
    holes: at(corners(10.8, 9.5).slice(0, 2), 3.5, 2.5, 2.5), puts: FLAT, circuit: 'stepperDriver',
  },
  {
    id: 'driver-bts7960', group: 'drivers', name: 'Strong motor driver BTS7960', words: 'bts7960 ibt-2 43a motor driver h-bridge strong one motor', from: 'own', about: 'Drives one strong motor both ways, up to 43 A for a moment. Its heat sink sits below.', mass: 66,
    solid: [block([0, 0, 0], [50, 50, 28], '#aeb6bf'), block([0, 0, 28], [50, 50, 1.6], '#a3262e'), block([0, -20, 29.6], [36, 9, 11], '#2f6d3a'), block([0, 21, 29.6], [10, 5, 9], '#20242a')],
    holes: at(corners(22, 22), 29.6, 3.2, 3), puts: FLAT, circuit: 'motorDriverBig', unsure: 'Typical for this kind, not one real product. Weight is an estimate.',
  },
  {
    id: 'driver-esc', group: 'drivers', name: 'Brushless driver (ESC) 30 A', words: 'esc brushless driver speed controller bldc drone', from: 'own', about: 'Drives one brushless motor. Takes the same signal as a servo.', mass: 25,
    solid: [block([0, 0, 0], [45, 24, 9], '#20242a'), block([0, 0, 9], [30, 14, 0.4], '#d9d9d9')], holes: [], puts: FLAT, unsure: 'Typical for this kind, not one real product.',
  },
  {
    id: 'relay', group: 'drivers', name: 'Relay', words: 'relay switch coil magnet', by: 'KiCad contributors', from: 'kicad', about: 'A switch moved by a magnet: a small current turns a large one on or off.', mass: 10,
    solid: [block([0, 0, 3.4], [19.6, 15.4, 15.6])], holes: [], puts: [{ name: 'Flat', at: [0, 0, 3.4], dir: DOWN }], circuit: 'relay',
  },
  // ---- Sensors ----
  {
    id: 'distance-sound', group: 'sensors', name: 'Distance sensor HC-SR04', words: 'ultrasonic distance sonar hc-sr04 eyes sensor', ...free('Javier Castellanos'), about: 'Measures how far away something is, with sound: 2 cm to 4 m.', mass: 8.5,
    solid: [box([-22.5, -8, 3.5], [22.5, 13, 5.5]), upright(-13.5, 2.5, 5.5, 16, 11), upright(13.5, 2.5, 5.5, 16, 11), box([-5, -13, 0], [5, -5, 3.5])],
    holes: at([[-20.5, -6], [20.5, 11]], 5.5, 2, 2, 2), puts: [{ name: 'Flat', at: [0, 2.5, 3.5], dir: DOWN }, { name: 'Eyes through', at: [0, 2.5, 5.5], dir: UP }], passage: [box([-6, -24, -1], [6, -8, 5])],
    sensor: { type: 'distance', at: [0, 2.5, 17], dir: UP, least: 0.02, most: 4, cone: 15 }, circuit: 'distanceSound',
  },
  {
    id: 'distance-light', group: 'sensors', name: 'Distance sensor VL53L4CD', words: 'tof laser distance vl53 light sensor', ...ada(5396), about: 'Measures distance with invisible laser light: 1 mm to 1.3 m, small and exact.', mass: 2, unsure: LIGHT,
    ...qt(17.78, 6.35, [2.4, 4.4, 1.4]), sensor: { type: 'distance', at: [0, 0, 3.1], dir: UP, least: 0.001, most: 1.3, cone: 9 }, circuit: 'distanceLight',
  },
  {
    id: 'distance-infrared', group: 'sensors', name: 'Obstacle sensor (infrared)', words: 'ir infrared obstacle distance sharp sensor', from: 'own', about: 'Says only “something is near” or “nothing there”. Cheap and quick.', mass: 5,
    solid: [block([0, 0, 0], [32, 14, 1.6], '#1f4e8c'), rod([16, -3, 4], [1, 0, 0], 5, 6, { color: '#e8edf3' }), rod([16, 3, 4], [1, 0, 0], 5, 6, { color: '#20242a' }), block([14, 0, 1.6], [4, 11, 5], '#20242a')],
    holes: at([[2, 0]], 1.6, 3.2, 3), puts: FLAT, sensor: { type: 'distance', at: [22, 0, 4], dir: [1, 0, 0], least: 0.02, most: 0.3, cone: 10, near: 0.1 }, circuit: 'obstacle', unsure: 'Typical for this kind, not one real product.',
  },
  {
    id: 'balance-bno085', group: 'sensors', name: 'Balance sensor BNO085', words: 'imu gyro accelerometer tilt balance bno085 sensor', ...ada(4754), about: 'Feels which way is down and how fast it turns. It does the calculating itself.', mass: 2.6, unsure: LIGHT,
    ...qt(22.86, 8.9), sensor: { type: 'balance', at: [0, 0, 1.6] }, circuit: 'balance',
  },
  {
    id: 'balance-bno055', group: 'sensors', name: 'Balance sensor BNO055', words: 'imu gyro accelerometer tilt balance bno055 sensor', ...ada(4646), about: 'The older brother of the BNO085, easy to use.', mass: 2.4, unsure: LIGHT,
    ...qt(20.32, 7.62), sensor: { type: 'balance', at: [0, 0, 1.6] }, circuit: 'balance',
  },
  {
    id: 'balance-6dof', group: 'sensors', name: 'Balance sensor, 6 directions', words: 'imu gyro accelerometer tilt balance lsm6ds mpu6050 sensor', ...ada(4502), about: 'Gravity and turning, raw. Your program does the calculating.', mass: 2, unsure: LIGHT,
    ...qt(17.78, 6.35), sensor: { type: 'balance', at: [0, 0, 1.6] }, circuit: 'balance',
  },
  { id: 'compass', group: 'sensors', name: 'Compass MMC5603', words: 'compass magnetometer north heading sensor', ...ada(5579), about: 'Finds north. Keep it far from motors: they are magnets too.', mass: 2, unsure: LIGHT, ...qt(17.78, 6.35, [1, 1, 1]) },
  {
    id: 'angle-as5600', group: 'sensors', name: 'Angle sensor AS5600', words: 'encoder angle magnet as5600 hall joint sensor', ...ada(6357), about: 'Feels how far a small magnet above it has turned: 4096 steps, without touching.', mass: 2, unsure: LIGHT,
    ...qt(17.78, 6.35, [5, 4, 1.5]), sensor: { type: 'angle', at: [0, 0, 3.1], dir: UP }, circuit: 'angleSensor',
  },
  {
    id: 'knob-digital', group: 'controls', name: 'Turning knob (encoder)', words: 'rotary encoder knob turn dial input', ...ada(5880), about: 'Turns on and on, and counts the clicks.', mass: 9, unsure: LIGHT,
    solid: [block([0, 0, 3], [25.4, 25.4, 1.5]), box([7.7, -3, 0], [12.6, 3, 3]), box([-12.6, -3, 0], [-7.7, 3, 3]), block([0, 0, 4.5], [13, 13, 6.5]), upright(0, 0, 11, 7, 6), upright(0, 0, 17, 6, 8.9)], holes: at(corners(10.16, 10.16), 4.5, 2.5, 2.5, 1.5),
    puts: [{ name: 'Flat', at: [0, 0, 0], dir: DOWN }, { name: 'Knob through', at: [0, 0, 11], dir: UP }],
  },
  {
    id: 'potentiometer', group: 'controls', name: 'Knob (potentiometer)', words: 'potentiometer pot knob analog angle turn', ...ada(562), about: 'A knob whose position a Pico can measure. Also a cheap angle sensor for a joint.', mass: 9, unsure: LIGHT,
    solid: [upright(0, 3.93, 0, 17, 9.2), box([-8.75, -8.1, 6], [8.75, 4, 7.7]), upright(0, 3.93, 9.2, 6.3, 6.6)], holes: [],
    moves: { solid: [upright(0, 3.93, 15.8, 6, 9)], at: [0, 3.93, 16.3], axis: UP, range: 300, drag: 0.003 }, sensor: { type: 'knob', range: 300 },
    puts: [{ name: 'Knob through', at: [0, 3.93, 9.2], dir: UP }, { name: 'Standing', at: [0, 3.93, 0], dir: DOWN }], passage: [upright(0, 3.93, 9, 7.2, 8)], circuit: 'potentiometer',
  },
  { id: 'current-ina219', group: 'sensors', name: 'Current sensor INA219', words: 'current voltage power measure ina219 sensor', ...ada(904), about: 'Measures how much current flows, for example to see a motor getting stuck.', mass: 2.5, unsure: LIGHT, ...qt(20.32, 7.62) },
  {
    id: 'line-tcrt', group: 'sensors', name: 'Line sensor TCRT1000', words: 'line follower infrared reflect black white tcrt sensor', ...ada(5913), about: 'Sees dark and light close below it. Use two or more to follow a line.', mass: 2, unsure: LIGHT,
    solid: [box([-12.7, -8.9, 0.6], [12.7, 8.9, 2.2]), box([-12.4, -4.9, 2.2], [-4.8, 4.9, 7]), box([0.9, -2.5, 2.2], [5.9, 2.5, 4.9])], holes: at([[10.1, 6.3], [10.1, -6.3]], 2.2, 2.5, 2.5),
    puts: [{ name: 'Flat', at: [0, 0, 0.6], dir: DOWN }], sensor: { type: 'line', at: [3.4, 0, 5], dir: UP, most: 0.02 }, circuit: 'lineSensor',
  },
  { id: 'color-apds', group: 'sensors', name: 'Colour and gesture APDS9960', words: 'color colour gesture light near apds sensor', ...ada(3595), about: 'Sees colours, brightness and a hand that waves.', mass: 2, unsure: LIGHT, ...qt(17.78, 6.35, [2.4, 4, 1.3]) },
  {
    id: 'air-bme280', group: 'sensors', name: 'Air sensor BME280', words: 'temperature humidity pressure weather height bme280 sensor', ...ada(2652), about: 'Temperature, humidity and air pressure.', mass: 1.5, unsure: LIGHT,
    solid: [block([0, 0, 0], [17.8, 19, 1.6]), block([0, 1, 1.6], [14, 8, 1.4])], holes: at([[-6.3, 7], [6.3, 7]], 1.6, 2.2, 2), puts: FLAT,
  },
  {
    id: 'thermal-camera', group: 'sensors', name: 'Heat camera AMG8833', words: 'thermal infrared heat camera people amg8833 sensor', ...ada(3538), about: 'Sees warmth in 8 × 8 points, for example a person.', mass: 3, unsure: LIGHT,
    solid: [block([0, 0, 0], [25.4, 25.4, 1.6]), block([0, 0, 1.6], [11.6, 8, 4.3])], holes: at(corners(10.16, 10.16), 1.6, 2.54, 2.5), puts: FLAT,
  },
  {
    id: 'gps', group: 'sensors', name: 'GPS receiver', words: 'gps position satellite outside sensor', ...ada(4415), about: 'Knows where it is, outdoors, within a few metres.', mass: 6, unsure: LIGHT,
    solid: [block([0, 0, 4], [25.4, 25.4, 1.6]), box([-9.3, -7.5, 0], [9.2, 7.5, 4]), box([-5, -4.2, 5.6], [5, 5.8, 12])], holes: at(corners(10.16, 10.16), 5.6, 2.5, 2.5), puts: FLAT,
  },
  {
    id: 'microphone', group: 'sensors', name: 'Microphone', words: 'microphone sound hear listen i2s sensor', ...ada(6049), about: 'Hears sound.', mass: 1, unsure: LIGHT,
    solid: [block([0, 0, 0], [16.5, 12.7, 1.6]), block([0, 0, 1.6], [4, 3, 1])], holes: at([[-5.7, 3.8], [5.7, 3.8]], 1.6, 2.4, 2), puts: FLAT,
  },
  {
    id: 'limit-switch', group: 'sensors', name: 'End switch', words: 'limit end micro switch bump touch contact button', ...ada(817), about: 'Clicks when something presses its button. For “that’s far enough” or as a bumper.', mass: 6,
    solid: [box([-18.9, -7.8, 0], [8.9, 11.1, 10.3]), box([8.9, -3.9, 2.8], [18.9, 2.6, 7.5]), box([-3.9, -11.1, 2.8], [5.1, -7.8, 7.5])], holes: at([[-16.1, -5], [6.1, 5.2]], 10.3, 3.1, 3, 10.3), puts: FLAT,
    sensor: { type: 'touch', at: [0.6, -11.1, 5.1], dir: [0, -1, 0], size: [9, 5], travel: 0.001 }, circuit: 'button',
  },
  {
    id: 'touch-foot', group: 'sensors', name: 'Force sensor (round)', words: 'fsr force pressure foot touch weight sensor', from: 'own', about: 'A thin sheet that feels how hard it is pressed, for example under a foot.', mass: 0.5,
    solid: [upright(0, 0, 0, 18.3, 0.5, { color: '#2a2d33' }), box([-38, -3, 0], [-8, 3, 0.4], '#c8ccd2')], holes: [], puts: FLAT, sensor: { type: 'force', at: [0, 0, 0.5], dir: UP, size: 12.7, most: 100 }, circuit: 'forceSensor', unsure: 'Typical for this kind, not one real product.',
  },
  {
    id: 'load-cell', group: 'sensors', name: 'Weighing bar 5 kg', words: 'load cell weight scale force hx711 sensor', from: 'own', about: 'An aluminium bar that bends a tiny bit, so you can weigh with it.', mass: 30,
    solid: [box([-40, -6.35, 0], [40, 6.35, 12.7], '#c3c8ce')], holes: [-35, -20, 20, 35].map((x) => ({ at: [x, 0, 12.7], dir: UP, d: x < 0 ? 4 : 5, length: 12.7, screw: x < 0 ? 4 : 5, tapped: true })), puts: FLAT, unsure: 'Common size, not one real product.',
  },
  {
    id: 'lidar', group: 'sensors', name: 'Laser scanner (lidar)', words: 'lidar laser scanner map navigation 360 distance sensor', from: 'own', about: 'Turns and measures distances all around, so a robot can draw a map.', mass: 170,
    solid: [box([-48, -35, 0], [35, 35, 20], '#20242a'), upright(0, 0, 20, 70, 21, { color: '#2f353d' })], holes: at([[-40, -28], [-40, 28], [28, -28], [28, 28]], 0, 2.5, 2.5, 5).map((h) => ({ ...h, dir: DOWN, tapped: true })), puts: FLAT,
    sensor: { type: 'distance', at: [0, 0, 34], dir: [1, 0, 0], least: 0.12, most: 12, around: true }, unsure: 'Common size, not one real product.',
  },
  {
    id: 'motion-pir', group: 'sensors', name: 'Motion sensor PIR', words: 'pir motion people warm movement hc-sr501 sensor', from: 'own', about: 'Notices moving warmth: people and animals, up to about 7 m.', mass: 6,
    solid: [block([0, 0, 0], [32, 24, 1.6], '#2c6b3f'), upright(0, 0, 1.6, 23, 14, { color: '#eef1f4' })], holes: at([[-14, 0], [14, 0]], 1.6, 2, 2), puts: FLAT, unsure: 'Common size, not one real product.',
  },
  // ---- Power ----
  {
    id: 'battery-18650', group: 'power', name: 'Battery 18650', words: 'battery cell lithium li-ion 18650 power', ...ada(1781), about: 'The round lithium cell of many robots: 3.7 V, 2200 mAh. Never short it.', mass: 46,
    solid: [rod([-34.5, 0, 9], [1, 0, 0], 18, 69)], holes: [], puts: [{ name: 'Lying', at: [0, 0, 0], dir: DOWN }], battery: { volts: 3.7, ampHours: 2.2, ohms: 0.07 }, circuit: 'battery',
  },
  {
    id: 'holder-18650', group: 'power', name: 'Holder for one 18650', words: 'battery holder case 18650', by: 'KiCad contributors', from: 'kicad', about: 'So that you can take the battery out again.', mass: 8, unsure: LIGHT,
    solid: [box([-43.2, -10.3, 3.6], [43.2, 10.3, 6]), box([-43.2, -10.3, 6], [-37, 10.3, 19.8]), box([37, -10.3, 6], [43.2, 10.3, 19.8]), box([-37, -10.3, 6], [37, -9.4, 14]), box([-37, 9.4, 6], [37, 10.3, 14])], holes: [], puts: [{ name: 'Flat', at: [0, 0, 3.6], dir: DOWN }],
  },
  {
    id: 'battery-lipo-500', group: 'power', name: 'Flat battery 500 mAh', words: 'battery lipo lithium flat small', ...ada(1578), about: '3.7 V, light and flat. Don’t press or pierce it.', mass: 10.5,
    solid: [block([0, 0, 0], [36, 29, 4.75])], holes: [], puts: FLAT, battery: { volts: 3.7, ampHours: 0.5, ohms: 0.15 }, circuit: 'battery',
  },
  {
    id: 'battery-lipo-2000', group: 'power', name: 'Flat battery 2000 mAh', words: 'battery lipo lithium flat', ...ada(2011), about: '3.7 V, lasts four times as long as the small one.', mass: 34,
    solid: [block([0, 0, 0], [60, 37, 7.5])], holes: [], puts: FLAT, battery: { volts: 3.7, ampHours: 2, ohms: 0.1 }, circuit: 'battery',
  },
  {
    id: 'battery-2s', group: 'power', name: 'Battery pack 7.4 V', words: 'battery lipo 2s pack robot strong', from: 'own', about: 'Two lithium cells in a row, 2200 mAh. Strong enough for many servos.', mass: 120,
    solid: [block([0, 0, 0], [105, 33, 16], '#2f5fa8')], holes: [], puts: FLAT, battery: { volts: 7.4, ampHours: 2.2, ohms: 0.03 }, unsure: 'Common size, not one real product.', circuit: 'battery',
  },
  {
    id: 'battery-3s', group: 'power', name: 'Battery pack 11.1 V', words: 'battery lipo 3s pack robot drone strong', from: 'own', about: 'Three lithium cells in a row, 2200 mAh.', mass: 180,
    solid: [block([0, 0, 0], [105, 33, 24], '#2f5fa8')], holes: [], puts: FLAT, battery: { volts: 11.1, ampHours: 2.2, ohms: 0.045 }, unsure: 'Common size, not one real product.', circuit: 'battery',
  },
  {
    id: 'battery-4s', group: 'power', name: 'Battery pack 14.8 V', words: 'battery lipo 4s pack robot drone strong', from: 'own', about: 'Four lithium cells in a row, 5000 mAh. For strong motors.', mass: 480,
    solid: [block([0, 0, 0], [138, 43, 31], '#2f5fa8')], holes: [], puts: FLAT, battery: { volts: 14.8, ampHours: 5, ohms: 0.04 }, unsure: 'Common size, not one real product.', circuit: 'battery',
  },
  {
    id: 'battery-6s', group: 'power', name: 'Battery pack 22.2 V', words: 'battery lipo 6s 24v pack robot drone strong', from: 'own', about: 'Six lithium cells in a row, 5000 mAh. For 24 V motors, like the joints of walking robots.', mass: 720,
    solid: [block([0, 0, 0], [145, 45, 48], '#2f5fa8')], holes: [], puts: FLAT, battery: { volts: 22.2, ampHours: 5, ohms: 0.05 }, unsure: 'Common size, not one real product.', circuit: 'battery',
  },
  {
    id: 'battery-9v', group: 'power', name: 'Battery 9 V', words: 'battery 9v block', ...ada(1321), about: 'Weak: fine for a sensor, not for motors.', mass: 46,
    solid: [box([-20.7, -13, 0], [24.2, 13, 17]), rod([-24.2, -7.4, 8.6], [1, 0, 0], 7, 3.5), rod([-24.2, 7.4, 8.6], [1, 0, 0], 7, 3.5)], holes: [], puts: FLAT, battery: { volts: 9, ampHours: 0.5, ohms: 1.7 }, circuit: 'battery',
  },
  {
    id: 'battery-aa', group: 'power', name: 'Battery AA', words: 'battery aa mignon penlight', ...free('Simon Rozman'), about: '1.5 V. Four in a row give 6 V for servos and yellow motors.', mass: 23,
    solid: [rod([-25.2, 0, 7.15], [1, 0, 0], 14.3, 49.2), rod([24, 0, 7.15], [1, 0, 0], 5.5, 1.2)], holes: [], puts: [{ name: 'Lying', at: [0, 0, 0], dir: DOWN }], battery: { volts: 1.5, ampHours: 2.5, ohms: 0.15 }, circuit: 'battery',
  },
  {
    id: 'battery-4aa', group: 'power', name: 'Box with four AA', words: 'battery box holder aa 4 6v case', from: 'own', about: 'Four AA batteries in a row: 6 V. Safe and easy to buy.', mass: 110,
    solid: [block([0, 0, 0], [62, 58, 15], '#22262c')], holes: [], puts: FLAT, battery: { volts: 6, ampHours: 2.5, ohms: 0.6 }, unsure: 'Common size, not one real product.', circuit: 'battery',
  },
  {
    id: 'converter-lm2596', group: 'power', name: 'Voltage converter LM2596', words: 'buck converter step down regulator power 5v lm2596', ...free('Charles Fox'), about: 'Makes a lower voltage from a higher one, up to 3 A. Set it with a screw.', mass: 11, unsure: LIGHT,
    solid: [block([0, 0, 0], [43.2, 21, 1.6]), upright(-17.1, 0.1, 1.6, 8, 12), upright(17, -0.4, 1.6, 8, 12), box([-0.5, -9.5, 1.6], [11.5, 2.5, 8.6]), box([2.2, 4.2, 1.6], [11.6, 9, 12.4])], holes: at([[14.2, -8.2], [-14.9, 8.1]], 1.6, 3, 3), puts: FLAT, circuit: 'converter',
  },
  {
    id: 'converter-5v', group: 'power', name: 'Voltage converter 5 V, small', words: 'buck converter step down regulator 5v mpm3610', ...ada(4739), about: '5 V from up to 21 V, 1.2 A.', mass: 1.5, unsure: LIGHT,
    solid: [block([0, 0, 0], [10.2, 17.1, 1.6]), box([-4.2, -2.5, 1.6], [0.8, 0.5, 3.2])], holes: at([[0, 6]], 1.6, 2.5, 2.5), puts: FLAT, circuit: 'converter',
  },
  {
    id: 'charger-lipo', group: 'power', name: 'Battery charger', words: 'lipo charger usb battery charge', ...ada(1904), about: 'Charges one lithium cell from USB.', mass: 3, unsure: LIGHT,
    solid: [box([-9.8, -9.5, 0], [10.5, 9.5, 1.6]), box([2.4, -4, 1.6], [10, 4, 6.4]), box([-10.5, -4.4, 1.3], [-4.9, 4.4, 4.3])], holes: at([[-7.3, -7], [8, -7], [8, 7], [-7.3, 7]], 1.6, 2.5, 2.5), puts: FLAT, passage: [box([-32, -5.5, -0.5], [-9, 5.5, 6])],
  },
  {
    id: 'switch-rocker', group: 'controls', name: 'Main switch', words: 'switch rocker on off power', ...free('AngelLM'), about: 'To switch the whole robot off. Clicks into a round hole of 20 mm.', mass: 8, unsure: LIGHT,
    solid: [upright(0, 0, 8.1, 19.6, 14.5), upright(0, 0, 22.6, 23, 2), block([0, 0, 0], [15, 4.8, 8.1]), block([0, 0, 24.6], [12, 12, 3])], holes: [], puts: [{ name: 'Through a hole', at: [0, 0, 22.6], dir: DOWN }], circuit: 'switch',
  },
  {
    id: 'emergency-stop', group: 'controls', name: 'Emergency stop', words: 'emergency stop button red safety', ...free('AngelLM'), about: 'The big red button. Every strong robot should have one.', mass: 90, unsure: LIGHT,
    solid: [block([0, 0, 0], [30.4, 37.8, 45]), upright(0, 0, 45, 58, 3), upright(0, 0, 48, 27.6, 10), upright(0, 0, 58, 39, 18.5)], holes: [], puts: [{ name: 'Through a hole', at: [0, 0, 45], dir: DOWN }], circuit: 'switch',
  },
  {
    id: 'plug-xt60', group: 'power', name: 'Power plug XT60', words: 'plug connector battery xt60 power', by: 'KiCad contributors', from: 'kicad', about: 'For battery packs, up to 60 A. It only fits one way round.', mass: 4, unsure: LIGHT,
    solid: [block([0, 0, 4.5], [15.9, 8.1, 16]), upright(3.6, 0, 0, 4.4, 4.5), upright(-3.6, 0, 0, 4.4, 4.5)], holes: [], puts: [{ name: 'Standing', at: [0, 0, 4.5], dir: DOWN }],
  },
  {
    id: 'terminal-2', group: 'power', name: 'Screw terminal', words: 'terminal block screw wire connector', ...free('obijuan'), about: 'Holds two wires with screws.', mass: 2, unsure: LIGHT,
    solid: [block([0, 0, 3.8], [8.3, 10.6, 10])], holes: [], puts: [{ name: 'Flat', at: [0, 0, 3.8], dir: DOWN }],
  },
  // ---- Screens, light and sound, controls ----
  {
    id: 'screen-oled', group: 'controls', name: 'Small screen (OLED)', words: 'screen display oled 128 64 ssd1306 text', ...ada(938), about: '128 × 64 dots, easy to read. For texts, numbers and small faces.', mass: 6, unsure: LIGHT,
    solid: [box([-17.8, -16.5, 3], [17.8, 16.5, 4.5]), box([-17.2, -11.6, 4.5], [17.2, 11.4, 6.5]), box([-17.3, -3, 0], [-12.4, 3, 3]), box([12.4, -3, 0], [17.3, 3, 3])], holes: at(corners(15.24, 13.97), 4.5, 2.5, 2.5, 1.5), puts: FLAT, circuit: 'screen',
  },
  {
    id: 'screen-lcd', group: 'controls', name: 'Text screen 20 × 4', words: 'screen display lcd text 2004 blue', ...free('obijuan'), about: 'Four lines of 20 letters.', mass: 75, unsure: LIGHT,
    solid: [box([-49.1, -30, 2.6], [49.1, 30, 4.2]), box([-48.5, -19.9, 4.2], [48.5, 19.9, 13.4])], holes: at(corners(46.4, 27.4), 4.2, 3.4, 3), puts: [{ name: 'Flat', at: [0, 0, 2.6], dir: DOWN }, { name: 'Window', at: [0, 0, 4.2], dir: UP }],
  },
  {
    id: 'light-ring', group: 'controls', name: 'Light ring, 16 colours', words: 'neopixel led ring light ws2812', ...ada(1463), about: '16 lights, each in any colour, with one wire.', mass: 4, unsure: LIGHT,
    solid: [upright(0, 0, 0, 44.4, 1.6, { bore: 31.75 }), upright(0, 0, 1.6, 41, 1.6, { bore: 32 })], holes: [], puts: FLAT,
  },
  {
    id: 'light-stick', group: 'controls', name: 'Light strip, 8 colours', words: 'neopixel led stick light ws2812', ...ada(1426), about: 'Eight lights in a row, each in any colour.', mass: 3, unsure: LIGHT,
    solid: [block([0, 0, 0], [50.8, 10.2, 1.6]), block([0, -1, 1.6], [49, 5, 1])], holes: at([[12.7, 3], [-12.7, 3]], 1.6, 2.2, 2), puts: FLAT,
  },
  {
    id: 'speaker', group: 'controls', name: 'Speaker 40 mm', words: 'speaker sound music voice', ...ada(3968), about: 'For voice and music. Needs an amplifier.', mass: 30, unsure: LIGHT,
    solid: [upright(0, 0, 0, 40, 3), upright(0, 0, 3, 34, 4), upright(0, 0, 7, 28, 10), upright(0, 0, 17, 20, 8)], holes: [], puts: [{ name: 'Front on it', at: [0, 0, 0], dir: DOWN }], circuit: 'speaker',
  },
  { id: 'buzzer', group: 'controls', name: 'Buzzer', words: 'buzzer beep sound', ...free('movilujo'), about: 'Beeps.', mass: 2, unsure: LIGHT, solid: [upright(0, 0, 0, 12, 11.1)], holes: [], puts: FLAT, circuit: 'buzzer' },
  {
    id: 'piezo', group: 'controls', name: 'Buzzer, flat', words: 'piezo buzzer beep knock vibration', ...ada(1739), about: 'Beeps, and also feels knocks.', mass: 4, unsure: LIGHT,
    solid: [upright(0, 0, 0, 29.3, 6), box([-4, -20.5, 0], [4, 20.5, 3.5])], holes: [-17.2, 17.2].map((y) => ({ at: [0, y, 3.5], dir: UP, d: 2, length: 3.5, screw: 2 })), puts: FLAT, circuit: 'buzzer',
  },
  {
    id: 'joystick', group: 'controls', name: 'Joystick', words: 'joystick thumb stick control two axes', ...ada(512), about: 'Two knobs in one: left-right and up-down.', mass: 12, unsure: LIGHT,
    solid: [block([0, 0, 0], [38.1, 38.1, 1.6]), block([0, 0, 1.6], [22, 22, 12]), upright(0, 0, 13.6, 9, 7.4)], holes: at(corners(15.24, 15.24), 1.6, 3.2, 3), puts: FLAT,
  },
  {
    id: 'button-panel', group: 'controls', name: 'Button 16 mm', words: 'button push panel press', ...ada(1445), about: 'For a round hole of 16 mm.', mass: 6, unsure: LIGHT,
    solid: [upright(0, 0, 5.5, 15.8, 13), upright(0, 0, 18.5, 19, 2), upright(0, 0, 20.5, 13, 4), block([0, 0, 0], [9.4, 6, 5.5])], holes: [], puts: [{ name: 'Through a hole', at: [0, 0, 18.5], dir: DOWN }], circuit: 'button',
  },
];
