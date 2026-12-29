// mpu6050.js — a virtual MPU-6050, a cheap sensor for acceleration and rotation.
//
// WHY it can feel tilt: lying still, it measures gravity's push from below. If the
// robot leans, part of that push shows up on the x or y axis.

const POWER = 0x6b;
const SLEEP = 0x40;
const WHO_AM_I = 0x75;
const DATA = 0x3b;             // 14 bytes: acceleration, temperature, rotation
const PER_G = 16384;           // sensor steps per g (at its ±2 g setting)
const PER_DEGREE = 131;        // sensor steps per degree/second (at ±250°/s)
const ACCEL_NOISE = 0.004;     // g
const GYRO_NOISE = 0.05;       // degrees/second
const GYRO_OFFSET = 1;         // degrees/second. Cheap gyros never read exactly 0 at rest

function noise(size) { // roughly bell-shaped
  return size * (Math.random() + Math.random() + Math.random() + Math.random() - 2) * Math.sqrt(3);
}

export class Mpu6050 {
  constructor() {
    this.registers = new Uint8Array(256);
    this.registers[POWER] = SLEEP; // it wakes up only when told to
    this.registers[WHO_AM_I] = 0x68;
    this.offset = [0, 1, 2].map(() => noise(GYRO_OFFSET));
  }

  /** accel in g, gyro in degrees/second, along the robot's x, y, z. */
  measure(accel, gyro) {
    if (this.registers[POWER] & SLEEP) return; // asleep: the old numbers stay
    const put = (register, value) => {
      const n = Math.max(-32768, Math.min(32767, Math.round(value)));
      this.registers[register] = (n >> 8) & 0xff;
      this.registers[register + 1] = n & 0xff;
    };
    accel.forEach((a, i) => put(DATA + 2 * i, (a + noise(ACCEL_NOISE)) * PER_G));
    gyro.forEach((w, i) => put(DATA + 8 + 2 * i, (w + this.offset[i] + noise(GYRO_NOISE)) * PER_DEGREE));
  }

  write(start, bytes) { bytes.forEach((byte, i) => { this.registers[(start + i) & 0xff] = byte; }); }
  read(start, count) { return Array.from({ length: count }, (_, i) => this.registers[(start + i) & 0xff]); }
}
