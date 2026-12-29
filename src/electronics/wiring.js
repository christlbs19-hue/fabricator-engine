// wiring.js — which wire goes where. robot.py describes the same wiring in Python.

export const BUTTON_PINS = { forward: 10, back: 11, left: 12, right: 13 }; // 1 = pressed
export const LED_PIN = 25;
export const BATTERY_PIN = 26;
export const BATTERY_DIVIDER = 3; // two resistors divide by 3: a Pico pin survives only 3.3 V
export const SENSOR = 0x68; // I2C address of the balance sensor
export const SERVO_BOARDS = [0x40, 0x41]; // I2C addresses: left legs, right legs

/** Motor number (leg × 3 + joint) → which board and which output on it. */
export function outputOf(motor) {
  return { board: Math.floor(motor / 9), output: motor % 9 };
}

// A hobby servo turns the LENGTH of a pulse into an angle: 1500 µs is its middle,
// and 1000 µs more or less turns it 90°.
const MIDDLE_DEG = [0, 60, 90]; // how swing, lift and knee are mounted
const SHORTEST = 500;  // µs
const LONGEST = 2500;  // µs

export function pulseToDegrees(microseconds, joint) {
  const pulse = Math.min(Math.max(microseconds, SHORTEST), LONGEST);
  return MIDDLE_DEG[joint] + ((pulse - 1500) * 90) / 1000;
}
