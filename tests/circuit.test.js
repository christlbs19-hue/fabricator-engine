// circuit.test.js — the simulation against formulas and against ngspice, the examples, and files.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { circuit, run } from './circuitHelp.js';
import { EXAMPLES, openExample } from '../src/circuit/examples.js';
import { FOOTPRINTS } from '../src/circuit/footprints.js';
import { findNets, pinsOf } from '../src/circuit/nets.js';
import { PARTS, labelOf, padsOf, searchParts } from '../src/circuit/parts.js';
import { Simulation } from '../src/circuit/simulation.js';
import { plain, readCircuit } from '../src/circuit/store.js';
import { nextSold, read, write } from '../src/circuit/values.js';

const near = (a, b, most, what = '') => assert.ok(Math.abs(a - b) <= most, `${what} is ${a}, should be ${b} ± ${most}`);
/** Voltages at certain moments. */
function samples(c, pins, times, longest) {
  const found = times.map(() => null);
  let before = null;
  run(c, times.at(-1), {
    longest,
    each(t, v) {
      const now = pins.map(v);
      times.forEach((wanted, i) => {
        if (found[i] || t < wanted - 1e-12) return;
        const k = before ? (wanted - before.t) / (t - before.t) : 1;
        found[i] = now.map((x, j) => (before ? before.now[j] + k * (x - before.now[j]) : x));
      });
      before = { t, now };
    },
  });
  return found;
}
/** When a voltage goes up through a level. */
function rises(c, pin, level, seconds, options) {
  const times = [];
  let last = Infinity;
  run(c, seconds, { ...options, each(t, v) { const now = v(pin); if (last < level && now >= level) times.push(t); last = now; } });
  return times;
}

test('a capacitor charges like the formula says', () => {
  const c = circuit({ PS1: ['supply', { volts: 5 }], R1: ['resistor', { ohms: 1000 }], C1: ['capacitor', { farad: 1e-6 }] }, 'PS1.+-R1.1 R1.2-C1.1 C1.2-PS1.−');
  let worst = 0;
  run(c, 5e-3, { each: (t, v) => { worst = Math.max(worst, Math.abs(v('C1.1') - 5 * (1 - Math.exp(-t / 1e-3)))); } });
  assert.ok(worst < 0.02, `worst error ${worst} V`);
});

test('a 555 blinks at the speed of its data sheet formula', () => {
  const up = rises(openExample('timer'), 'U1.OUT', 4, 5, { longest: 2e-3 });
  near((up.at(-1) - up[1]) / (up.length - 2), Math.log(2) * (10e3 + 2 * 47e3) * 10e-6, 0.01, 'period');
});

