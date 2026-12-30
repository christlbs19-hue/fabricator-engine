// parts.js — everything you can put in a circuit.
//
// Each kind of part has:
//   name, group, words (extra search words), about (what it is for, in plain words)
//   letter     for its number in the diagram: R1, R2, C1 …
//   symbol     a name from symbols.js, or box() for chips
//   pins       in the order that models.js expects
//   fields     what can be changed; values: what it starts with
//   model(p)   how it behaves; p is the part's own list of values
//   label(p)   the value as written in the diagram
//   check(m)   is it happy? Returns null or { state: 'careful' | 'bad', text, breaks }
//   foot, pads what it looks like on a circuit board, see footprints.js. pads: pin → hole number(s)
// m has the measured numbers: m.volts(pin, pin), m.amps(pin), m.watts, m.device.

import * as M from './models.js';
import { GPIO, PICO_PINS, picoCheck, picoDevice } from './pico/device.js';
import { PROGRAMS } from './pico/programs.js';
import { SYMBOLS, box } from './symbols.js';
import { write } from './values.js';

const ohms = (key = 'ohms', label = 'Resistance') => ({ key, label, kind: 'value', unit: 'Ω', sold: true, min: 0.1, max: 1e8 });
const farad = { key: 'farad', label: 'Capacitance', kind: 'value', unit: 'F', sold: true, min: 1e-12, max: 0.1 };
const choice = (key, label, options) => ({ key, label, kind: 'choice', options });
const slider = (key, label, unit = '%', min = 0, max = 100, step = 1) => ({ key, label, kind: 'slider', unit, min, max, step });
const twoPads = { foot: 'axial', pads: [1, 2] };
const list = (o) => Object.entries(o).map(([k, v]) => [k, v.name]);

const BATTERIES = {
  aa1: { name: '1 × AA, 1.5 V', volts: 1.5, ohms: 0.15, most: 2, mah: 2000 },
  aa2: { name: '2 × AA, 3 V', volts: 3, ohms: 0.3, most: 2, mah: 2000 },
  aa3: { name: '3 × AA, 4.5 V', volts: 4.5, ohms: 0.45, most: 2, mah: 2000 },
  aa4: { name: '4 × AA, 6 V', volts: 6, ohms: 0.6, most: 2, mah: 2000 },
  block: { name: 'Block, 9 V', volts: 9, ohms: 1.5, most: 0.5, mah: 500 },
  coin: { name: 'Coin cell, 3 V', volts: 3, ohms: 15, most: 0.02, mah: 220 },
  lipo1: { name: 'LiPo, 3.7 V', volts: 3.7, ohms: 0.05, most: 10, mah: 1000 },
  lipo2: { name: 'LiPo, 7.4 V', volts: 7.4, ohms: 0.08, most: 20, mah: 1500 },
  usb: { name: 'USB, 5 V', volts: 5, ohms: 0.15, most: 1, mah: 0 },
};
const COLORS = {
  red: { name: 'Red', volts: 2, color: '#ff4a3d' },
  yellow: { name: 'Yellow', volts: 2.1, color: '#ffc92e' },
  green: { name: 'Green', volts: 3, color: '#3fe27a' },
  blue: { name: 'Blue', volts: 3.1, color: '#4d8dff' },
  white: { name: 'White', volts: 3.1, color: '#f4f6ff' },
};
const DIODES = {
  '1N4148': { name: '1N4148, small', leak: 2.52e-9, slope: 1.752, ohms: 0.568, most: 0.2, back: 100 },
  '1N4007': { name: '1N4007, power', leak: 7.02767e-9, slope: 1.80803, ohms: 0.0341512, most: 1, back: 1000 },
  '1N5819': { name: '1N5819, Schottky', leak: 3.17e-5, slope: 1.373, ohms: 0.051, most: 1, back: 40 },
};
const REGULATORS = {
  L7805: { name: 'L7805, 5 V', volts: 5, drop: 1.8, most: 1.5, in: 35, pads: [1, 2, 3] },
  LD1117V33: { name: 'LD1117V33, 3.3 V', volts: 3.3, drop: 1.1, most: 0.8, in: 15, pads: [3, 1, 2] },
  L7812: { name: 'L7812, 12 V', volts: 12, drop: 1.8, most: 1.5, in: 35, pads: [1, 2, 3] },
};
export { BATTERIES, COLORS, DIODES, REGULATORS };

const hot = (watts, rated, what) => {
  if (watts > rated * 3) return { state: 'bad', text: `${write(watts, 'W', 2)} makes ${what} far too hot. It can take ${write(rated, 'W')}.` };
  if (watts > rated) return { state: 'careful', text: `Gets too hot: ${write(watts, 'W', 2)}, and it can take ${write(rated, 'W')}.` };
  return null;
};
const heatOhms = (celsius) => 10e3 * Math.exp(3950 * (1 / (celsius + 273.15) - 1 / 298.15));
const lightOhms = (percent) => 10 ** (5.3 - 0.031 * percent); // 200 kΩ in the dark, about 160 Ω in the sun

/** A transistor or regulator: how much heat it makes. */
const hotChip = (rated, what) => (m) => hot(m.watts, rated, what);

