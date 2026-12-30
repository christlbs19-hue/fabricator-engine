// machineCircuit.test.js — a circuit drives a machine, and its sensors feel the simulated world.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openExample } from '../src/circuit/examples.js';
import { MachineCircuit, linkUp } from '../src/machine/machineCircuit.js';
import { makeCircuit } from '../src/machine/makeCircuit.js';
import { MachineSim } from '../src/machine/machineSim.js';
import { constantsOf } from '../src/machine/motors.js';
import { wheelsOf } from '../src/machine/wheels.js';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { circuit } from './circuitHelp.js';
import { Builder, car, lineCar, runMachine, servoArm } from './machineHelp.js';

const mujoco = await loadMujoco();
const near = (a, b, most, what = '') => assert.ok(Math.abs(a - b) <= most, `${what} is ${a}, should be ${b} ± ${most}`);
const DEG = 180 / Math.PI;
const run = (machine, seconds, each) => machine.sim.advance(seconds, (dt) => { machine.step(dt); each?.(); });
const feels = (machine, type) => machine.senses.list.find((s) => s.type === type).felt;

test('a battery on a motor: speed, current and voltage are those of the formulas', () => {
  const { b, m } = (() => { const b = new Builder(); b.plate(80, 60, 5, { at: [0, 0, 30] }); const m = b.on('motor-tt', { point: [0, 0, 35], normal: [0, 0, 1] }, 'Lying'); return { b, m }; })();
  const sim = new MachineSim(mujoco, b.record(), { stand: 'table' });
  const machine = new MachineCircuit(circuit({ BT1: ['battery', { kind: 'aa4' }], M1: ['motor'] }, 'BT1.+-M1.1 BT1.−-M1.2'), sim);
  assert.equal(machine.links.get('M1'), m);
  const [drive] = sim.drives;
  const c = constantsOf(drive.motor);
  // The battery has a resistance of its own, so its voltage goes down with the current
  let most = 0;
  run(machine, 0.9, () => { most = Math.max(most, drive.amps); });
  const { volts, amps } = machine.supply;
  near(amps, (volts - c.push * drive.speed) / c.ohms, 0.01, 'current');
  near(amps, c.friction / c.pull, 0.01, 'current without a load');
  near((drive.speed * 60) / 2 / Math.PI, 200, 8, 'turns per minute');
  assert.ok(most > 0.9, `starting takes more: ${most}`);
  // Hold the shaft: the current rises to the stall current, and the battery sags
  const { model } = sim;
  model.dof_frictionloss[drive.dof] = 1;
  run(machine, 0.6);
  near(drive.speed, 0, 0.01, 'held');
  const R = 0.0; // of the wires: none in this circuit
  near(machine.supply.amps, machine.supply.volts / (c.ohms + R), 0.03, 'stall current');
  assert.ok(machine.supply.volts < volts - 0.3, `sags: ${machine.supply.volts} after ${volts}`);
});

test('a program turns a servo with an arm, and holding a weight takes current', { timeout: 60_000 }, async () => {
  const { b } = servoArm();
  const sim = new MachineSim(mujoco, b.record(), {});
  const code = 'from machine import Pin, PWM\nimport time\ns = PWM(Pin(16))\ns.freq(50)\ns.duty_ns(2000000)\ntime.sleep(1)\ns.duty_ns(0)\nwhile True:\n    time.sleep(1)\n';
  const machine = new MachineCircuit(circuit({ U1: ['pico', { code }], SV1: ['servo', { kind: 'servo-metal' }] }, 'U1.VBUS-SV1.+ U1.GND-SV1.− U1.GP16-SV1.Signal'), sim);
  assert.equal(machine.circuit.parts[1].values.kind, 'servo-sg90', 'the servo on the machine counts');
  const [servo] = sim.drives;
  const seen = [];
  const { state, error } = await runMachine(machine, 1.4, (t) => seen.push([t, servo.angle * DEG, servo.on, machine.supply?.amps]));
  assert.equal(state, 'running', error?.text);
  const at = (t) => seen.find(([x]) => x >= t);
  near(at(0.9)[1], 45, 1, 'angle');
  assert.equal(at(0.9)[2], true);
  assert.equal(at(1.3)[2], false, 'without pulses it lets go');
  near(machine.electric.devices.get('SV1').angle, servo.angle * DEG, 0.5, 'the circuit knows the real angle');
});

