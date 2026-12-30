// circuitModules.test.js — sensors, drivers and other boards, and how programs talk to them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PARTS } from '../src/circuit/parts.js';
import { circuit, run } from './circuitHelp.js';
import { runTogether } from './picoCircuitThread.js';

const near = (a, b, most, what = '') => assert.ok(Math.abs(a - b) <= most, `${what} is ${a}, should be ${b} ± ${most}`);
const POWER = 'U1.3V3-U2.VCC U1.GND-U2.GND ';
const I2C = 'U1.GP4-U2.SDA U1.GP5-U2.SCL ';
const START = 'from machine import I2C, Pin\nimport time\ni2c = I2C(0, sda=Pin(4), scl=Pin(5))\n';
const withPico = (type, values, code, more = {}, wires = '') => circuit({ U1: ['pico', { code }], U2: [type, values], ...more }, POWER + (PARTS[type].bus?.kind === 'sonar' ? '' : I2C) + wires);

test('programs find every I2C board, and only if it is connected right', { timeout: 90_000 }, async () => {
  const scan = `${START}print(i2c.scan())\n`;
  const said = async (c) => (await runTogether(c, 0.3)).pico.printed.at(-1);
  const [servo, balance, light, screen, angle, swapped, wrong, dark] = await Promise.all([
    said(withPico('servoBoard', {}, scan)), said(withPico('balance', {}, scan)), said(withPico('distanceLight', {}, scan)), said(withPico('screen', {}, scan)), said(withPico('angleSensor', {}, scan)),
    said(circuit({ U1: ['pico', { code: scan }], U2: ['balance'] }, `${POWER}U1.GP5-U2.SDA U1.GP4-U2.SCL`)),
    runTogether(withPico('balance', {}, 'from machine import I2C, Pin\ni2c = I2C(0, sda=Pin(5), scl=Pin(4))\n'), 0.2).then(({ pico }) => pico.error.text),
    said(circuit({ U1: ['pico', { code: scan }], U2: ['balance'] }, `U1.GND-U2.GND ${I2C}`)),
  ]);
  assert.deepEqual([servo, balance, light, screen, angle], ['[64]', '[104]', '[41]', '[60]', '[54]']);
  assert.deepEqual([swapped, dark], ['[]', '[]']);
  assert.match(wrong, /bad SCL pin/);
});

test('balance, distance and angle: the program reads what the sensor feels', { timeout: 90_000 }, async () => {
  const say = (c) => runTogether(c, 0.6).then(({ pico }) => { assert.notEqual(pico.state, 'error', pico.error?.text); return Number(pico.printed.at(-1)); });
  const loop = (what) => `while True:\n    print(${what})\n    time.sleep(0.05)\n`;
  const [lean, light, none, angle, sound, polled] = await Promise.all([
    say(withPico('balance', { pitch: -30 }, `${START}from mpu6050 import MPU6050\nm = MPU6050(i2c)\n${loop('m.acceleration()[0]')}`)),
    say(withPico('distanceLight', { far: 42 }, `${START}from vl53l4cd import VL53L4CD\nd = VL53L4CD(i2c)\n${loop('d.distance()')}`)),
    say(withPico('distanceLight', { far: 300 }, `${START}from vl53l4cd import VL53L4CD\nd = VL53L4CD(i2c)\n${loop('-1 if d.distance() is None else 1')}`)),
    say(withPico('angleSensor', { angle: 123 }, `${START}${loop("int.from_bytes(i2c.readfrom_mem(0x36, 0x0E, 2), 'big') * 360 / 4096")}`)),
    // The two usual ways to read an HC-SR04
    say(withPico('distanceSound', { far: 80 }, `from machine import Pin, time_pulse_us\nimport time\ntrig = Pin(3, Pin.OUT)\necho = Pin(2, Pin.IN)\ndef far():\n    trig.low()\n    time.sleep_us(2)\n    trig.high()\n    time.sleep_us(10)\n    trig.low()\n    return time_pulse_us(echo, 1, 30000) * 0.0343 / 2\n${loop('far()')}`, {}, 'U1.GP3-U2.TRIG U1.GP2-U2.ECHO')),
    say(withPico('distanceSound', { far: 80 }, `from machine import Pin\nimport utime, time\ntrig = Pin(3, Pin.OUT)\necho = Pin(2, Pin.IN)\ndef far():\n    trig.low()\n    utime.sleep_us(2)\n    trig.high()\n    utime.sleep_us(5)\n    trig.low()\n    while echo.value() == 0:\n        off = utime.ticks_us()\n    while echo.value() == 1:\n        on = utime.ticks_us()\n    return (on - off) * 0.0343 / 2\n${loop('far()')}`, {}, 'U1.GP3-U2.TRIG U1.GP2-U2.ECHO')),
  ]);
  near(lean, 0.5, 0.02, 'g to the front');
  near(light, 42, 0.5, 'distance with light');
  assert.equal(none, -1);
  near(angle, 123, 0.2, 'angle');
  near(sound, 80, 0.6, 'distance with sound');
  near(polled, 80, 1.5, 'the same, by looking at the pin');
});