// The numbers come from ngspice 42, with the file that spice.js makes of the same circuit.
test('the same voltages as ngspice: LED with capacitor', () => {
  const c = circuit({ BT1: ['battery'], R1: ['resistor', { ohms: 470 }], D1: ['led'], C1: ['electrolytic'] }, 'BT1.+-R1.1 R1.2-D1.+ D1.−-BT1.− C1.+-D1.+ C1.−-BT1.−');
  samples(c, ['D1.+'], [0.01, 0.03, 0.1, 0.2]).forEach(([v], i) => near(v, [1.7209, 1.9645, 1.9645, 1.9645][i], 0.005));
});
test('the same voltages as ngspice: coil and capacitor swinging', () => {
  const c = circuit({ G1: ['signal', { wave: 'square', frequency: 50, amplitude: 2.5, offset: 2.5 }], R1: ['resistor', { ohms: 22 }], L1: ['inductor', { henry: 0.01 }], C1: ['capacitor', { farad: 1e-6 }] }, 'G1.+-R1.1 R1.2-L1.1 L1.2-C1.1 C1.2-G1.−');
  samples(c, ['C1.1'], [0.0003, 0.0006, 0.001, 0.009]).forEach(([v], i) => near(v, [8.3957, 2.7592, 6.4328, 5][i], 0.1));
});
test('the same voltages as ngspice: rectifier with four diodes', () => {
  const kind = { kind: '1N4007' };
  const c = circuit({ G1: ['signal', { frequency: 50, amplitude: 12 }], D1: ['diode', kind], D2: ['diode', kind], D3: ['diode', kind], D4: ['diode', kind], C1: ['electrolytic', { farad: 470e-6 }], R1: ['resistor', { ohms: 220 }], GND1: ['ground'] },
    'G1.+-D1.+ G1.−-D2.+ D1.−-D2.− D3.−-G1.+ D4.−-G1.− D3.+-D4.+ D1.−-C1.+ D3.+-C1.− C1.+-R1.1 C1.−-R1.2 C1.−-GND1.0V');
  samples(c, ['C1.+'], [0.02, 0.05, 0.08, 0.1]).forEach(([v], i) => near(v, [9.7925, 9.7982, 9.7982, 9.7982][i], 0.03));
});
test('the same voltages as ngspice: MOSFETs, PNP and Zener', () => {
  const mos = circuit({ BT1: ['battery'], Q1: ['nmos'], Q2: ['pmos'], R1: ['resistor', { ohms: 100 }], R2: ['resistor', { ohms: 47 }], G1: ['signal', { wave: 'sine', frequency: 20, amplitude: 2.5, offset: 2.5 }] },
    'BT1.+-R1.1 R1.2-Q1.D Q1.S-BT1.− Q1.G-G1.+ G1.−-BT1.− Q2.S-BT1.+ Q2.G-Q1.D Q2.D-R2.1 R2.2-BT1.−');
  samples(mos, ['Q1.D', 'Q2.D'], [0.0005, 0.002, 0.012, 0.03]).forEach(([a, b], i) => { near(a, [0.0072, 0.0047, 0.0019, 9][i], 0.01); near(b, [8.5936, 8.5936, 8.5935, 0][i], 0.01); });
  const pnp = circuit({ BT1: ['battery'], Q1: ['pnp'], R1: ['resistor', { ohms: 10e3 }], R2: ['resistor', { ohms: 330 }], D1: ['zener'] }, 'BT1.+-Q1.E Q1.B-R1.1 R1.2-BT1.− Q1.C-R2.1 R2.2-D1.− D1.+-BT1.−');
  const [[c, d, b]] = samples(pnp, ['Q1.C', 'D1.−', 'Q1.B'], [0.01]);
  near(c, 8.937, 0.01); near(d, 5.1445, 0.01); near(b, 8.1857, 0.01);
});

test('every example runs without an alarm', () => {
  for (const key of Object.keys(EXAMPLES)) {
    const c = openExample(key);
    const sim = run(c, 0.5, { longest: 5e-3 });
    for (const part of c.parts) assert.equal(sim.problem(part), null, `${key}, ${part.id}: ${sim.problem(part)?.text}`);
    assert.ok((sim.solver.trouble ?? 0) < 3, `${key}: ${sim.solver.trouble} steps without an answer`);
  }
});

const amps = (sim, c, id, pin = '+') => sim.reading(c.parts.find((p) => p.id === id)).amps(pin);
const set = (c, id, values) => Object.assign(c.parts.find((p) => p.id === id).values, values);

test('the examples do what their texts say', () => {
  const light = openExample('light');
  near(amps(run(light, 0.05), light, 'D1'), 0.0147, 0.001, 'current through the LED');

  const night = openExample('night');
  assert.ok(amps(run(night, 0.05), night, 'D1') < 1e-4, 'off in the light');
  set(night, 'R2', { light: 0 });
  assert.ok(amps(run(night, 0.05), night, 'D1') > 0.005, 'on in the dark');

  const button = openExample('button');
  assert.ok(amps(run(button, 0.05), button, 'D1') < 1e-5, 'off until you press');
  set(button, 'SW1', { on: true });
  assert.ok(amps(run(button, 0.05), button, 'D1') > 0.005, 'on when pressed');

  const dimmer = openExample('dimmer');
  const at = (turn) => { set(dimmer, 'RV1', { turn }); return amps(run(dimmer, 0.05), dimmer, 'D1'); };
  const [low, high] = [at(80), at(20)];
  assert.ok(Math.abs(low - high) > 0.005, `turning the knob changes the light: ${low} and ${high}`);

  const motor = openExample('motor');
  set(motor, 'SW1', { on: true });
  assert.ok(Math.abs(run(motor, 0.5).reading(motor.parts.find((p) => p.id === 'M1')).device.speed.now) > 50, 'the motor turns');

  const robot = openExample('robot');
  const sim = run(robot, 0.5);
  const speed = (id) => sim.reading(robot.parts.find((p) => p.id === id)).device.speed.now;
  assert.ok(speed('M1') * speed('M2') < 0, 'the switches stand opposite, so the motors turn opposite');

  const power = openExample('power');
  near(run(power, 0.3).voltageAt('U1.OUT'), 5, 0.1, 'regulator');

  const logic = openExample('logic');
  assert.ok(amps(run(logic, 0.05), logic, 'D1') < 1e-4, 'one switch is not enough');
  set(logic, 'SW2', { on: true });
  assert.ok(amps(run(logic, 0.05), logic, 'D1') > 0.005, 'both switches: light');

  const relay = openExample('relay');
  assert.ok(Math.abs(amps(run(relay, 0.1), relay, 'LA1', '1')) < 1e-4, 'relay off');
  set(relay, 'SW1', { on: true });
  assert.ok(Math.abs(amps(run(relay, 0.1), relay, 'LA1', '1')) > 0.05, 'relay on');
});