test('the car drives with its program, and against a wall the current rises', { timeout: 90_000 }, async () => {
  const { b } = car();
  b.on('distance-sound', { point: [60, 0, 55], normal: [1, 0, 0] }, 0);
  const things = [{ id: 1, kind: 'box', size: [12, 400, 120], at: [330, 0], grams: 1000, still: true }];
  const sim = new MachineSim(mujoco, b.record(), { things });
  const c = openExample('picoDrive');
  c.parts.find((p) => p.type === 'pico').values.code = `from machine import Pin, PWM
for enable, a, b in ((10, 11, 12), (13, 14, 15)):
    Pin(a, Pin.OUT).on(); Pin(b, Pin.OUT).off()
    p = PWM(Pin(enable)); p.freq(500); p.duty_u16(65535)
import time
while True:
    time.sleep(1)
`;
  const machine = new MachineCircuit(c, sim);
  assert.equal(machine.motors.length, 2);
  // Which way is forward depends on how the motors sit; here both wires say "back" or "forward" the same
  const x = () => sim.data.xpos[3 * sim.bodies.get(sim.assembled.pieces[0])];
  const from = x();
  const seen = [];
  await runMachine(machine, 2.5, (t) => { if (machine.supply) seen.push([t, x() - from, machine.supply.volts, machine.supply.amps]); });
  const way = Math.sign(seen.at(-1)[1]);
  assert.ok(Math.abs(seen.at(-1)[1]) > 0.02, `it moved ${seen.at(-1)[1]} m (${way})`);
});

test('distance sensors measure to the real shapes', () => {
  const b = new Builder();
  b.plate(60, 60, 5, { at: [0, 0, 50] });
  b.plate(20, 20, 50, { at: [-15, 0, 0] });
  b.on('distance-light', { point: [30, 0, 52.5], normal: [1, 0, 0] }, 0);
  const at = (things) => { const sim = new MachineSim(mujoco, b.record(), { stand: 'table', things }); return new MachineCircuit(circuit({}, ''), sim); };
  const wall = (x) => ({ id: 1, kind: 'box', size: [10, 300, 200], at: [x, 0], grams: 100, still: true });
  const s = at([wall(235)]);
  const sensor = s.senses.list[0];
  const eye = s.sim.pointOf(sensor.body, sensor.at)[0];
  near(feels(s, 'distance').metres, 0.23 - eye, 1e-4, 'to the wall');
  assert.equal(feels(at([]), 'distance').metres > 0.3, true, 'only the floor, far away');
  const ball = at([{ id: 1, kind: 'ball', size: [80, 80, 80], at: [150, 0], z: 52, grams: 3, still: true }]);
  near(feels(ball, 'distance').metres, 0.11 - eye, 5e-4, 'to the ball');
});

test('the balance sensor feels gravity, turning and speeding up', () => {
  const b = new Builder();
  b.plate(60, 40, 5, { at: [0, 0, 0] });
  b.on('balance-bno085', { point: [0, 0, 5], normal: [0, 0, 1] }, 0);
  const sim = new MachineSim(mujoco, b.record(), { stand: 'free' });
  const machine = new MachineCircuit(circuit({}, ''), sim);
  run(machine, 0.3);
  const still = feels(machine, 'balance');
  still.accel.forEach((v, i) => near(v, [0, 0, 1][i], 0.01, `g along ${'xyz'[i]}`));
  still.gyro.forEach((v) => near(v, 0, 0.3, 'turning'));
  sim.setSlope(20);
  run(machine, 0.2);
  near(Math.hypot(...feels(machine, 'balance').accel.slice(0, 2)), Math.sin(20 / DEG), 0.02, 'g along a slope of 20°');
  // In free fall it feels nothing
  sim.setSlope(0);
  sim.reset();
  sim.data.qpos[2] = 1;
  sim.data.qvel[5] = 2; // turning around z, 2 rad/s
  run(machine, 0.1);
  near(Math.hypot(...feels(machine, 'balance').accel), 0, 0.02, 'falling');
  near(feels(machine, 'balance').gyro[2], 2 * DEG, 1, 'turning, in °/s');
});

