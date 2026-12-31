// footprints.js — how parts look on a circuit board: holes, copper rings and outline.
//
// All sizes in mm, seen from the top, x to the right and y down. Hole numbers and distances are
// the standard ones, so parts from any shop fit. "kicad" is the name of the same footprint in
// KiCad's own library. holes: [number, x, y]. The middle of the first hole is 0, 0.

const row = (count, step, dx = 1) => Array.from({ length: count }, (_, i) => [i + 1, i * step * dx, 0]);
const frame = (x1, y1, x2, y2) => ['line', x1, y1, x2, y1, x2, y2, x1, y2, x1, y1];

/** A chip with two rows of legs. */
function dip(legs, apart = 7.62) {
  const side = legs / 2;
  const holes = Array.from({ length: legs }, (_, i) => (i < side ? [i + 1, 0, i * 2.54] : [i + 1, apart, (legs - 1 - i) * 2.54]));
  const end = (side - 1) * 2.54;
  return {
    name: `Chip, ${legs} legs`, holes, drill: 0.8, ring: 1.6, long: true, square: true,
    outline: [['line', apart / 2 - 1, -1.33, 1.16, -1.33, 1.16, end + 1.33, apart - 1.16, end + 1.33, apart - 1.16, -1.33, apart / 2 + 1, -1.33], ['arc', apart / 2 - 1, -1.33, apart / 2, -0.33, apart / 2 + 1, -1.33]],
    body: [-1.1, -1.6, apart + 1.1, end + 1.6], tall: 3.3, kicad: `Package_DIP:DIP-${legs}_W7.62mm`,
  };
}

/** A row of pins, for wires or to put a small board on. */
function pinRow(n) {
  const end = (n - 1) * 2.54;
  return {
    name: `Pins, ${n}`, holes: Array.from({ length: n }, (_, i) => [i + 1, 0, i * 2.54]), drill: 1, ring: 1.7, square: true,
    outline: [frame(-1.33, -1.33, 1.33, end + 1.33)], body: [-1.5, -1.5, 1.5, end + 1.5], tall: 9, edge: true, kicad: `Connector_PinHeader_2.54mm:PinHeader_1x${String(n).padStart(2, '0')}_P2.54mm_Vertical`,
  };
}

