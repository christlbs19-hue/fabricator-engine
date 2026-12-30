// circuitPico.test.js — programs on the Pico in a circuit: the translation, the pins, and the examples.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openExample } from '../src/circuit/examples.js';
import { awaitEverywhere } from '../src/electronics/simplePython.js';
import { PROGRAMS } from '../src/circuit/pico/programs.js';
import { circuit } from './circuitHelp.js';
import { NO_INPUTS, runPico, runTogether } from './picoCircuitThread.js';

const near = (a, b, most, what = '') => assert.ok(Math.abs(a - b) <= most, `${what} is ${a}, should be ${b} ± ${most}`);
const levels = (high) => ({ levels: NO_INPUTS.levels.map((_, n) => (high.includes(n) ? 1 : 0)), adc: {} });

test('the translation only touches what waits, and keeps every line on its place', () => {
  const same = 's = "while True: time.sleep(1)"  # time.sleep(2)\nx = {"a": [1, 2]}\nfor i in range(3):\n    print(i)\n';
  assert.equal(awaitEverywhere(same), same);
  const code = 'import time as t\ndef wait(n):\n    t.sleep(n)\ndef add(a, b):\n    return a + b\nwhile True:\n    wait(add(1,\n      2))\n';
  const out = awaitEverywhere(code);
  assert.equal(out.split('\n').length, code.split('\n').length);
  assert.match(out, /async def wait/);
  assert.match(out, /\ndef add/);
  assert.match(out, /\(await wait\(add\(1,\n {6}2\)\)\)/);
  assert.doesNotMatch(out, /await add/);
  for (const odd of ['', '(', ')', '"', "'''", 'while', 'def', 'def (', 'class', 'while x', 'lambda: time.sleep(1)', 'import', 'from time import', '\\', 'x = [', 'f(((', '\tif 1:\n  y']) awaitEverywhere(odd);
});

test('loops, functions, classes, timers and buttons run as on a real Pico', { timeout: 60_000 }, async () => {
  const jobs = {
    blink: runPico('from machine import Pin\nfrom time import sleep\nled = Pin(15, Pin.OUT)\ndef blink(n):\n    for i in range(n):\n        led.toggle()\n        sleep(0.1)\n    return n\nwhile True:\n    print(blink(2))\n', 1000),
    robot: runPico('import utime\nclass Robot:\n    def wait(self, n):\n        k = 0\n        while k < n:\n            k += 1\n            utime.sleep_ms(10)\n        return k\n    def dance(self):\n        return self.wait(3) + self.wait(2)\nstart = utime.ticks_ms()\nprint(Robot().dance(), utime.ticks_diff(utime.ticks_ms(), start))\n', 200),
    events: runPico('from machine import Pin, Timer\ndef press(pin):\n    print("press", pin)\nPin(3, Pin.IN, Pin.PULL_DOWN).irq(press, Pin.IRQ_RISING)\nTimer(period=100, callback=lambda t: print("tick"))\n', 460, { inputs: (t) => levels(t % 200 > 100 ? [3] : []) }),
    mistake: runPico('import time\nfor i in range(3):\n    time.sleep(0.01)\nx = 1 / 0\n', 100),
    busy: runPico('from machine import Pin\nwhile True:\n    Pin(1, Pin.OUT).value(Pin(2).value())\n', 300, { inputs: (t) => levels(t > 150 ? [2] : []) }),
    hang: runPico('while True: pass\n', 200),
    tasks: runPico('import asyncio\nasync def hello():\n    while True:\n        print("a")\n        await asyncio.sleep(0.1)\nasync def main():\n    asyncio.create_task(hello())\n    await asyncio.sleep_ms(250)\nasyncio.run(main())\nprint("end")\n', 300),
  };
  const r = Object.fromEntries(await Promise.all(Object.entries(jobs).map(async ([k, job]) => [k, await job])));
  assert.deepEqual(r.blink.changes.filter((c) => c.mode === 1).slice(1, 5).map((c) => [Math.round(c.time / 10) * 10, c.level]), [[0, 1], [100, 0], [200, 1], [300, 0]]);
  assert.match(r.robot.printed[0], /^5 5\d$/);
  assert.deepEqual(r.events.printed.filter((l) => l.startsWith('press')).length, 2);
  assert.equal(r.events.printed.filter((l) => l === 'tick').length, 4);
  assert.equal(r.mistake.state, 'error');
  assert.equal(r.mistake.error.line, 4);
  near(r.busy.changes.find((c) => c.pin === 1 && c.level)?.time, 150, 21, 'the moment the output follows');
  assert.equal(r.hang.state, 'running');
  assert.deepEqual(r.tasks.printed.slice(0, 4), ['a', 'a', 'a', 'end']);
});