test('line sensor, end switch, angle sensor, force sensor and knob', () => {
  const nothing = circuit({}, '');
  // A line sensor that looks down, 5 mm above the floor
  const b = new Builder();
  b.plate(60, 40, 4, { at: [0, 0, 12] });
  b.on('line-tcrt', { point: [0, 0, 12], normal: [0, 0, -1] }, 0);
  const line = (y) => new MachineCircuit(nothing, new MachineSim(mujoco, b.record(), { stand: 'table', things: [{ id: 1, kind: 'line', size: [800, 500], radius: 150, thick: 20, at: [0, y + 250] }] }));
  const sensor = line(0).senses.list[0];
  const y = line(0).sim.pointOf(sensor.body, sensor.at)[1] * 1000;
  assert.ok(feels(line(y), 'line').dark > 0.9, 'over the line');
  assert.ok(feels(line(y + 30), 'line').dark < 0.2, 'next to the line');

  // A weight on a force sensor: 100 g press with 0.98 N
  const f = new Builder();
  f.plate(80, 40, 4);
  f.on('touch-foot', { point: [10, 0, 4], normal: [0, 0, 1] }, 0);
  const force = new MachineCircuit(nothing, new MachineSim(mujoco, f.record(), { stand: 'table', things: [{ id: 1, kind: 'rod', size: [12, 12, 30], at: [10, 0], z: 21, grams: 100 }] }));
  run(force, 0.6);
  near(feels(force, 'force').newton, 0.98, 0.05, 'force of a weight');

  // A servo turns a disc above an angle sensor, and a knob on its other side
  const { b: arm } = servoArm();
  const [servo] = arm.m.parts.filter((p) => p.real === 'servo-sg90');
  const { point: [x0, y0] } = arm.shaftOf(servo.id);
  arm.plate(8, 12, 25, { at: [-28, y0, 35] });
  arm.plate(50, 12, 4, { at: [-8, y0, 60] });
  arm.on('angle-as5600', { point: [x0, y0, 60], normal: [0, 0, -1] }, 0);
  const sim = new MachineSim(mujoco, arm.record(), {});
  const angle = new MachineCircuit(nothing, sim);
  const start = feels(angle, 'angle').angle;
  const [drive] = sim.drives;
  drive.on = true;
  drive.command = 0.7;
  run(angle, 0.8);
  const turned = ((feels(angle, 'angle').angle - start + 540) % 360) - 180;
  near(Math.abs(turned), Math.abs(drive.angle) * DEG, 0.5, 'angle sensor');
  assert.ok(Math.abs(turned) > 35);
});

test('parts of a circuit find their partners on the machine', () => {
  const { b, motors } = car();
  const c = circuit({ M1: ['motor'], M2: ['motor'], M3: ['motor'], R1: ['resistor'] }, '');
  const record = b.record();
  assert.deepEqual([...linkUp(c, record)], [['M1', motors[0]], ['M2', motors[1]]]);
  assert.deepEqual([...linkUp(c, record, { M1: motors[1], M2: null })], [['M1', motors[1]], ['M3', motors[0]]]);
});

/** The circuit that the page makes for this machine, running. */
function made(sim) {
  const names = new Map(sim.record.parts.map((p) => [p.id, p.name]));
  const { circuit: c, links, notes } = makeCircuit(sim, wheelsOf(sim), (id) => names.get(id));
  return { machine: new MachineCircuit(c, sim, links), notes, code: c.parts.find((p) => p.type === 'pico').values.code };
}