test('blinker, running light and amplifier work over time', () => {
  const blinks = rises(openExample('blinker'), 'Q1.C', 4, 4, { longest: 5e-3 });
  assert.ok(blinks.length >= 4, `${blinks.length} blinks in 4 s`);

  const order = [];
  run(openExample('chaser'), 1.2, { longest: 5e-3, each(t, v) { for (let i = 0; i < 7; i++) if (v(`U2.Q${i}`) > 4 && order.at(-1) !== i) order.push(i); } });
  const lights = order.filter((i) => i < 6);
  assert.ok(lights.length > 6 && lights.slice(1).every((x, i) => x === (lights[i] + 1) % 6), `one after the other: ${lights}`);

  let [most, least] = [-9, 9];
  run(openExample('amplifier'), 0.6, { longest: 2e-3, each(t, v) { if (t < 0.2) return; const x = v('U1.1OUT'); most = Math.max(most, x); least = Math.min(least, x); } });
  near((most - least) / 0.4, 10, 0.6, 'ten times');
});

test('the counter counts one for each press', () => {
  const c = openExample('counter');
  const sim = new Simulation();
  sim.build(c);
  const button = c.parts.find((p) => p.type === 'button');
  const digit = c.parts.find((p) => p.type === 'digit');
  const wait = (s) => { sim.solver.jump(); sim.solver.runTo((sim.solver.time ?? sim.solver.now) + s, { budget: 1e6 }); sim.measure(); };
  const lit = () => [...'abcdefg'].filter((s) => sim.voltageAt(`${digit.id}.${s}`) > 1.5).join('');
  sim.solver.longest = 1e-3;
  wait(0.05);
  const shown = [lit()];
  for (let i = 0; i < 3; i++) {
    button.values.on = true; sim.changed(button); wait(0.03);
    button.values.on = false; sim.changed(button); wait(0.03);
    shown.push(lit());
  }
  assert.deepEqual(shown, ['bc', 'abdeg', 'abcdg', 'bcfg'], 'one, two, three, four');
});

test('too much current breaks an LED, and it says why', () => {
  const c = openExample('light');
  set(c, 'R1', { ohms: 10 });
  const sim = new Simulation();
  sim.build(c);
  for (let i = 0; i < 60; i++) sim.advance(1 / 60, { millis: 50 });
  const led = c.parts.find((p) => p.id === 'D1');
  assert.ok(led.broken);
  assert.match(sim.problem(led).text, /mA/);
});

test('strange circuits don’t stop the simulation', () => {
  const strange = [
    circuit({}, ''), circuit({ BT1: ['battery'] }, ''), circuit({ BT1: ['battery'] }, 'BT1.+-BT1.−'), circuit({ R1: ['resistor'] }, 'R1.1-R1.2'),
    circuit({ BT1: ['battery'], BT2: ['battery'] }, 'BT1.+-BT2.− BT1.−-BT2.+'), circuit({ U1: ['timer'], C1: ['capacitor'] }, 'U1.OUT-C1.1'),
    circuit({ L1: ['inductor'], C1: ['capacitor'] }, 'L1.1-C1.1 L1.2-C1.2'),
  ];
  for (const c of strange) {
    const sim = new Simulation();
    sim.build(c);
    for (let i = 0; i < 20; i++) sim.advance(1 / 60, { millis: 20 });
    for (const pin of c.parts.flatMap(pinsOf)) assert.ok(Math.abs(sim.voltageAt(pin)) < 5000, pin);
  }
});