/** Logic chips and others with numbered legs. order: pin names by leg number. */
function chip({ order, sides, wide = 80, title, ...rest }) {
  const pins = [...new Set(order)];
  const pads = pins.map((pin) => order.flatMap((name, i) => (name === pin ? [i + 1] : [])));
  const numbers = Object.fromEntries(pins.map((pin, i) => [pin, pads[i].join(',')]));
  return {
    letter: 'U', pins, pads, foot: `dip${order.length}`,
    symbol: box(title, { ...sides, wide }, numbers), fields: [], values: {}, label: () => title, ...rest,
  };
}

const supplyCheck = (least, most) => (m) => {
  const volts = m.volts('VCC', 'GND');
  if (volts > most * 1.15) return { state: 'bad', breaks: true, text: `${write(volts, 'V')} is too much. This chip takes at most ${most} V.` };
  if (volts < -1) return { state: 'bad', breaks: true, text: 'Plus and minus are swapped.' };
  if (volts > most) return { state: 'careful', text: `${write(volts, 'V')} is more than the ${most} V it is made for.` };
  if (volts < least) return { state: 'careful', text: `Needs at least ${least} V between VCC and GND. It gets ${write(volts, 'V')}.` };
  return null;
};

/** Four gates with two inputs. */
function gates({ title, name, words, about, rule, leftFirst = true }) {
  const order = leftFirst
    ? ['1A', '1B', '1Y', '2A', '2B', '2Y', 'GND', '3Y', '3A', '3B', '4Y', '4A', '4B', 'VCC']
    : ['1Y', '1A', '1B', '2Y', '2A', '2B', 'GND', '3A', '3B', '3Y', '4A', '4B', '4Y', 'VCC'];
  const n = (pin) => [...order].indexOf(pin);
  return chip({
    title, name, group: 'Logic', words, about, order,
    sides: { left: ['1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B'], right: ['1Y', null, '2Y', null, '3Y', null, '4Y'], top: ['VCC'], bottom: ['GND'] },
    model: () => M.logicChip({
      inputs: ['1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B'].map(n), outputs: ['1Y', '2Y', '3Y', '4Y'].map(n), high: n('VCC'), low: n('GND'),
      logic: (v) => [0, 2, 4, 6].map((i) => rule(v[i], v[i + 1])),
    }),
    check: supplyCheck(2, 6),
    inputs: ['1A', '1B', '2A', '2B', '3A', '3B', '4A', '4B'],
  });
}

function inverters({ title, name, words, about, steady }) {
  const order = ['1A', '1Y', '2A', '2Y', '3A', '3Y', 'GND', '4Y', '4A', '5Y', '5A', '6Y', '6A', 'VCC'];
  const n = (pin) => order.indexOf(pin);
  const all = [1, 2, 3, 4, 5, 6];
  return chip({
    title, name, group: 'Logic', words, about, order,
    sides: { left: all.map((i) => `${i}A`), right: all.map((i) => `${i}Y`), top: ['VCC'], bottom: ['GND'] },
    model: () => M.logicChip({
      inputs: all.map((i) => n(`${i}A`)), outputs: all.map((i) => n(`${i}Y`)), high: n('VCC'), low: n('GND'), steady,
      logic: (v) => v.map((x) => !x),
    }),
    check: supplyCheck(2, 6),
    inputs: all.map((i) => `${i}A`),
  });
}

// Which leg of the real board is which pin. GND has eight. Not used: RUN, 3V3_EN, ADC_VREF, AGND.
const PICO_LEGS = [1, 2, 4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 17, 19, 20, 21, 22, 24, 25, 26, 27, 29, 31, 32, 34, 36, 39, 40, [3, 8, 13, 18, 23, 28, 38]];

