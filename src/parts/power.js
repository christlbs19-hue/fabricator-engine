// power.js — batteries, wiring and fuses for the robot. Units: volts, amps, ohms, seconds.
//
// These are realistic guesses, not datasheet values. Don't pick real parts with them.

// Two lithium cells in series. "resistance" is inside the battery: the harder you
// pull, the more voltage gets lost there. Small batteries have more of it.
export const BATTERIES = {
  small:  { name: 'Small',  ampHours: 0.45, resistance: 0.15 },
  medium: { name: 'Medium', ampHours: 1.5,  resistance: 0.06 },
  large:  { name: 'Large',  ampHours: 3.0,  resistance: 0.03 },
};

// [how full, volts without load]. Lithium cells stay near one voltage for a long
// time and then drop quickly at the end.
export const VOLTAGE_CURVE = [
  [0, 5.6], [0.03, 6.3], [0.08, 6.9], [0.2, 7.3], [0.5, 7.6], [0.8, 8.0], [1, 8.4],
];

export const WIRING = {
  // One thin wire feeds everything, and the Pico hangs on a simple regulator
  // that needs 6.2 V to make its 5 V.
  shared:   { name: 'Shared',   wireResistance: 0.24, picoNeeds: 6.2 },
  // Thick wires for the motors. The Pico has its own wire and a better regulator.
  separate: { name: 'Separate', wireResistance: 0.03, picoNeeds: 3.0 },
};

export const FUSES = [2, 5, 10]; // A

export const SERVO_POWER = {
  ratedVolts: 7.4,       // the torque limit counts at this voltage
  ampsPerNewtonMetre: 2.5 / 3,
  idleAmps: 0.01,
};

export const PICO_AMPS = 0.1;

export const POWER_START = { battery: 'medium', charge: 1, wiring: 'separate', fuse: 10 };
export const CHARGE_RANGE = { min: 0.01, max: 1, step: 0.01 };
export const SLOPE_RANGE = { min: -15, max: 15, step: 1 }; // degrees, positive = uphill