test('the servo board moves servos, and each gets its own angle', { timeout: 60_000 }, async () => {
  const code = `${START}from pca9685 import PCA9685\nb = PCA9685(i2c, 0x40)\nb.pulse(0, 1000)\nb.pulse(7, 2000)\n`;
  const c = withPico('servoBoard', {}, code, { SV1: ['servo'], SV2: ['servo'], BT1: ['battery', { kind: 'aa4' }] }, 'U2.0-SV1.Signal U2.7-SV2.Signal BT1.+-U2.V+ BT1.+-SV1.+ BT1.+-SV2.+ BT1.−-U1.GND SV1.−-U1.GND SV2.−-U1.GND');
  const { sim } = await runTogether(c, 0.8);
  near(sim.devices.get('SV1').angle, -45, 1.5, 'servo at output 0');
  near(sim.devices.get('SV2').angle, 45, 1.5, 'servo at output 7');
  for (const part of c.parts) assert.equal(sim.problem(part)?.state, undefined, part.id);
});

test('the screen shows what a program writes', { timeout: 60_000 }, async () => {
  const code = `${START}from ssd1306 import SSD1306_I2C\noled = SSD1306_I2C(128, 64, i2c)\noled.pixel(3, 9, 1)\noled.fill_rect(100, 0, 8, 8, 1)\noled.show()\n`;
  const { sim } = await runTogether(withPico('screen', {}, code), 0.4);
  const { on, dots } = sim.devices.get('U2').shown;
  assert.equal(on, true);
  assert.equal(dots[128 + 3], 2);
  assert.deepEqual(dots.slice(99, 109), [0, 255, 255, 255, 255, 255, 255, 255, 255, 0]);
  assert.equal(dots.filter(Boolean).length, 9);
});

test('motor drivers: both ways, off, and what they keep for themselves', () => {
  const l298 = (a, b, en = '') => {
    const c = circuit({ BT1: ['battery', { kind: 'lipo2' }], U1: ['motorDriver'], R1: ['resistor', { ohms: 10 }], PS1: ['supply', { volts: 3.3 }] }, `BT1.+-U1.VM BT1.−-U1.GND PS1.−-U1.GND U1.OUT1-R1.1 U1.OUT2-R1.2 PS1.${a}-U1.IN1 PS1.${b}-U1.IN2 ${en}`);
    const sim = run(c, 0.02);
    return { volts: sim.voltageAt('U1.OUT1') - sim.voltageAt('U1.OUT2'), five: sim.voltageAt('U1.5V') };
  };
  near(l298('+', '−').volts, 7.4 - 1.8 - 0.55 * 0.95, 0.15, 'forward');
  near(l298('−', '+').volts, -5.1, 0.2, 'backward');
  near(l298('−', '−').volts, 0, 0.01, 'stopped');
  near(l298('+', '−', 'PS1.−-U1.ENA').volts, 0, 0.01, 'switched off');
  near(l298('+', '−').five, 5, 0.05, 'its own 5 V');
  const drv = run(circuit({ BT1: ['battery', { kind: 'lipo2' }], U1: ['motorDriverOne'], R1: ['resistor', { ohms: 10 }], PS1: ['supply', { volts: 3.3 }] }, 'BT1.+-U1.VM BT1.−-U1.GND PS1.−-U1.GND U1.OUT1-R1.1 U1.OUT2-R1.2 PS1.+-U1.IN1 PS1.−-U1.IN2'), 0.02);
  near(drv.voltageAt('U1.OUT1') - drv.voltageAt('U1.OUT2'), (7.4 * 10) / (10 + 0.56 + 0.08), 0.05, 'the better driver');
});

