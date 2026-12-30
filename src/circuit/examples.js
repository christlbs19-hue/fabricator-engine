// examples.js — finished circuits to start from. They are ordinary circuits: change anything.
//
// parts: id: [type, x, y, quarter turns, values]. wires: "pin-pin pin-pin …".
// tests/circuit.test.js checks that every one of them does what its text says.

import { PARTS } from './parts.js';
import { PROGRAMS } from './pico/programs.js';

const R = (ohms) => ({ ohms });

export const EXAMPLES = {
  light: {
    name: 'A light', about: 'A battery, a resistor and an LED. The resistor keeps the current small. Make it smaller and see what happens.',
    parts: { BT1: ['battery', -100, 0], R1: ['resistor', -20, -70, 0, R(470)], D1: ['led', 60, 0, 1] },
    wires: 'BT1.+-R1.1 R1.2-D1.+ D1.−-BT1.−', graph: ['D1.+'],
  },
  button: {
    name: 'Light with a button', about: 'Press the button on the drawing. The capacitor keeps the light on for a moment.',
    parts: { BT1: ['battery', -130, 0], SW1: ['button', -60, -70], C1: ['electrolytic', 0, 0, 1, { farad: 470e-6 }], R1: ['resistor', 60, -70, 0, R(680)], D1: ['led', 130, 0, 1] },
    wires: 'BT1.+-SW1.1 SW1.2-C1.+ C1.+-R1.1 R1.2-D1.+ D1.−-C1.− C1.−-BT1.−', graph: ['C1.+'],
  },
  dimmer: {
    name: 'Dimmer', about: 'Turn the knob. The transistor follows it, so a tiny current sets a larger one.',
    parts: { BT1: ['battery', -150, 0], RV1: ['potentiometer', -70, 0, 1, { ohms: 10000, turn: 40 }], R1: ['resistor', 0, 0, 0, R(1000)], Q1: ['npn', 70, 0], D1: ['led', 80, -70, 1, { color: 'yellow' }], R2: ['resistor', 80, 70, 1, R(330)] },
    wires: 'BT1.+-RV1.A RV1.B-BT1.− RV1.W-R1.1 R1.2-Q1.B Q1.C-D1.− D1.+-RV1.A Q1.E-R2.1 R2.2-RV1.B', graph: ['Q1.B', 'Q1.E'],
  },
  night: {
    name: 'Night light', about: 'Tap the light sensor and make it dark with the slider. Then the LED goes on.',
    parts: { BT1: ['battery', -150, 0], R1: ['resistor', -60, -60, 1, R(47000)], R2: ['lightSensor', -60, 50, 1, { light: 70 }], Q1: ['npn', 50, 0], R3: ['resistor', 60, -140, 1, R(390)], D1: ['led', 60, -70, 1, { color: 'white' }] },
    wires: 'BT1.+-R1.1 R1.2-R2.1 R2.2-BT1.− R1.2-Q1.B Q1.E-R2.2 D1.−-Q1.C R3.2-D1.+ R3.1-R1.1', graph: ['Q1.B', 'Q1.C'],
  },
  blinker: {
    name: 'Blinker with two transistors', about: 'Each transistor switches the other one off, over and over. The capacitors set the rhythm.',
    parts: {
      BT1: ['battery', -190, 0], R1: ['resistor', -110, -120, 1, R(390)], R2: ['resistor', -40, -120, 1, R(47000)], R3: ['resistor', 40, -120, 1, R(47000)], R4: ['resistor', 110, -120, 1, R(390)],
      D1: ['led', -110, -50, 1], D2: ['led', 110, -50, 1, { color: 'yellow' }], C1: ['electrolytic', -60, -10, 0, { farad: 10e-6 }], C2: ['electrolytic', 60, -10, 2, { farad: 10e-6 }], Q1: ['npn', -120, 60], Q2: ['npn', 100, 60],
    },
    wires: 'BT1.+-R1.1 R1.1-R2.1 R2.1-R3.1 R3.1-R4.1 R1.2-D1.+ R4.2-D2.+ D1.−-Q1.C D2.−-Q2.C Q1.C-C1.+ Q2.C-C2.+ C1.−-R2.2 C2.−-R3.2 R2.2-Q2.B R3.2-Q1.B Q1.E-Q2.E Q1.E-BT1.−', graph: ['Q1.C', 'Q2.C'],
  },
  timer: {
    name: 'Blinker with a 555', about: 'The best-known chip there is. R1, R2 and C1 set the rhythm: larger is slower.',
    parts: {
      BT1: ['battery', -230, 0], R1: ['resistor', -140, -100, 1, R(10000)], R2: ['resistor', -140, -20, 1, R(47000)], C1: ['electrolytic', -140, 70, 1, { farad: 10e-6 }], U1: ['timer', 0, 0], C2: ['capacitor', -80, 110, 1, { farad: 10e-9 }],
      R3: ['resistor', 120, -30, 0, R(470)], D1: ['led', 180, 40, 1, { color: 'green' }],
    },
    wires: 'BT1.+-R1.1 R1.1-U1.VCC R1.2-R2.1 R2.1-U1.DIS R2.2-C1.+ R2.2-U1.THR U1.THR-U1.TRIG U1.CTRL-C2.1 C2.2-C1.− C1.−-BT1.− U1.GND-C2.2 U1.VCC-U1.RESET U1.OUT-R3.1 R3.2-D1.+ D1.−-U1.GND', graph: ['U1.THR', 'U1.OUT'],
  },
  chaser: {
    name: 'Running light', about: 'The 555 gives the rhythm, the counter hands it to the next light.',
    parts: {
      BT1: ['battery', -330, 0], R1: ['resistor', -250, -110, 1, R(1000)], R2: ['resistor', -250, -30, 1, R(68000)], C1: ['electrolytic', -250, 60, 1, { farad: 1e-6 }], U1: ['timer', -130, 0], U2: ['chaser', 50, 0],
      ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`D${i + 1}`, ['led', 180 + i * 50, -110, 1, { color: ['red', 'yellow', 'green', 'green', 'yellow', 'red'][i] }]])), R3: ['resistor', 180, 60, 1, R(470)],
    },
    wires: `BT1.+-R1.1 R1.1-U1.VCC R1.2-R2.1 R2.1-U1.DIS R2.2-C1.+ R2.2-U1.THR U1.THR-U1.TRIG C1.−-BT1.− U1.GND-C1.− U1.VCC-U1.RESET U1.OUT-U2.CLK U1.VCC-U2.VCC U1.GND-U2.GND U2.STOP-U2.GND U2.Q6-U2.RESET
      ${Array.from({ length: 6 }, (_, i) => `U2.Q${i}-D${i + 1}.+`).join(' ')} D1.−-R3.1 ${Array.from({ length: 5 }, (_, i) => `D${i + 1}.−-D${i + 2}.−`).join(' ')} R3.2-U2.GND`, graph: ['U1.OUT', 'U2.Q0', 'U2.Q1'],
  },
  motor: {
    name: 'Motor with a MOSFET', about: 'Hold the button and the motor runs. The diode catches the spike when it stops: remove it and look at the graph.',
    parts: { BT1: ['battery', -160, 0, 0, { kind: 'aa4' }], SW1: ['button', -80, -60], R1: ['resistor', -20, 0, 0, R(220)], R2: ['resistor', 20, 70, 1, R(10000)], Q1: ['nmos', 90, 20], M1: ['motor', 100, -60, 1], D1: ['diode', 170, -60, 3, { kind: '1N5819' }] },
    wires: 'BT1.+-SW1.1 SW1.2-R1.1 R1.2-Q1.G R1.2-R2.1 R2.2-BT1.− Q1.S-R2.2 M1.2-Q1.D M1.1-BT1.+ D1.+-M1.2 D1.−-M1.1', graph: ['Q1.D'],
  },
  robot: {
    name: 'Two motors, both ways', about: 'The switches choose which way each wheel turns, as in a robot car. This chip is made for it.',
    parts: {
      BT1: ['battery', -270, 10, 0, { kind: 'lipo2' }], U1: ['regulator', -170, -90], U2: ['driver', 40, 0], U3: ['not', -90, 150], SW1: ['switch', -190, 90, 0, { on: true }], SW2: ['switch', -190, 150, 0, { on: false }], R1: ['resistor', -190, 210, 0, R(10000)], R2: ['resistor', -190, 250, 0, R(10000)],
      M1: ['motor', 190, -60, 1], M2: ['motor', 190, 60, 1],
    },
    wires: `BT1.+-U1.IN BT1.−-U1.GND BT1.+-U2.VM U1.OUT-U2.VCC U1.OUT-U2.EN12 U2.EN12-U2.EN34 U1.OUT-SW1.1 SW1.1-SW2.1 U1.OUT-U3.VCC SW1.2-U3.1A SW2.2-U3.2A R1.2-U3.1A R2.2-U3.2A R1.1-R2.1 R2.1-BT1.− U3.GND-R2.1
      SW1.2-U2.1A U3.1Y-U2.2A SW2.2-U2.3A U3.2Y-U2.4A U2.1Y-M1.1 U2.2Y-M1.2 U2.3Y-M2.1 U2.4Y-M2.2 U2.GND-BT1.− U3.3A-U3.GND U3.4A-U3.GND U3.5A-U3.GND U3.6A-U3.GND`, graph: ['U2.1Y', 'U2.2Y'],
  },
  power: {
    name: '5 V from a battery', about: 'Power for a Pico or chips: always 5 V, also when the battery gets lower. The capacitors keep it calm.',
    parts: { BT1: ['battery', -170, 0], C1: ['electrolytic', -90, 10, 1, { farad: 100e-6 }], U1: ['regulator', 0, -40], C2: ['electrolytic', 90, 10, 1, { farad: 10e-6 }], R1: ['resistor', 150, -40, 0, R(330)], D1: ['led', 210, 20, 1, { color: 'green' }] },
    wires: 'BT1.+-C1.+ C1.+-U1.IN U1.OUT-C2.+ C2.+-R1.1 R1.2-D1.+ D1.−-C2.− C2.−-U1.GND U1.GND-C1.− C1.−-BT1.−', graph: ['U1.IN', 'U1.OUT'],
  },
  amplifier: {
    name: 'Amplifier', about: 'Makes a small signal ten times larger, and upside down. R2 divided by R1 is how much.',
    parts: { BT1: ['battery', -230, 0], R3: ['resistor', -150, -50, 1, R(1000)], R4: ['resistor', -150, 50, 1, R(1000)], G1: ['signal', -90, 130, 0, { frequency: 5, amplitude: 0.2, offset: 0 }], R1: ['resistor', -60, 70, 0, R(10000)], U1: ['opamp', 60, 0], R2: ['resistor', 60, 130, 0, R(100000)] },
    wires: 'BT1.+-R3.1 R3.1-U1.VCC R3.2-R4.1 R4.2-BT1.− U1.GND-R4.2 R3.2-U1.1+ G1.−-R3.2 G1.+-R1.1 R1.2-U1.1− U1.1−-R2.1 R2.2-U1.1OUT', graph: ['G1.+', 'U1.1OUT'],
  },
  logic: {
    name: 'Two buttons and logic', about: 'The light goes on only if both switches are on. Swap the chip for OR and try again.',
    parts: { PS1: ['supply', -220, 0], SW1: ['switch', -130, -90, 0, { on: true }], SW2: ['switch', -130, -40], R1: ['resistor', -100, 40, 1, R(10000)], R2: ['resistor', -60, 80, 1, R(10000)], U1: ['and', 40, 0], R3: ['resistor', 150, -80, 0, R(330)], D1: ['led', 210, 0, 1] },
    wires: 'PS1.+-SW1.1 SW1.1-SW2.1 SW1.2-U1.1A SW2.2-U1.1B R1.1-U1.1A R2.1-U1.1B R1.2-PS1.− R2.2-R1.2 PS1.+-U1.VCC U1.GND-R2.2 U1.1Y-R3.1 R3.2-D1.+ D1.−-U1.GND U1.2A-U1.2B U1.2B-U1.3A U1.3A-U1.3B U1.3B-U1.4A U1.4A-U1.4B U1.4B-U1.GND', graph: ['U1.1Y'],
  },
  counter: {
    name: 'Counting digit', about: 'Every press counts one further. The Schmitt trigger makes the press clean, or it would count twice.',
    parts: {
      BT1: ['battery', -300, 0, 0, { kind: 'aa4' }], R1: ['resistor', -210, -70, 1, R(10000)], SW1: ['button', -210, 60, 1], C1: ['capacitor', -160, 60, 1, { farad: 100e-9 }], U1: ['schmitt', -60, 0], U2: ['digitCounter', 100, 0], DS1: ['digit', 270, 0],
    },
    wires: `BT1.+-R1.1 R1.2-SW1.1 R1.2-C1.1 C1.2-SW1.2 SW1.2-BT1.− R1.2-U1.1A U1.1Y-U2.CLK U1.VCC-R1.1 U2.VCC-U1.VCC U1.GND-C1.2 U2.GND-U1.GND U2.STOP-U2.RESET U2.RESET-U2.GND U2.SHOW-U2.VCC
      ${[...'abcdefg'].map((s) => `U2.${s}-DS1.${s}`).join(' ')} DS1.K-U2.GND U1.2A-U1.GND U1.3A-U1.GND U1.4A-U1.GND U1.5A-U1.GND U1.6A-U1.GND`, graph: ['U1.1A', 'U2.CLK'],
  },
  relay: {
    name: 'Relay', about: 'A small current through the coil switches a separate, larger one. The two sides don’t touch.',
    parts: { BT1: ['battery', -170, 0, 0, { kind: 'usb' }], SW1: ['switch', -100, -70], K1: ['relay', 0, 0], D1: ['diode', -70, 0, 3], BT2: ['battery', 170, 0], LA1: ['lamp', 100, -70, 0], R1: ['resistor', 90, 60, 0, R(30)] },
    wires: 'BT1.+-SW1.1 SW1.2-K1.C1 K1.C2-BT1.− D1.−-K1.C1 D1.+-K1.C2 K1.NO-LA1.1 LA1.2-BT2.+ BT2.−-R1.2 R1.1-K1.COM', graph: ['K1.C1'],
  },
  picoBlink: {
    name: 'Pico: blink', about: 'A Raspberry Pi Pico runs a Python program. Tap the Pico to change the program, then press Run.',
    parts: { U1: ['pico', -40, 0, 0, { code: PROGRAMS.blink.code }], R1: ['resistor', 90, -80, 0, R(150)], D1: ['led', 150, 0, 1] },
    wires: 'U1.GP15-R1.1 R1.2-D1.+ D1.−-U1.GND', graph: ['U1.GP15'],
  },
  picoButton: {
    name: 'Pico: button', about: 'Press the button and the program switches the light. The Pico needs no extra resistor for the button: it has one inside.',
    parts: { U1: ['pico', -40, 0, 0, { code: PROGRAMS.button.code }], SW1: ['button', 100, -170], R1: ['resistor', 90, -80, 0, R(150)], D1: ['led', 150, 0, 1, { color: 'yellow' }], GND1: ['ground', 180, -130], GND2: ['ground', 150, 70], GND3: ['ground', -40, 190] },
    wires: 'U1.GP14-SW1.1 SW1.2-GND1.0V U1.GP15-R1.1 R1.2-D1.+ D1.−-GND2.0V U1.GND-GND3.0V', graph: ['U1.GP14', 'U1.GP15'],
  },
  picoServo: {
    name: 'Pico: knob and servo', about: 'Turn the knob. The program measures its voltage and sends pulses to the servo.',
    parts: { U1: ['pico', -40, 0, 0, { code: PROGRAMS.knob.code }], RV1: ['potentiometer', 110, 80, 3, { ohms: 10000, turn: 50 }], SV1: ['servo', 180, -60], GND1: ['ground', 110, 150], GND2: ['ground', 100, 10], GND3: ['ground', -40, 190] },
    wires: 'U1.GP26-RV1.W U1.3V3-RV1.B RV1.A-GND1.0V U1.GP16-SV1.Signal U1.VBUS-SV1.+ SV1.−-GND2.0V U1.GND-GND3.0V', graph: ['U1.GP26', 'U1.GP16'],
  },
  picoMotor: {
    name: 'Pico: motor speed', about: 'A pin is far too weak for a motor. So it switches a transistor, and the motor gets its current from its own battery.',
    parts: { U1: ['pico', -60, 0, 0, { code: PROGRAMS.motor.code }], R1: ['resistor', 70, -40, 0, R(220)], R2: ['resistor', 110, 40, 1, R(10000)], Q1: ['nmos', 170, -40], M1: ['motor', 180, -120, 1], D1: ['diode', 240, -120, 3, { kind: '1N5819' }], BT1: ['battery', 320, -60], GND1: ['ground', -60, 190], GND2: ['ground', 110, 100], GND3: ['ground', 180, 40], GND4: ['ground', 320, 20] },
    wires: 'U1.GP17-R1.1 R1.2-Q1.G R1.2-R2.1 R2.2-GND2.0V Q1.S-GND3.0V M1.2-Q1.D M1.1-BT1.+ D1.+-M1.2 D1.−-M1.1 BT1.−-GND4.0V U1.GND-GND1.0V', graph: ['U1.GP17', 'Q1.D'],
  },
  picoDistance: {
    name: 'Pico: distance on a screen', about: 'A sensor sends a click and waits for its echo. Tap the sensor and move the slider. Closer than 20 cm, it beeps.',
    parts: { U1: ['pico', -60, 0, 0, { code: PROGRAMS.distance.code }], U2: ['distanceSound', -240, -30], DS1: ['screen', 170, -40], BZ1: ['buzzer', 120, 110, 1], GND1: ['ground', -60, 190], GND2: ['ground', -240, 80], GND3: ['ground', 170, 70], GND4: ['ground', 120, 170] },
    wires: 'U1.3V3-U2.VCC U2.GND-GND2.0V U1.GP3-U2.TRIG U1.GP2-U2.ECHO U1.3V3-DS1.VCC DS1.GND-GND3.0V U1.GP4-DS1.SDA U1.GP5-DS1.SCL U1.GP15-BZ1.+ BZ1.−-GND4.0V U1.GND-GND1.0V', graph: ['U1.GP3', 'U2.ECHO'],
  },
  picoLevel: {
    name: 'Pico: keep level', about: 'The balance sensor feels the tilt and the servo turns against it. Tap the sensor and lean it forward.',
    parts: { U1: ['pico', -40, 0, 0, { code: PROGRAMS.level.code }], U2: ['balance', -230, -50, 0, { pitch: 20 }], SV1: ['servo', 180, -60], GND1: ['ground', -40, 190], GND2: ['ground', -230, 60], GND3: ['ground', 100, 40] },
    wires: 'U1.3V3-U2.VCC U2.GND-GND2.0V U1.GP4-U2.SDA U1.GP5-U2.SCL U1.GP16-SV1.Signal U1.VBUS-SV1.+ SV1.−-GND3.0V U1.GND-GND1.0V', graph: ['U1.GP16'],
  },
  picoWave: {
    name: 'Pico: many servos', about: 'Two wires are enough for 16 servos. The servos get their current from the battery, not from the Pico.',
    parts: { U1: ['pico', -260, 0, 0, { code: PROGRAMS.wave.code }], U2: ['servoBoard', -40, 0], SV1: ['servo', 150, -140], SV2: ['servo', 150, -30], SV3: ['servo', 150, 80], BT1: ['battery', 270, 170, 0, { kind: 'aa4' }], GND1: ['ground', -260, 190], GND2: ['ground', -40, 230], GND3: ['ground', 270, 230] },
    wires: 'U1.3V3-U2.VCC U1.GP4-U2.SDA U1.GP5-U2.SCL U2.GND-GND2.0V U1.GND-GND1.0V BT1.+-U2.V+ BT1.−-GND3.0V U2.0-SV1.Signal U2.1-SV2.Signal U2.2-SV3.Signal BT1.+-SV1.+ BT1.+-SV2.+ BT1.+-SV3.+ SV1.−-GND3.0V SV2.−-GND3.0V SV3.−-GND3.0V', graph: ['U2.0', 'U2.1'],
  },
  picoDrive: {
    name: 'Pico: two motors', about: 'The two gear motors of a small car. The driver lets them run both ways, and the converter makes 5 V for the Pico from the same battery.',
    parts: { BT1: ['battery', -400, 0, 0, { kind: 'lipo2' }], U3: ['converter', -300, -110, 0, { volts: '5' }], U1: ['pico', -130, 0, 0, { code: PROGRAMS.drive.code, power: 'pins' }], U2: ['motorDriver', 90, 0], M1: ['motor', 230, -60, 1, { kind: 'motor-tt', load: 15 }], M2: ['motor', 230, 60, 1, { kind: 'motor-tt', load: 15 }], GND1: ['ground', -400, 80], GND2: ['ground', -300, -20], GND3: ['ground', -130, 190], GND4: ['ground', 90, 130] },
    wires: 'BT1.+-U3.IN U3.GND-GND2.0V U3.OUT-U1.VSYS BT1.−-GND1.0V U1.GND-GND3.0V BT1.+-U2.VM U2.GND-GND4.0V U1.GP10-U2.ENA U1.GP11-U2.IN1 U1.GP12-U2.IN2 U1.GP13-U2.ENB U1.GP14-U2.IN3 U1.GP15-U2.IN4 U2.OUT1-M1.1 U2.OUT2-M1.2 U2.OUT3-M2.1 U2.OUT4-M2.2', graph: ['U2.OUT1', 'BT1.+'],
  },
};
EXAMPLES.relay.parts.R1[4] = { ohms: 33, watts: '1' };

/** An example as a circuit that can be changed. */
export function openExample(key) {
  const { name, parts, wires, graph } = EXAMPLES[key];
  return {
    name, graph: [...graph],
    parts: Object.entries(parts).map(([id, [type, x, y, turn = 0, values = {}]]) => ({ id, type, x, y, turn, values: { ...PARTS[type].values, ...values } })),
    wires: wires.trim().split(/\s+/).map((w) => { const [, a, b] = w.match(/^([A-Z]+\d+\.[^-]+)-([A-Z]+\d+\..+)$/); return { a, b }; }),
  };
}