export const PARTS = {
  // ---- Power ---------------------------------------------------------------------------------
  battery: {
    name: 'Battery', group: 'Power', words: 'cell aa lipo 9v usb source accu', letter: 'BT', symbol: SYMBOLS.battery, pins: ['+', '−'],
    about: 'Gives the circuit its power. Current flows from + through the circuit back to −.',
    fields: [choice('kind', 'Kind', list(BATTERIES))], values: { kind: 'block' },
    model: (p) => M.source(() => BATTERIES[p.kind].volts, () => BATTERIES[p.kind].ohms),
    label: (p) => BATTERIES[p.kind].name.split(', ')[1], order: (p) => BATTERIES[p.kind].name,
    check(m) {
      const { most, name } = BATTERIES[m.values.kind];
      const amps = -m.amps('+');
      if (amps > most * 1.5) return { state: 'bad', short: true, text: `Too much current: ${write(amps, 'A')}. ${m.volts('+', '−') < BATTERIES[m.values.kind].volts * 0.6 ? 'This looks like a short circuit: + and − are connected with almost nothing in between.' : `A ${name.split(',')[0]} gives at most about ${write(most, 'A')}.`}` };
      if (amps < -0.005) return { state: 'careful', text: `It is being charged with ${write(-amps, 'A')}. Most batteries must not be charged like this.` };
      return null;
    },
    foot: 'terminal2', pads: [1, 2],
  },
  supply: {
    name: 'Adjustable supply', group: 'Power', words: 'voltage source lab bench power', letter: 'PS', symbol: SYMBOLS.supply, pins: ['+', '−'],
    about: 'A power supply of which you choose the voltage. It gives at most about 5 A.',
    fields: [{ key: 'volts', label: 'Voltage', kind: 'value', unit: 'V', step: 0.5, min: 0, max: 48 }], values: { volts: 5 },
    model: (p) => M.source(() => p.volts, () => 0.02), label: (p) => write(p.volts, 'V'),
    check: (m) => (-m.amps('+') > 5 ? { state: 'bad', short: true, text: `Too much current: ${write(-m.amps('+'), 'A')}. Look for a short circuit.` } : null),
    foot: 'terminal2', pads: [1, 2],
  },
  signal: {
    name: 'Signal', group: 'Power', words: 'function generator sine square wave ac oscillator frequency pulse', letter: 'G', symbol: SYMBOLS.signal, pins: ['+', '−'],
    about: 'A voltage that goes up and down by itself. For testing filters and amplifiers.',
    fields: [
      choice('wave', 'Shape', [['sine', 'Sine'], ['square', 'Square']]),
      { key: 'frequency', label: 'Times per second', kind: 'value', unit: 'Hz', step: 'sold', min: 0.1, max: 1e5 },
      { key: 'amplitude', label: 'Height', kind: 'value', unit: 'V', step: 0.5, min: 0, max: 48 },
      { key: 'offset', label: 'Middle', kind: 'value', unit: 'V', step: 0.5, min: -48, max: 48 },
    ],
    values: { wave: 'sine', frequency: 10, amplitude: 2, offset: 0 },
    model: (p) => M.signal(p), label: (p) => `${write(p.amplitude, 'V')} ${write(p.frequency, 'Hz')}`,
    foot: 'terminal2', pads: [1, 2],
  },
  ground: {
    name: 'Ground, 0 V', group: 'Power', words: 'gnd earth minus zero mass', letter: 'GND', symbol: SYMBOLS.ground, pins: ['0V'],
    about: 'All ground symbols are connected to each other. It saves long wires back to the −.',
    fields: [], values: {}, label: () => '', model: () => null, virtual: true,
  },

  // ---- Basics --------------------------------------------------------------------------------
  resistor: {
    name: 'Resistor', group: 'Basics', words: 'ohm limit current', letter: 'R', symbol: SYMBOLS.resistor, pins: ['1', '2'],
    about: 'Limits the current. A larger value lets less through.',
    fields: [ohms(), choice('watts', 'Can take', [['0.25', '¼ W'], ['0.5', '½ W'], ['1', '1 W'], ['5', '5 W']])], values: { ohms: 1000, watts: '0.25' },
    model: (p) => M.resistor(() => p.ohms), label: (p) => write(p.ohms, 'Ω'), check: (m) => hot(m.watts, Number(m.values.watts), 'this resistor'), ...twoPads,
  },
  potentiometer: {
    name: 'Turning knob', group: 'Basics', words: 'potentiometer pot variable volume dimmer', letter: 'RV', symbol: SYMBOLS.potentiometer, pins: ['A', 'W', 'B'],
    about: 'A resistor with a knob. W slides between A and B, so it gives any voltage in between.',
    fields: [slider('turn', 'Knob'), ohms('ohms', 'Whole resistance')], values: { ohms: 10000, turn: 50 },
    model: (p) => M.potentiometer(p), label: (p) => write(p.ohms, 'Ω'), check: (m) => hot(m.watts, 0.2, 'this knob'), foot: 'pot', pads: [1, 2, 3],
  },
  capacitor: {
    name: 'Capacitor', group: 'Basics', words: 'ceramic farad store smooth filter', letter: 'C', symbol: SYMBOLS.capacitor, pins: ['1', '2'],
    about: 'Stores a little charge. It smooths voltages, and sets the time in timers.',
    fields: [farad], values: { farad: 100e-9 }, model: (p) => M.capacitor(() => p.farad), label: (p) => write(p.farad, 'F'),
    check: (m) => (Math.abs(m.volts('1', '2')) > 50 ? { state: 'bad', text: `Made for at most 50 V. It gets ${write(m.volts('1', '2'), 'V')}.` } : null), foot: 'disc', pads: [1, 2],
  },
  electrolytic: {
    name: 'Large capacitor', group: 'Basics', words: 'electrolytic polarized elco buffer smooth', letter: 'C', symbol: SYMBOLS.electrolytic, pins: ['+', '−'],
    about: 'Stores much more charge, but has a + and a −. Swapped, a real one can burst.',
    fields: [farad, choice('most', 'Made for', [['16', '16 V'], ['25', '25 V'], ['50', '50 V']])], values: { farad: 100e-6, most: '25' },
    model: (p) => M.capacitor(() => p.farad, 0.2), label: (p) => write(p.farad, 'F'),
    check(m) {
      const v = m.volts('+', '−');
      if (v < -1) return { state: 'bad', text: 'Plus and minus are swapped. A real one can burst.' };
      if (v > Number(m.values.most)) return { state: 'bad', text: `Made for at most ${m.values.most} V. It gets ${write(v, 'V')}.` };
      return null;
    },
    foot: 'can', pads: [1, 2],
  },
  inductor: {
    name: 'Coil', group: 'Basics', words: 'inductor henry choke', letter: 'L', symbol: SYMBOLS.inductor, pins: ['1', '2'],
    about: 'Keeps a current going. Switching it off suddenly gives a high voltage.',
    fields: [{ key: 'henry', label: 'Inductance', kind: 'value', unit: 'H', sold: true, min: 1e-7, max: 10 }], values: { henry: 1e-3 },
    model: (p) => M.inductor(() => p.henry, () => 0.05 + 5 * Math.sqrt(p.henry)), label: (p) => write(p.henry, 'H'), ...twoPads,
  },

  // ---- Light, sound and movement -------------------------------------------------------------
  led: {
    name: 'LED', group: 'Light, motion', words: 'light lamp diode indicator', letter: 'D', symbol: SYMBOLS.led, pins: ['+', '−'],
    about: 'A light. It needs a resistor in line, or it burns out. The long leg is the +.',
    fields: [choice('color', 'Colour', list(COLORS))], values: { color: 'red' }, model: (p) => M.led(COLORS[p.color]), label: (p) => COLORS[p.color].name,
    check(m) {
      const amps = m.amps('+');
      if (amps > 0.06) return { state: 'bad', breaks: true, text: `Burned out: ${write(amps, 'A')} is too much. An LED takes at most about 20 mA. Put a resistor in line.` };
      if (amps > 0.026) return { state: 'careful', text: `${write(amps, 'A')} is too much for long. Use a larger resistor, for at most 20 mA.` };
      if (m.volts('+', '−') < -5) return { state: 'careful', text: 'The LED is the wrong way around for this voltage.' };
      return null;
    },
    foot: 'led', pads: [2, 1],
  },
  lamp: {
    name: 'Lamp', group: 'Light, motion', words: 'bulb light', letter: 'LA', symbol: SYMBOLS.lamp, pins: ['1', '2'],
    about: 'An old-fashioned bulb, 6 V and 0.1 A. It works both ways around.', fields: [], values: {},
    model: () => M.resistor(() => 60), label: () => '6 V', check: (m) => (m.watts > 1.5 ? { state: 'bad', breaks: true, text: 'Burned out. This lamp is made for 6 V.' } : m.watts > 0.85 ? { state: 'careful', text: 'Too bright: it won’t last long. It is made for 6 V.' } : null),
    foot: 'terminal2', pads: [1, 2],
  },
  buzzer: {
    name: 'Buzzer', group: 'Light, motion', words: 'beep sound speaker alarm', letter: 'BZ', symbol: SYMBOLS.buzzer, pins: ['+', '−'],
    about: 'Beeps when it gets 3 to 12 V.', fields: [], values: {}, model: () => M.resistor(() => 400), label: () => '3–12 V',
    check: (m) => (m.volts('+', '−') > 15 ? { state: 'careful', text: 'Made for at most 12 V.' } : null), foot: 'buzzer', pads: [1, 2],
  },
  motor: {
    name: 'Motor', group: 'Light, motion', words: 'dc turn fan wheel drive', letter: 'M', symbol: SYMBOLS.motor, pins: ['1', '2'],
    about: 'A small 3 to 6 V motor. Swap the wires and it turns the other way. Starting takes much more current than running.',
    fields: [slider('load', 'How heavy it works')], values: { load: 20, most: 0.012 },
    model: (p) => M.motor(p, { ohms: 3.5, henry: 1.5e-3, perVolt: 215, inertia: 8e-7, friction: 4e-7 }), label: () => '3–6 V',
    check: (m) => (Math.abs(m.volts('1', '2')) > 9 ? { state: 'careful', text: 'Made for at most 6 V. It gets hot and wears out.' } : null),
    foot: 'terminal2', pads: [1, 2],
  },
  servo: {
    name: 'Servo', group: 'Light, motion', words: 'sg90 robot arm angle pwm', letter: 'SV', symbol: box('Servo', { left: ['Signal', '+', '−'], wide: 60 }), pins: ['Signal', '+', '−'],
    about: 'Turns to an angle. 50 times per second it looks how long the signal is high: 1.5 ms is the middle.',
    fields: [], values: {}, model: () => M.servo(), label: () => 'SG90',
    check: (m) => (m.volts('+', '−') > 7 ? { state: 'bad', text: 'Made for 5 V. It takes at most 6 V.' } : null), foot: 'header3', pads: [1, 2, 3],
  },
  relay: {
    name: 'Relay', group: 'Light, motion', words: 'switch coil contact electromagnet', letter: 'K', symbol: SYMBOLS.relay, pins: ['C1', 'C2', 'COM', 'NC', 'NO'],
    about: 'A switch worked by a coil, 5 V. Without current COM touches NC, with current COM touches NO.',
    fields: [], values: {}, model: () => M.relay({ ohms: 70, henry: 0.1, pulls: 0.04 }), label: () => '5 V',
    check: (m) => (m.device.peak > 20 ? { state: 'careful', text: 'A high voltage when switching off. Put a diode across the coil.' } : null), foot: 'relay', pads: [2, 5, 1, 4, 3],
  },

  // ---- Switches and sensors ------------------------------------------------------------------
  switch: {
    name: 'Switch', group: 'Switches', words: 'on off toggle', letter: 'SW', symbol: SYMBOLS.switch, pins: ['1', '2'],
    about: 'Stays on or off.', fields: [choice('on', 'Now', [[false, 'Off'], [true, 'On']])], values: { on: false },
    model: (p) => M.contact(() => p.on), label: () => '', foot: 'header2', pads: [1, 2],
  },
  button: {
    name: 'Push button', group: 'Switches', words: 'press momentary key', letter: 'SW', symbol: SYMBOLS.button, pins: ['1', '2'],
    about: 'Connects only while you press it.', fields: [], values: { on: false }, model: (p) => M.contact(() => p.on), label: () => '', foot: 'button', pads: [1, 2],
  },
  changeover: {
    name: 'Two-way switch', group: 'Switches', words: 'spdt changeover choose', letter: 'SW', symbol: SYMBOLS.changeover, pins: ['COM', 'A', 'B'],
    about: 'Connects COM to either A or B.', fields: [choice('to', 'Now', [['A', 'A'], ['B', 'B']])], values: { to: 'A' },
    model: (p) => M.together(3, [{ device: M.contact(() => p.to === 'A'), on: [0, 1] }, { device: M.contact(() => p.to === 'B'), on: [0, 2] }]),
    label: () => '', foot: 'header3', pads: [2, 1, 3],
  },
  lightSensor: {
    name: 'Light sensor', group: 'Switches', words: 'sensor ldr photoresistor dark night', letter: 'R', symbol: SYMBOLS.lightSensor, pins: ['1', '2'],
    about: 'A resistor that changes with light: about 200 kΩ in the dark, a few hundred Ω in the sun.',
    fields: [slider('light', 'Light')], values: { light: 50 }, model: (p) => M.resistor(() => lightOhms(p.light)), label: () => 'LDR', show: (m) => write(lightOhms(m.values.light), 'Ω', 2),
    foot: 'disc', pads: [1, 2],
  },
  heatSensor: {
    name: 'Heat sensor', group: 'Switches', words: 'sensor ntc thermistor temperature', letter: 'TH', symbol: SYMBOLS.heatSensor, pins: ['1', '2'],
    about: 'A resistor that changes with the temperature: 10 kΩ at 25 °C, and less when it is warmer.',
    fields: [slider('celsius', 'Temperature', '°C', -20, 100)], values: { celsius: 25 }, model: (p) => M.resistor(() => heatOhms(p.celsius)), label: () => 'NTC 10 kΩ', show: (m) => write(heatOhms(m.values.celsius), 'Ω', 2),
    foot: 'disc', pads: [1, 2],
  },

  // ---- Diodes and transistors ----------------------------------------------------------------
  diode: {
    name: 'Diode', group: 'Transistors', words: 'one way rectifier flyback protection schottky', letter: 'D', symbol: SYMBOLS.diode, pins: ['+', '−'],
    about: 'Lets current through one way only, from + to −. The ring on the part is the −.',
    fields: [choice('kind', 'Kind', list(DIODES))], values: { kind: '1N4148' },
    model: (p) => { const { leak, slope, ohms: r, back } = DIODES[p.kind]; return M.diode({ leak: () => leak, slope, ohms: r, breakdown: back }); },
    label: (p) => p.kind, order: (p) => p.kind,
    check(m) {
      const { most } = DIODES[m.values.kind];
      const amps = m.amps('+');
      if (amps > most * 3) return { state: 'bad', breaks: true, text: `Burned out: ${write(amps, 'A')}. It takes at most ${write(most, 'A')}.` };
      return amps > most ? { state: 'careful', text: `${write(amps, 'A')} is more than the ${write(most, 'A')} it can take.` } : null;
    },
    foot: 'diode', pads: [2, 1],
  },
  zener: {
    name: 'Zener diode', group: 'Transistors', words: 'reference voltage limit', letter: 'D', symbol: SYMBOLS.zener, pins: ['+', '−'],
    about: 'Used backwards: it keeps the voltage at a fixed value. Always with a resistor.',
    fields: [choice('volts', 'Voltage', [['3.3', '3.3 V'], ['5.1', '5.1 V'], ['9.1', '9.1 V'], ['12', '12 V']])], values: { volts: '5.1' },
    model: (p) => M.diode({ leak: () => 1e-14, slope: 1, ohms: 2, breakdown: Number(p.volts), at: 5e-3 }), label: (p) => `${p.volts} V`, check: (m) => hot(m.watts, 0.5, 'this diode'), foot: 'diode', pads: [2, 1],
  },
  npn: {
    name: 'NPN transistor', group: 'Transistors', words: 'bjt 2n2222 amplifier switch bipolar', letter: 'Q', symbol: SYMBOLS.npn, pins: ['C', 'B', 'E'],
    about: 'A small current into B lets a large current flow from C to E. Put a resistor before B.', fields: [], values: {},
    model: () => M.bipolar({ sign: 1, leak: 14.34e-15, gain: 255.9, backGain: 6.092, early: 74.03, most: 40 }), label: () => 'PN2222A',
    check: (m) => (m.amps('B') > 0.05 ? { state: 'careful', text: `${write(m.amps('B'), 'A')} into B is too much. Use a resistor before B.` } : hot(m.watts, 0.6, 'this transistor')), foot: 'to92', pads: [3, 2, 1],
  },
  pnp: {
    name: 'PNP transistor', group: 'Transistors', words: 'bjt 2n2907 amplifier switch bipolar', letter: 'Q', symbol: SYMBOLS.pnp, pins: ['C', 'B', 'E'],
    about: 'The mirror image of an NPN: current flows from E to C when B is pulled low. E goes to +.', fields: [], values: {},
    model: () => M.bipolar({ sign: -1, leak: 650.6e-18, gain: 231.7, backGain: 3.563, early: 115.7, most: 60 }), label: () => 'PN2907A',
    check: (m) => (-m.amps('B') > 0.05 ? { state: 'careful', text: `${write(-m.amps('B'), 'A')} from B is too much. Use a resistor before B.` } : hot(m.watts, 0.6, 'this transistor')), foot: 'to92', pads: [3, 2, 1],
  },
  nmos: {
    name: 'N-MOSFET', group: 'Transistors', words: 'irlz44n switch motor power fet', letter: 'Q', symbol: SYMBOLS.nmos, pins: ['G', 'D', 'S'],
    about: 'A strong switch. A voltage of 3 V or more on G connects D to S. No current flows into G.', fields: [], values: {},
    model: () => M.mosfet({ sign: 1, opens: 1.8, strength: 14, most: 55 }), label: () => 'IRLZ44N',
    check: (m) => (Math.abs(m.volts('G', 'S')) > 16 ? { state: 'bad', breaks: true, text: 'More than 16 V on G. That breaks it.' } : hot(m.watts, 2, 'this transistor')), foot: 'to220', pads: [1, 2, 3],
  },
  pmos: {
    name: 'P-MOSFET', group: 'Transistors', words: 'irf9540 switch high side power fet', letter: 'Q', symbol: SYMBOLS.pmos, pins: ['G', 'D', 'S'],
    about: 'S goes to +. It connects when G is at least 5 V lower than S.', fields: [], values: {},
    model: () => M.mosfet({ sign: -1, opens: 3, strength: 10, most: 100 }), label: () => 'IRF9540N',
    check: (m) => (Math.abs(m.volts('G', 'S')) > 20 ? { state: 'bad', breaks: true, text: 'More than 20 V between G and S. That breaks it.' } : hot(m.watts, 2, 'this transistor')), foot: 'to220', pads: [1, 2, 3],
  },

  // ---- Chips ---------------------------------------------------------------------------------
  regulator: {
    name: 'Voltage regulator', group: 'Chips', words: '7805 3.3v 5v 12v ldo steady power', letter: 'U',
    symbol: box('', { left: ['IN'], right: ['OUT'], bottom: ['GND'], wide: 80 }), pins: ['IN', 'GND', 'OUT'],
    about: 'Makes a steady voltage out of a higher one. What is too much becomes heat.',
    fields: [choice('kind', 'Kind', list(REGULATORS))], values: { kind: 'L7805' }, model: (p) => M.regulator(REGULATORS[p.kind]), label: (p) => p.kind,
    check(m) {
      const { volts, drop, in: most } = REGULATORS[m.values.kind];
      const vin = m.volts('IN', 'GND');
      if (vin > most) return { state: 'bad', breaks: true, text: `At most ${most} V on IN.` };
      if (vin > 0.5 && vin < volts + drop - 0.05) return { state: 'careful', text: `Needs at least ${write(volts + drop, 'V')} on IN. It gets ${write(vin, 'V')}.` };
      return hot(m.watts, 2, 'it');
    },
    foot: 'to220', pads: (p) => REGULATORS[p.kind].pads,
  },
  timer: chip({
    title: 'NE555', name: '555 timer', group: 'Chips', words: 'ne555 blink oscillator delay astable monostable', about: 'The best-known timer chip. Blinks, beeps and waits. THR and TRIG watch the voltage on a capacitor.',
    order: ['GND', 'TRIG', 'OUT', 'RESET', 'CTRL', 'THR', 'DIS', 'VCC'],
    sides: { left: ['DIS', 'THR', 'TRIG', 'CTRL'], right: ['OUT', null, null, 'RESET'], top: ['VCC'], bottom: ['GND'] }, wide: 100,
    model: () => M.timer555(), check: supplyCheck(4.5, 16),
  }),
  opamp: chip({
    title: 'LM358', name: 'Op-amp, two', group: 'Chips', words: 'lm358 amplifier compare operational', about: 'Compares + and −, and makes the difference 100 000 times larger. With resistors it is an exact amplifier.',
    order: ['1OUT', '1−', '1+', 'GND', '2+', '2−', '2OUT', 'VCC'],
    sides: { left: ['1+', '1−', '2+', '2−'], right: ['1OUT', null, '2OUT'], top: ['VCC'], bottom: ['GND'] }, wide: 100,
    model: () => M.opamps([{ plus: 2, minus: 1, out: 0 }, { plus: 4, minus: 5, out: 6 }], 7, 3), check: supplyCheck(3, 32),
  }),
  driver: chip({
    title: 'L293D', name: 'Motor driver', group: 'Chips', words: 'l293d h-bridge motor direction robot', about: 'Lets a chip or Pico drive two motors, both ways around. Motor power goes on VM, 5 V on VCC.',
    order: ['EN12', '1A', '1Y', 'GND', 'GND', '2Y', '2A', 'VM', 'EN34', '3A', '3Y', 'GND', 'GND', '4Y', '4A', 'VCC'],
    sides: { left: ['EN12', '1A', '2A', 'EN34', '3A', '4A'], right: ['1Y', '2Y', null, '3Y', '4Y'], top: ['VCC', 'VM'], bottom: ['GND'] }, wide: 100,
    // Pin numbers here: EN12 0, 1A 1, 1Y 2, GND 3, 2Y 4, 2A 5, VM 6, EN34 7, 3A 8, 3Y 9, 4Y 10, 4A 11, VCC 12
    model: () => M.bridge([{ input: 1, enable: 0, out: 2 }, { input: 5, enable: 0, out: 4 }, { input: 8, enable: 7, out: 9 }, { input: 11, enable: 7, out: 10 }], { ground: 3, logic: 12, power: 6 }),
    check(m) {
      const most = Math.max(...['1Y', '2Y', '3Y', '4Y'].map((pin) => Math.abs(m.amps(pin))));
      if (most > 1.3) return { state: 'bad', text: `${write(most, 'A')} through one output. It can take 0.6 A.` };
      return supplyCheck(4.5, 36)(m) ?? (most > 0.65 ? { state: 'careful', text: `${write(most, 'A')} through one output. It can take 0.6 A for long.` } : null);
    },
  }),

  // ---- Logic ---------------------------------------------------------------------------------
  and: gates({ title: '74HC08', name: 'AND, four', words: 'gate 7408', about: 'Y is high only if A and B are both high.', rule: (a, b) => a && b }),
  or: gates({ title: '74HC32', name: 'OR, four', words: 'gate 7432', about: 'Y is high if A or B is high.', rule: (a, b) => a || b }),
  nand: gates({ title: '74HC00', name: 'NAND, four', words: 'gate 7400', about: 'The opposite of AND. You can build every other gate with it.', rule: (a, b) => !(a && b) }),
  nor: gates({ title: '74HC02', name: 'NOR, four', words: 'gate 7402', about: 'The opposite of OR.', rule: (a, b) => !(a || b), leftFirst: false }),
  xor: gates({ title: '74HC86', name: 'XOR, four', words: 'gate 7486 exclusive', about: 'Y is high if A and B are different.', rule: (a, b) => a !== b }),
  not: inverters({ title: '74HC04', name: 'NOT, six', words: 'inverter gate 7404', about: 'Y is the opposite of A.' }),
  schmitt: inverters({ title: '74HC14', name: 'NOT with clean switching, six', words: 'schmitt trigger inverter 7414 debounce', about: 'The opposite of A, without doubt around the middle. Good for slow or noisy inputs.', steady: true }),
  memory: chip({
    title: '74HC74', name: 'Memory, two bits', group: 'Logic', words: 'flip flop d latch 7474 divide', about: 'When CLK goes high, Q takes over D and keeps it. Connect D to ~Q, and it halves a rhythm.',
    order: ['~1CLR', '1D', '1CLK', '~1PRE', '1Q', '~1Q', 'GND', '~2Q', '2Q', '~2PRE', '2CLK', '2D', '~2CLR', 'VCC'],
    sides: { left: ['1D', '1CLK', '~1PRE', '~1CLR', '2D', '2CLK', '~2PRE', '~2CLR'], right: ['1Q', '~1Q', null, null, '2Q', '~2Q'], top: ['VCC'], bottom: ['GND'] }, wide: 100,
    model() {
      const q = [false, false];
      return M.logicChip({
        inputs: [0, 1, 2, 3, 12, 11, 10, 9], outputs: [4, 5, 8, 7], high: 13, low: 6,
        logic(v, rose) {
          [0, 1].forEach((k) => {
            const [clear, d, clock, preset] = [v[k * 4], v[k * 4 + 1], rose[k * 4 + 2], v[k * 4 + 3]];
            if (!clear) q[k] = false;
            else if (!preset) q[k] = true;
            else if (clock) q[k] = d;
          });
          return [q[0], !q[0], q[1], !q[1]];
        },
      });
    },
    check: supplyCheck(2, 6), inputs: ['1D', '1CLK', '~1PRE', '~1CLR', '2D', '2CLK', '~2PRE', '~2CLR'],
  }),
  chaser: chip({
    title: 'CD4017', name: 'Counter to ten', group: 'Logic', words: 'cd4017 decade counter running light chaser knight rider', about: 'One output is high at a time. Each time CLK goes high, the next one takes over.',
    order: ['Q5', 'Q1', 'Q0', 'Q2', 'Q6', 'Q7', 'Q3', 'GND', 'Q8', 'Q4', 'Q9', 'CARRY', 'STOP', 'CLK', 'RESET', 'VCC'],
    sides: { left: ['CLK', 'STOP', 'RESET'], right: ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9', 'CARRY'], top: ['VCC'], bottom: ['GND'] }, wide: 100,
    model() {
      let count = 0;
      const places = [2, 1, 3, 6, 9, 0, 4, 5, 8, 10]; // the pins of Q0 … Q9
      return M.logicChip({
        inputs: [13, 12, 14], outputs: [...places, 11], high: 15, low: 7, ohms: 350, least: 3, most: 15,
        logic([clock, stop, reset], [rose]) {
          if (reset) count = 0;
          else if (clock && rose && !stop) count = (count + 1) % 10;
          return [...places.map((_, i) => i === count), count < 5];
        },
      });
    },
    check: supplyCheck(3, 15), inputs: ['CLK', 'STOP', 'RESET'],
  }),
  shifter: chip({
    title: '74HC595', name: 'More outputs, eight', group: 'Logic', words: '74hc595 shift register serial', about: 'Turns three wires into eight outputs. Bits enter at SER on each CLK. LATCH shows them.',
    order: ['QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH', 'GND', 'QH2', '~CLR', 'CLK', 'LATCH', '~OE', 'SER', 'QA', 'VCC'],
    sides: { left: ['SER', 'CLK', 'LATCH', '~CLR', '~OE'], right: ['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH', 'QH2'], top: ['VCC'], bottom: ['GND'] }, wide: 100,
    model() {
      let bits = Array(8).fill(false);
      let shown = bits;
      return M.logicChip({
        inputs: [13, 10, 11, 9, 12], outputs: [14, 0, 1, 2, 3, 4, 5, 6, 8], high: 15, low: 7,
        logic([data, , , clear, off], [, clock, latch]) {
          if (latch) shown = bits;
          if (!clear) bits = Array(8).fill(false);
          else if (clock) bits = [data, ...bits.slice(0, 7)];
          return [...shown.map((b) => (off ? null : b)), bits[7]];
        },
      });
    },
    check: supplyCheck(2, 6), inputs: ['SER', 'CLK', 'LATCH', '~CLR', '~OE'],
  }),
  digitCounter: chip({
    title: 'CD4026', name: 'Counter for a digit', group: 'Logic', words: 'cd4026 seven segment counter decoder number', about: 'Counts 0 to 9 and lights the right segments of a digit. CARRY goes to the CLK of the next digit.',
    order: ['CLK', 'STOP', 'SHOW', 'SHOWN', 'CARRY', 'f', 'g', 'GND', 'd', 'a', 'e', 'b', 'c', 'C2', 'RESET', 'VCC'],
    sides: { left: ['CLK', 'STOP', 'SHOW', 'RESET'], right: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'CARRY', 'SHOWN', 'C2'], top: ['VCC'], bottom: ['GND'] }, wide: 100,
    model() {
      let count = 0;
      const shapes = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
      return M.logicChip({
        inputs: [0, 1, 2, 14], outputs: [9, 11, 12, 8, 10, 5, 6, 4, 3, 13], high: 15, low: 7, ohms: 500, least: 3, most: 15,
        logic([, stop, show, reset], [rose]) {
          if (reset) count = 0;
          else if (rose && !stop) count = (count + 1) % 10;
          return [...[...'abcdefg'].map((l) => show && shapes[count].includes(l)), count < 5, show, count !== 2];
        },
      });
    },
    check: supplyCheck(3, 15), inputs: ['CLK', 'STOP', 'SHOW', 'RESET'],
  }),
  pico: {
    name: 'Raspberry Pi Pico', group: 'Chips', words: 'microcontroller arduino computer program python code rp2040 board', letter: 'U',
    about: 'A small computer that runs your own Python program. Its pins work with 3.3 V and give at most 12 mA each.',
    symbol: box('Pico', { left: PICO_PINS.slice(0, 13), right: PICO_PINS.slice(13, 26), top: ['VBUS', null, 'VSYS', null, '3V3'], bottom: ['GND'], wide: 100 }, Object.fromEntries(PICO_PINS.map((pin, i) => [pin, pin === 'GND' ? '3,8…' : PICO_LEGS[i]]))),
    pins: PICO_PINS, fields: [choice('power', 'Power', [['usb', 'USB cable'], ['pins', 'From VSYS']])], values: { power: 'usb', code: PROGRAMS.blink.code },
    model: (p) => picoDevice(p), label: () => 'Pico', check: (m) => picoCheck(m, write), foot: 'pico', pads: PICO_LEGS, inputs: [], gpio: GPIO,
  },
  digit: {
    ...chip({
      title: '', name: 'Digit', group: 'Light, motion', words: 'seven segment 7 display number', about: 'Seven LEDs in the shape of an 8. All minus sides are on K. Each segment needs its own resistor, unless the chip limits the current.',
      order: ['e', 'd', 'K', 'c', 'dot', 'b', 'a', 'K', 'f', 'g'], sides: { left: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dot'], bottom: ['K'], wide: 100 },
      model: () => M.together(9, [6, 5, 3, 1, 0, 7, 8, 4].map((pin) => ({ device: M.led({ volts: 2 }), on: [pin, 2] }))),
      check(m) {
        const most = Math.max(...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dot'].map((pin) => m.amps(pin)));
        return most > 0.06 ? { state: 'bad', breaks: true, text: `Burned out: ${write(most, 'A')} through one segment. Use resistors.` } : most > 0.026 ? { state: 'careful', text: `${write(most, 'A')} through one segment is too much for long.` } : null;
      },
    }),
    letter: 'DS', label: () => 'Red', foot: 'digit',
  },

  // ---- Measuring -----------------------------------------------------------------------------
  voltmeter: {
    name: 'Voltmeter', group: 'Meters', words: 'volt meter measure', letter: 'V', symbol: SYMBOLS.voltmeter, pins: ['+', '−'],
    about: 'Shows the voltage between two places. Connect it next to a part, not in line.', fields: [], values: {}, model: () => M.resistor(() => 1e7), label: () => '',
    show: (m) => write(m.volts('+', '−'), 'V'), foot: 'header2', pads: [1, 2], meter: true,
  },
  ammeter: {
    name: 'Current meter', group: 'Meters', words: 'ampere ammeter measure', letter: 'A', symbol: SYMBOLS.ammeter, pins: ['+', '−'],
    about: 'Shows the current through it. Connect it in line. Across a battery it is a short circuit!', fields: [], values: {}, model: () => M.resistor(() => 0.01), label: () => '',
    show: (m) => write(m.amps('+'), 'A'), foot: 'header2', pads: [1, 2], meter: true,
  },
};

export const GROUPS = ['Power', 'Basics', 'Light, motion', 'Switches', 'Transistors', 'Chips', 'Logic', 'Meters'];

/** The pads of a part's pins; a few parts differ by kind. */
export const padsOf = (part) => {
  const { pads } = PARTS[part.type];
  return typeof pads === 'function' ? pads(part.values) : pads;
};
export const labelOf = (part) => PARTS[part.type].label(part.values);

/** Find parts by name or by what they do. */
export function searchParts(text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const rank = ([, part]) => (part.name.toLowerCase().startsWith(words[0]) ? 0 : part.name.toLowerCase().includes(words[0]) ? 1 : 2);
  return Object.entries(PARTS)
    .filter(([, p]) => words.every((w) => `${p.name} ${p.words} ${p.group} ${p.about}`.toLowerCase().includes(w)))
    .sort((a, b) => rank(a) - rank(b)).map(([type]) => type);
}