test('the Pico examples do what their texts say', { timeout: 90_000 }, async () => {
  const jobs = [
    async () => {
      const seen = [];
      const c = openExample('picoBlink');
      const { sim } = await runTogether(c, 1.8, (t, s) => seen.push([t, s.voltageAt('U1.GP15') > 2]));
      near(seen.filter(([, on]) => on).length / seen.length, 0.62, 0.08, 'share of the time that it is on');
      for (const part of c.parts) assert.equal(sim.problem(part), null);
    },
    async () => {
      const c = openExample('picoButton');
      const button = c.parts.find((p) => p.type === 'button');
      const on = [];
      const { pico } = await runTogether(c, 1.2, (t, sim) => {
        const want = (t > 0.3 && t < 0.5) || (t > 0.8 && t < 1);
        if (want !== button.values.on) { button.values.on = want; sim.changed(button); }
        on.push([t, sim.voltageAt('U1.GP15') > 2]);
      });
      const at = (t) => on.find(([x]) => x >= t)[1];
      assert.deepEqual([at(0.25), at(0.7), at(1.1)], [false, true, false]);
      assert.deepEqual(pico.printed, ['The light is on', 'The light is off']);
    },
    async () => {
      const c = openExample('picoServo');
      const { sim } = await runTogether(c, 1.6, (t) => { if (t > 0.8) c.parts.find((p) => p.type === 'potentiometer').values.turn = 80; });
      near(sim.active.find((a) => a.part.type === 'servo').device.angle, 54, 3, 'angle');
    },
    async () => {
      const c = openExample('picoMotor');
      const speeds = [];
      const { sim } = await runTogether(c, 4.4, (t, s) => { if (Math.abs((t % 1.5) - 1.3) < 0.011) speeds.push(s.active.find((a) => a.part.id === 'M1').device.speed.now); });
      assert.ok(speeds.length >= 3 && speeds[0] > 50 && speeds.at(-1) > speeds[0] * 2, `faster and faster: ${speeds.map(Math.round)}`);
      for (const part of c.parts) assert.equal(sim.problem(part), null, sim.problem(part)?.text);
    },
  ];
  await Promise.all(jobs.map((job) => job()));
});

test('all programs to choose from run without an error', { timeout: 60_000 }, async () => {
  // Programs with boards need them, so they run in the example they were made for.
  const inExample = { distance: 'picoDistance', level: 'picoLevel', wave: 'picoWave' };
  await Promise.all(Object.entries(PROGRAMS).map(async ([name, { code }]) => {
    if (inExample[name]) {
      const { pico } = await runTogether(openExample(inExample[name]), 0.5);
      assert.equal(pico.state, 'running', `${name}: ${pico.error?.text}`);
      return;
    }
    const { state, error } = await runPico(code, 500);
    assert.equal(state, 'running', `${name}: ${error?.text}`);
  }));
});

test('the examples with boards do what their texts say', { timeout: 90_000 }, async () => {
  const quiet = (c, sim) => { for (const part of c.parts) assert.equal(sim.problem(part), null, `${part.id}: ${sim.problem(part)?.text}`); };
  const jobs = [
    async () => {
      const c = openExample('picoDistance');
      const sensor = c.parts.find((p) => p.id === 'U2');
      sensor.values.far = 60;
      let beeped = false;
      const { sim } = await runTogether(c, 1.4, (t, s) => { if (t < 0.6 && s.voltageAt('U1.GP15') > 2) beeped = true; if (t > 0.7) sensor.values.far = 12; });
      assert.equal(beeped, false, 'no beep far away');
      assert.ok(sim.voltageAt('U1.GP15') > 2.5, 'beeps when it is close');
      assert.equal(sim.devices.get('DS1').shown.on, true);
      quiet(c, sim);
    },
    async () => {
      const c = openExample('picoLevel');
      const { sim } = await runTogether(c, 1.8);
      near(sim.devices.get('SV1').angle, -20, 1.5, 'servo against the tilt');
      quiet(c, sim);
    },
    async () => {
      const c = openExample('picoWave');
      const seen = [[], [], []];
      const { sim } = await runTogether(c, 3.6, (t, s) => { if (t > 0.4) seen.forEach((list, n) => list.push(s.devices.get(`SV${n + 1}`).angle)); });
      for (const list of seen) near(Math.max(...list), 50, 4, 'highest angle');
      quiet(c, sim);
    },
    async () => {
      const c = openExample('picoDrive');
      const speeds = {};
      await runTogether(c, 5.4, (t, s) => { for (const at of [1.4, 2.9, 4.4, 5.3]) if (Math.abs(t - at) < 0.011) { speeds[at] = ['M1', 'M2'].map((id) => Math.round(s.devices.get(id).speed.now)); quiet(c, s); } });
      const [forward, turning, back, stopped] = Object.values(speeds);
      assert.ok(forward[0] > 5 && forward[1] > 5, `forward: ${forward}`);
      assert.ok(turning[0] > 5 && turning[1] < -5, `turning: ${turning}`);
      assert.ok(back[0] < -3 && back[1] < -3, `back: ${back}`);
      assert.ok(Math.abs(stopped[0]) < 1, `stopped: ${stopped}`);
    },
  ];
  await Promise.all(jobs.map((job) => job()));
});

test('it warns when a real Pico would suffer', { timeout: 30_000 }, async () => {
  const high = { code: 'from machine import Pin\nPin(15, Pin.OUT).on()\n' };
  const said = async (c) => { const { sim } = await runTogether(c, 0.5); return sim.problem(c.parts.find((p) => p.type === 'pico'))?.text ?? ''; };
  const [noResistor, five, empty, battery] = await Promise.all([
    said(circuit({ U1: ['pico', high], D1: ['led'] }, 'U1.GP15-D1.+ D1.−-U1.GND')),
    said(circuit({ U1: ['pico', high], R1: ['resistor', { ohms: 1000 }] }, 'U1.VBUS-R1.1 R1.2-U1.GP3')),
    said(circuit({ U1: ['pico', { ...high, power: 'pins' }], R1: ['resistor'] }, 'U1.GP15-R1.1 R1.2-U1.GND')).catch(() => 'no power'),
    said(circuit({ U1: ['pico', { ...high, power: 'pins' }], BT1: ['battery', { kind: 'aa3' }], R1: ['resistor', { ohms: 1000 }] }, 'BT1.+-U1.VSYS BT1.−-U1.GND U1.GP15-R1.1 R1.2-U1.GND')),
  ]);
  assert.match(noResistor, /at most 12 mA/);
  assert.match(five, /only takes 3\.3 V/);
  assert.match(empty, /no power/);
  assert.equal(battery, '');
});