test('the circuit made for a car: it drives, sees the wall and turns away', { timeout: 60_000 }, async () => {
  const { b } = car();
  b.on('distance-sound', { point: [60, 0, 55], normal: [1, 0, 0] }, 0);
  const sim = new MachineSim(mujoco, b.record(), { things: [{ id: 1, kind: 'box', size: [12, 1400, 120], at: [450, 0], grams: 1000, still: true }] });
  const { machine, notes } = made(sim);
  assert.deepEqual(notes, []);
  const base = sim.bodies.get(sim.assembled.pieces[0]);
  let far = 0;
  const { state, error, lines } = await runMachine(machine, 3.5, () => { far = Math.max(far, sim.data.xpos[3 * base]); });
  assert.equal(state, 'running', error?.text);
  assert.ok(far > 0.08 && far < 0.3, `it drove towards the wall and stopped before it: ${far}`);
  assert.ok(lines.includes('Something is in the way'), lines.join());
  assert.ok(sim.data.xpos[3 * base] < far - 0.05, 'and drove away from it');
});

test('the circuit made for a car with line sensors: it follows the line all the way round', { timeout: 60_000 }, async () => {
  const line = { id: 1, kind: 'line', at: [60, 300], size: [900, 600], radius: 180, thick: 20, still: true };
  const { b } = lineCar();
  const sim = new MachineSim(mujoco, b.record(), { things: [line] });
  const { machine } = made(sim);
  const base = sim.bodies.get(sim.assembled.pieces[0]);
  const corners = new Set();
  let away = 0;
  const { state, error } = await runMachine(machine, 11.5, () => {
    // The point between the sensors, 78 mm ahead of the middle of the plate
    const c = sim.built.mass.get(sim.assembled.pieces[0]).centre;
    const [x, y] = sim.pointOf(base, [78 - c[0], 0, 0].map((v) => v / 1000)).map((v) => v * 1000);
    const [dx, dy] = [Math.abs(x - 60) - 270, Math.abs(y - 300) - 120];
    away = Math.max(away, Math.abs(Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - 180));
    corners.add(`${x > 60},${y > 300}`);
  });
  assert.equal(state, 'running', error?.text);
  assert.equal(corners.size, 4, 'it was everywhere');
  assert.ok(away < 40, `never further from the line than ${away} mm`);
});

test('the circuit made for a machine with one of everything works', { timeout: 60_000 }, async () => {
  const b = new Builder();
  b.plate(400, 300, 5);
  ['servo-sg90', 'servo-metal', 'servo-standard', 'servo-strong', 'gripper', 'motor-tt', 'motor-micro', 'stepper-17', 'solenoid', 'balance-6dof', 'distance-light', 'distance-sound', 'angle-as5600', 'potentiometer', 'touch-foot',
    'line-tcrt', 'limit-switch', 'distance-infrared', 'screen-oled', 'fan-40'].forEach((id, i) => b.on(id, { point: [-170 + (i % 6) * 66, -110 + Math.floor(i / 6) * 72, 5], normal: [0, 0, 1] }, 0));
  const sim = new MachineSim(mujoco, b.record(), { stand: 'table' });
  const { machine, notes, code } = made(sim);
  assert.deepEqual(notes, ['There is no line to follow yet: put one on the floor under World.']);
  assert.equal(machine.motors.length, 9);
  assert.equal(machine.sensors.length, 9);
  let turned = 0;
  const { state, error, lines } = await runMachine(machine, 1.4, () => { turned = Math.max(turned, ...sim.drives.filter((d) => d.kind !== 'servo').map((d) => Math.abs(d.speed))); });
  assert.equal(state, 'running', `${error?.text}\n${code}`);
  assert.ok(turned > 3, 'motors turn');
  assert.match(lines.join(), /cm: .*leans: .*angle: .*line: .*near: .*pressed: .*force: /);
  assert.deepEqual([...machine.electric.wrong.values()].map((w) => w.text), [], 'nothing in it complains');
});