test('real motors: current when stuck and when running free, as in their datasheet', () => {
  for (const [kind, volts, stall, free, turns] of [['motor-tt', 6, 1.5, 0.16, 200], ['motor-micro', 6, 1.6, 0.1, 100]]) {
    const at = (load, seconds) => { const c = circuit({ PS1: ['supply', { volts }], M1: ['motor', { kind, load }] }, 'PS1.+-M1.1 PS1.−-M1.2'); const sim = run(c, seconds); return { amps: sim.devices.get('M1').flow.now, speed: (sim.devices.get('M1').speed.now * 60) / 2 / Math.PI }; };
    const running = at(0, 0.6);
    near(running.amps, free, 0.03, `${kind} running free`);
    near(running.speed, turns, turns * 0.03, `${kind} turns per minute`);
    near(at(100, 0.6).amps, stall, 0.1, `${kind} stuck`);
  }
});

test('a converter: steady voltage, and the power that goes in comes out', () => {
  const c = circuit({ BT1: ['battery', { kind: 'lipo2' }], U1: ['converter', { volts: '5' }], R1: ['resistor', { ohms: 5, watts: '5' }], A1: ['ammeter'] }, 'BT1.+-A1.+ A1.−-U1.IN BT1.−-U1.GND U1.OUT-R1.1 R1.2-U1.GND');
  const sim = run(c, 0.05);
  const [out, vin] = [sim.voltageAt('U1.OUT'), sim.voltageAt('U1.IN')];
  near(out, 5, 0.05, 'output');
  const [into] = sim.solver.currents(sim.active.find((a) => a.part.id === 'A1').device);
  near((out * out) / 5 / (into * vin), 0.88, 0.02, 'efficiency');
  const short = run(circuit({ BT1: ['battery', { kind: 'lipo2' }], U1: ['converter'], R1: ['resistor', { ohms: 0.5 }] }, 'BT1.+-U1.IN BT1.−-U1.GND U1.OUT-R1.1 R1.2-U1.GND'), 0.1);
  near(short.voltageAt('U1.OUT') / 0.5, 3, 0.3, 'most that it gives, in A');
});

test('a stepper goes one step for each pulse, and back', () => {
  const c = circuit({ PS1: ['supply', { volts: 12 }], PS2: ['supply', { volts: 3.3 }], G1: ['signal', { wave: 'square', frequency: 100, amplitude: 1.65, offset: 1.65 }], U1: ['stepperDriver', { parts: '1', amps: 0.35 }], M1: ['stepper'], SW1: ['switch', { on: true }] },
    'PS1.+-U1.VM PS1.−-U1.GND PS2.+-U1.VDD PS2.−-U1.GND G1.+-U1.STEP G1.−-U1.GND PS2.+-SW1.1 SW1.2-U1.DIR U1.1A-M1.A1 U1.1B-M1.A2 U1.2A-M1.B1 U1.2B-M1.B2');
  const sim = run(c, 0.5);
  const motor = sim.devices.get('M1');
  near(motor.share, 1, 0.03, 'share of its current');
  const { pulses } = sim.devices.get('U1');
  near(pulses, 50, 1, 'pulses');
  near((motor.turned * 180) / Math.PI / 1.8, pulses, 1.01, 'steps');
  const before = motor.turned;
  c.parts.find((p) => p.id === 'SW1').values.on = false;
  sim.solver.runTo(0.7);
  near(((before - motor.turned) * 180) / Math.PI / 1.8, 20, 1.01, 'steps back');
});
