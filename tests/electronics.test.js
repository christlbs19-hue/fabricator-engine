// Runs real MicroPython programs on the virtual electronics. Start with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { loadMujoco } from '../src/physics/loadMujoco.js';
import { Pca9685 } from '../src/electronics/pca9685.js';
import { PicoThread } from './picoThread.js';
import { WiredRobot } from '../src/electronics/wiredRobot.js';
import { BUTTON_PINS, pulseToDegrees } from '../src/electronics/wiring.js';

const mujoco = await loadMujoco();
const folder = (name) => {
  const url = new URL(`../src/electronics/${name}/`, import.meta.url);
  return Object.fromEntries(readdirSync(url).map((f) => [f, readFileSync(new URL(f, url), 'utf8')]));
};
const libraries = folder('python');
const programs = folder('programs');

const open = [];
test.after(() => Promise.all(open.map((pico) => pico.close())));
async function startPico(code, registers) {
  const pico = await PicoThread.start({ code, libraries, registers });
  open.push(pico);
  return pico;
}

/** Pico and robot together, the way the page runs them. */
async function runRobot(code, seconds, { hold = () => [], robot = new WiredRobot(mujoco), registers } = {}) {
  const pico = await startPico(code, registers);
  const begin = robot.time;
  const states = [];
  for (let t = 0; t < seconds; t += 0.02) {
    const held = hold(t);
    const pins = Object.fromEntries(
      Object.entries(BUTTON_PINS).map(([name, pin]) => [pin, held.includes(name) ? 1 : 0]));
    const changes = await pico.advanceTo((t + 0.04) * 1000, pins);
    robot.sendPulses(changes.map((c) => ({ time: begin + c.time / 1000, pulses: c.pulses })));
    robot.advance(0.02);
    states.push(robot.readState());
  }
  assert.equal(pico.error, undefined, pico.error?.text);
  return { pico, robot, printed: pico.printed, states, last: states.at(-1) };
}

test('servo board: starts off, and turns registers into pulses', () => {
  const chip = new Pca9685();
  assert.equal(chip.pulse(0), 0);
  chip.write(0xfe, [121]);       // 50 Hz, accepted because the chip is asleep
  chip.write(0x00, [0x20]);      // wake up
  chip.write(0xfe, [3]);         // ignored: it is awake now
  chip.write(0x06, [0, 0, 307 & 0xff, 307 >> 8]);
  assert.ok(Math.abs(chip.pulse(0) - 1500) < 3, `${chip.pulse(0)} µs`);
  assert.equal(chip.pulse(1), 0);
  assert.ok(Math.abs(pulseToDegrees(2500, 0) - 90) < 1e-9);
});

test('blink: the light changes every 500 ms of robot time', async () => {
  const pico = await startPico(programs['1-blink.py']);
  const changes = await pico.advanceTo(2100);
  assert.deepEqual(changes.map((c) => [Math.round(c.time), c.led]), [[0, 1], [500, 0], [1000, 1], [1500, 0], [2000, 1]]);
});

test('several tasks at once keep their own rhythm', async () => {
  const pico = await startPico(`import asyncio, time
async def beat(name, ms):
    for i in range(3):
        print(name, time.ticks_ms())
        await asyncio.sleep_ms(ms)
async def main():
    await asyncio.gather(beat("a", 100), beat("b", 30))
    await asyncio.sleep(0.5)
    print("end", time.ticks_ms())
asyncio.run(main())
print("after")`);
  await pico.advanceTo(2000);
  assert.deepEqual(pico.printed, ['a 0', 'b 0', 'b 30', 'b 60', 'a 100', 'a 200', 'end 800', 'after']);
  assert.equal(pico.state, 'finished');
});

test('mistakes point at the right line, and time.sleep explains itself', async () => {
  const failing = async (code) => {
    const pico = await startPico(code);
    await pico.advanceTo(100);
    assert.equal(pico.state, 'error');
    return pico.error;
  };
  const inTask = await failing('import asyncio\nasync def main():\n    await asyncio.sleep_ms(20)\n    print(oops)\nasyncio.run(main())');
  assert.match(inTask.text, /NameError.*oops/);
  assert.equal(inTask.line, 4);
  assert.equal((await failing('x = 1\ndef broken(:\n  pass')).line, 2);
  const sleep = await failing('import time\ntime.sleep(1)');
  assert.match(sleep.text, /await asyncio\.sleep_ms/);
  assert.equal(sleep.line, 2);
  assert.equal((await failing('from robot import place_foot\n\nplace_foot(0, 5)')).line, 3);
});

test('with the motors off, the robot lies still on its belly', () => {
  const robot = new WiredRobot(mujoco);
  robot.advance(3);
  const s = robot.readState();
  assert.ok(s.z < 0.04, `height ${s.z}`);
  assert.ok(s.tiltDeg < 2);
  assert.ok(s.motorsOn.every((on) => !on));
});

test('one knee: only that motor is switched on', async () => {
  const { last } = await runRobot(programs['2-one-knee.py'], 1);
  assert.deepEqual(last.motorsOn.flatMap((on, m) => (on ? [m] : [])), [3 * 3 + 2]);
});

test('stand up: rises and stays level, and the boards hold it after the program ends', async () => {
  const { pico, robot, last, printed } = await runRobot(programs['3-stand-up.py'], 3);
  assert.equal(pico.state, 'finished');
  assert.deepEqual(printed, ['standing!']);
  assert.ok(last.z > 0.125, `height ${last.z}`);
  assert.ok(last.tiltDeg < 2);

  // Start another program: the servo boards kept their memory, so it must not drop.
  const again = await runRobot(programs['5-walk.py'], 1.5, { robot, registers: pico.registers });
  assert.ok(Math.min(...again.states.map((s) => s.z)) > 0.12, 'should stay up');
});

test('wave: lifts one foot without falling, then puts it back', async () => {
  const { states, last } = await runRobot(programs['4-wave.py'], 7);
  assert.ok(Math.max(...states.map((s) => s.tiltDeg)) < 8);
  assert.ok(states.some((s) => s.feet[3] === 'air' && s.z > 0.12));
  assert.ok(last.feet.every((f) => f === 'grip'), `${last.feet}`);
});

test('walk: Python walks the robot 1 metre, fairly straight, then stops', async () => {
  const { states, last } = await runRobot(programs['5-walk.py'], 16, {
    hold: (t) => (t > 2 && t < 13.5 ? ['forward'] : []),
  });
  assert.ok(last.x > 1, `walked ${last.x.toFixed(2)} m`);
  assert.ok(Math.abs(last.y) < 0.06, `drifted ${last.y.toFixed(3)} m`);
  assert.ok(Math.max(...states.map((s) => s.tiltDeg)) < 8);
  assert.ok(Math.abs(last.speed) < 0.01 && last.feet.every((f) => f === 'grip'), 'should stand still');
});

test('walk: backward and both turns', async () => {
  const go = async (button) => (await runRobot(programs['5-walk.py'], 5, { hold: (t) => (t > 2 ? [button] : []) })).last;
  assert.ok((await go('back')).x < -0.2);
  assert.ok((await go('left')).headingDeg > 45);
  assert.ok((await go('right')).headingDeg < -45);
});