test('every part is complete: pins, drawing, holes', () => {
  for (const [type, kind] of Object.entries(PARTS)) {
    const part = { id: `${kind.letter}1`, type, values: { ...kind.values } };
    assert.deepEqual(Object.keys(kind.symbol.pins).sort(), [...kind.pins].sort(), `${type}: pins in the drawing`);
    for (const { key } of kind.fields) assert.ok(kind.values[key] !== undefined, `${type}: start value for ${key}`);
    assert.equal(typeof (labelOf(part) ?? ''), 'string');
    if (type === 'ground') continue;
    const numbers = FOOTPRINTS[kind.foot]?.holes.map(([n]) => n);
    assert.ok(numbers, `${type}: footprint ${kind.foot}`);
    const pads = padsOf(part);
    assert.equal(pads.length, kind.pins.length, `${type}: a hole for every pin`);
    for (const n of pads.flat()) assert.ok(numbers.includes(n), `${type}: hole ${n}`);
    assert.equal(new Set(pads.flat()).size, pads.flat().length, `${type}: no hole twice`);
  }
  assert.ok(searchParts('dark').includes('lightSensor'));
});

test('values are read the way people write them', () => {
  for (const [text, value] of [['470', 470], ['4k7', 4700], ['4.7k', 4700], ['4,7 kΩ', 4700], ['1M', 1e6], ['100n', 1e-7], ['10u', 1e-5], ['10 µF', 1e-5], ['22p', 22e-12]]) near(read(text), value, Math.abs(value) * 1e-9, text);
  assert.equal(write(4700, 'Ω'), '4.7 kΩ');
  assert.equal(write(1e-7, 'F'), '100 nF');
  assert.ok(nextSold(470, 1) > 470);
});

test('a saved circuit comes back the same, and odd files are refused', () => {
  for (const key of Object.keys(EXAMPLES)) {
    const c = plain(openExample(key));
    assert.deepEqual(plain(readCircuit(JSON.stringify(c))), c, key);
  }
  for (const bad of ['', '{}', '[]', '{"parts":[{"type":"bomb"}],"wires":[]}', '{"parts":[{"type":"__proto__"}],"wires":[]}', '{"parts":[{"type":"led","id":"<img>"}],"wires":[]}']) assert.throws(() => readCircuit(bad), Error, bad);
  const odd = readCircuit('{"name":"x","parts":[{"id":"R1","type":"resistor","x":1e99,"values":{"ohms":-5}}],"wires":[{"a":"R1.1","b":"Q9.B"}],"board":{"key":"x","width":"<b>"}}');
  assert.equal(odd.wires.length, 0);
  assert.ok(odd.parts[0].values.ohms > 0 && Math.abs(odd.parts[0].x) < 5000);
  assert.equal(odd.board, undefined);
});

test('connected pins form one net, also over ground symbols', () => {
  const { of, zero } = findNets(circuit({ BT1: ['battery'], GND1: ['ground'], GND2: ['ground'], R1: ['resistor'] }, 'BT1.−-GND1.0V R1.2-GND2.0V'));
  assert.equal(of.get('BT1.−'), of.get('R1.2'));
  assert.equal(of.get('BT1.−'), zero);
});

test('a second circuit with its own battery works beside the first one', () => {
  const both = circuit({
    BT1: ['battery'], R1: ['resistor', { ohms: 470 }], D1: ['led'],
    PS1: ['supply', { volts: 12 }], R2: ['resistor'], D2: ['led'],
  }, 'BT1.+-R1.1 R1.2-D1.+ D1.−-BT1.− PS1.+-R2.1 R2.2-D2.+ D2.−-PS1.−');
  const sim = new Simulation();
  sim.build(both);
  for (let i = 0; i < 60; i++) sim.advance(1 / 60, { millis: 1000 });
  assert.ok(sim.solver.time > 0.99, `only ${sim.solver.time} s passed`);
  const amps = (id) => Math.abs(sim.reading(both.parts.find((p) => p.id === id)).amps('+')) * 1000;
  assert.ok(Math.abs(amps('D1') - 15) < 1.5, `${amps('D1')} mA`);
  assert.ok(Math.abs(amps('D2') - 10) < 1, `${amps('D2')} mA`);
  assert.equal(sim.solver.unsure, 0);
});