export const FOOTPRINTS = {
  axial: {
    name: 'Resistor, lying', holes: [[1, 0, 0], [2, 10.16, 0]], drill: 0.8, ring: 1.6,
    outline: [frame(1.93, -1.25, 8.23, 1.25), ['line', 1.1, 0, 1.93, 0], ['line', 8.23, 0, 9.06, 0]], body: [-1, -1.5, 11.16, 1.5], tall: 2.5,
    kicad: 'Resistor_THT:R_Axial_DIN0207_L6.3mm_D2.5mm_P10.16mm_Horizontal',
  },
  diode: {
    name: 'Diode, lying', holes: [[1, 0, 0], [2, 7.62, 0]], drill: 0.8, ring: 1.6, square: true,
    outline: [frame(1.81, -1.1, 5.81, 1.1), ['line', 2.4, -1.1, 2.4, 1.1], ['line', 1.1, 0, 1.81, 0], ['line', 5.81, 0, 6.5, 0]], body: [-1, -1.35, 8.62, 1.35], tall: 2,
    kicad: 'Diode_THT:D_DO-35_SOD27_P7.62mm_Horizontal',
  },
  disc: {
    name: 'Small disc', holes: [[1, 0, 0], [2, 5, 0]], drill: 0.8, ring: 1.6,
    outline: [frame(0, -1.25, 5, 1.25)], body: [-1, -1.5, 6, 1.5], tall: 5, kicad: 'Capacitor_THT:C_Disc_D5.0mm_W2.5mm_P5.00mm',
  },
  can: {
    name: 'Round can', holes: [[1, 0, 0], [2, 2.5, 0]], drill: 0.8, ring: 1.6, square: true,
    outline: [['circle', 1.25, 0, 3.27], ['line', -2.8, -1.9, -2.2, -1.9], ['line', -2.5, -2.2, -2.5, -1.6]], body: [-2.25, -3.5, 4.75, 3.5], tall: 11,
    kicad: 'Capacitor_THT:CP_Radial_D6.3mm_P2.50mm',
  },
  led: {
    name: 'LED, 5 mm', holes: [[1, 0, 0], [2, 2.54, 0]], drill: 0.9, ring: 1.8, square: true,
    outline: [['circle', 1.27, 0, 2.5], ['line', -1.6, -1.55, -1.6, 1.55]], body: [-1.8, -3, 4.4, 3], tall: 9, kicad: 'LED_THT:LED_D5.0mm',
  },
  to92: {
    name: 'Small transistor', holes: row(3, 1.27), drill: 0.75, ring: 1.05, tallRing: 1.5, square: true,
    outline: [['line', -0.5, 1.85, 3.1, 1.85], ['arc', -0.53, 1.85, 1.27, -2.6, 3.07, 1.85]], body: [-1.5, -2.7, 4, 2], tall: 5, kicad: 'Package_TO_SOT_THT:TO-92_Inline',
  },
  to220: {
    name: 'Power transistor', holes: row(3, 2.54), drill: 1.1, ring: 1.9, square: true,
    outline: [frame(-2.58, -3.27, 7.66, 1.37), ['line', -2.58, -1.88, 7.66, -1.88]], body: [-2.8, -3.5, 7.9, 1.6], tall: 20, kicad: 'Package_TO_SOT_THT:TO-220-3_Vertical',
  },
  pot: {
    name: 'Turning knob', holes: [[1, 0, 0], [2, 2.5, 5], [3, 5, 0]], drill: 1, ring: 1.8, square: true,
    outline: [frame(-1.0, -1.4, 6.0, 6.4), ['circle', 2.5, 2.5, 1.6]], body: [-1.2, -1.6, 6.2, 6.6], tall: 5, kicad: 'Potentiometer_THT:Potentiometer_Runtron_RM-065_Vertical',
  },
  buzzer: {
    name: 'Buzzer', holes: [[1, 0, 0], [2, 7.6, 0]], drill: 1, ring: 2, square: true,
    outline: [['circle', 3.8, 0, 6.1], ['line', -1.6, -2.6, -0.4, -2.6], ['line', -1, -3.2, -1, -2]], body: [-2.5, -6.3, 10.1, 6.3], tall: 9, kicad: 'Buzzer_Beeper:Buzzer_12x9.5RM7.6',
  },
  button: {
    name: 'Push button', holes: [[1, 0, 0], [1, 6.5, 0], [2, 0, 4.5], [2, 6.5, 4.5]], drill: 1.1, ring: 2, square: true,
    outline: [frame(0.25, -0.75, 6.25, 5.25), ['circle', 3.25, 2.25, 1.75]], body: [-1.3, -1.3, 7.8, 5.8], tall: 5, kicad: 'Button_Switch_THT:SW_PUSH_6mm',
  },
  relay: {
    name: 'Relay', holes: [[1, 0, 0], [2, 1.95, 6.05], [3, 14.15, 6.05], [4, 14.2, -6], [5, 1.95, -5.95]], drill: 1.3, ring: 2.5, square: true,
    outline: [frame(-1.4, -7.8, 17.9, 7.8)], body: [-1.6, -8, 18.1, 8], tall: 16, kicad: 'Relay_THT:Relay_SPDT_SANYOU_SRD_Series_Form_C',
  },
  terminal2: {
    name: 'Screw terminal, 2', holes: row(2, 5.08), drill: 1.3, ring: 2.6, square: true,
    outline: [frame(-2.6, -5.3, 7.68, 4.7), ['line', -2.6, 2.6, 7.68, 2.6], ['circle', 0, 0, 1.7], ['circle', 5.08, 0, 1.7]], body: [-2.8, -5.5, 7.9, 4.9], tall: 10, edge: true,
    kicad: 'TerminalBlock_Phoenix:TerminalBlock_Phoenix_MKDS-1,5-2-5.08_1x02_P5.08mm_Horizontal',
  },
  ...Object.fromEntries([2, 3, 4, 6, 8, 10, 11, 13].map((n) => [`header${n}`, pinRow(n)])),
  cable22: {
    name: 'Pins, 2 × 11', holes: Array.from({ length: 22 }, (_, i) => [i + 1, (i % 2) * 2.54, Math.floor(i / 2) * 2.54]), drill: 1, ring: 1.7, square: true,
    outline: [frame(-1.33, -1.33, 3.87, 26.73)], body: [-1.5, -1.5, 4.04, 26.9], tall: 9, edge: true, kicad: 'Connector_PinHeader_2.54mm:PinHeader_2x11_P2.54mm_Vertical',
  },
  digit: {
    name: 'Digit, 14 mm', holes: Array.from({ length: 10 }, (_, i) => (i < 5 ? [i + 1, 0, i * 2.54] : [i + 1, 15.24, (9 - i) * 2.54])), drill: 0.8, ring: 1.6, square: true,
    outline: [frame(-1.96, -1.22, 17.2, 11.38), ['line', 13, 2, 13, 8, 2, 7.4, 2, 1.4, 13, 2], ['line', 7.6, 1.7, 7.6, 7.7]], body: [-2.1, -1.4, 17.4, 11.56], tall: 8, kicad: 'Display_7Segment:7SegmentLED_LTS6760_LTS6780',
  },
  dip8: dip(8), dip14: dip(14), dip16: dip(16),
  pico: {
    name: 'Pico, on pins', holes: Array.from({ length: 40 }, (_, i) => (i < 20 ? [i + 1, 0, i * 2.54] : [i + 1, 17.78, (39 - i) * 2.54])), drill: 1.02, ring: 1.7, square: true,
    outline: [frame(-1.61, -1.37, 19.39, 49.63), ['line', 5, -1.37, 5, -2.67, 12.78, -2.67, 12.78, -1.37]], body: [-1.8, -2.9, 19.6, 49.8], tall: 12, kicad: 'Module:RaspberryPi_Pico_Common_THT',
  },
};
