// chips.js — chips that a Pico talks to over the two wires of I2C, as their datasheets describe them.
//
// They live next to the Pico, not in the circuit: a program asks and wants its answer at once.
// The circuit only tells them if they have power, and what they feel (see bus.js).
//   write(bytes, now)   what comes after the address     read(count, now)   what they answer. now: ms
//   feel(data)     what they measure now            shows()       what the circuit may see, or null

import { Mpu6050 } from '../../electronics/mpu6050.js';
import { Pca9685 } from '../../electronics/pca9685.js';

/** Most chips: the first byte chooses a register, the rest goes in there, and further. */
class Registers {
  constructor(chip) { this.chip = chip; this.at = 0; }
  write([first, ...bytes]) { if (first === undefined) return; this.at = first; if (bytes.length) this.chip.write(first, bytes); }
  read(count) { return this.chip.read(this.at, count); }
  feel() {}
  shows() { return null; }
}

/** PCA9685: 16 pulses, for servos or lights. */
class ServoBoard extends Registers {
  constructor() { super(new Pca9685()); }
  shows() {
    const { registers } = this.chip;
    const freq = 25e6 / 4096 / (registers[0xfe] + 1);
    return { freq, duty: Array.from({ length: 16 }, (_, n) => (this.chip.pulse(n) * freq) / 1e6) };
  }
}

/** MPU-6050: acceleration (in g) and turning (°/s). */
class Balance extends Registers {
  constructor() { super(new Mpu6050()); }
  feel({ accel, gyro }) { this.chip.measure(accel, gyro); }
}

/** AS5600: the angle of a magnet, 4096 steps per turn. */
class Angle {
  constructor() { this.at = 0; this.steps = 0; }
  write([first]) { if (first !== undefined) this.at = first; }
  feel({ angle }) { this.steps = Math.floor((((angle % 360) + 360) % 360 / 360) * 4096) & 4095; }
  read(count) {
    const [high, low] = [this.steps >> 8, this.steps & 255];
    const registers = { 0x0b: 0x20, 0x0c: high, 0x0d: low, 0x0e: high, 0x0f: low }; // 0x20: a magnet is there
    return Array.from({ length: count }, (_, i) => registers[this.at + i] ?? 0);
  }
  shows() { return null; }
}

const EVERY = 50; // ms for one measurement with light

/** VL53L4CD: distance with light. Its registers have two-byte names. */
class LightDistance {
  constructor() {
    this.registers = new Uint8Array(0x200);
    this.registers.set([0xeb, 0xaa], 0x010f); // who it is
    this.registers[0x00e5] = 3;               // it has started up
    this.registers.set([0xbc, 0x00], 0x0006); // the speed of its clock
    this.registers.set([0x01, 0x40], 0x00de);
    this.registers[0x0030] = 0x11;
    this.at = 0;
    this.next = 0; // ms: when the next measurement is ready
    this.metres = null;
  }
  write([high, low, ...bytes], now) {
    if (low === undefined) return;
    this.at = (high << 8) | low;
    bytes.forEach((b, i) => { this.registers[(this.at + i) & 0x1ff] = b; });
    const wrote = (r) => this.at <= r && r < this.at + bytes.length;
    if ((wrote(0x87) && this.registers[0x87]) || (wrote(0x86) && this.registers[0x86])) this.next = now + EVERY;
  }
  feel({ metres }) { this.metres = metres; }
  read(count, now) {
    const ready = this.registers[0x87] !== 0 && now >= this.next;
    this.registers[0x31] = ready ? 0 : 1; // the signal goes low when there is something new
    if (ready) {
      const seen = this.metres !== null && this.metres <= 1.3;
      const mm = seen ? Math.max(0, Math.round(this.metres * 1000 + 4 * (Math.random() - 0.5))) : 0;
      this.registers[0x89] = seen ? 9 : 4; // 9: fine. 4: too little light came back
      this.registers.set([mm >> 8, mm & 255], 0x96);
    }
    return Array.from({ length: count }, (_, i) => this.registers[(this.at + i) & 0x1ff]);
  }
  shows() { return null; }
}

/** SSD1306: a screen of 128 × 64 dots. Eight dots above each other are one byte. */
class Screen {
  constructor() {
    Object.assign(this, { dots: new Uint8Array(1024), on: false, dark: false, column: 0, page: 0, columns: [0, 127], pages: [0, 7], mode: 2, waiting: [] });
  }
  write([kind, ...bytes]) {
    if (kind === undefined) return;
    if (kind & 0x40) for (const b of bytes) this.put(b);
    else for (const b of bytes) this.command(b);
  }
  put(byte) {
    this.dots[this.page * 128 + this.column] = byte;
    if (this.mode === 2) { this.column = (this.column + 1) % 128; return; }
    if (++this.column > this.columns[1]) { [this.column] = this.columns; if (++this.page > this.pages[1]) [this.page] = this.pages; }
  }
  /** Some commands are followed by numbers. */
  command(byte) {
    this.waiting.push(byte);
    const [c, a, b] = this.waiting;
    const more = c === 0x21 || c === 0x22 ? 2 : [0x20, 0x81, 0xa8, 0xd3, 0xd5, 0xd9, 0xda, 0xdb, 0x8d].includes(c) ? 1 : 0;
    if (this.waiting.length <= more) return;
    this.waiting = [];
    if (c === 0x20) this.mode = a & 3;
    else if (c === 0x21) { this.columns = [a & 127, b & 127]; this.column = a & 127; }
    else if (c === 0x22) { this.pages = [a & 7, b & 7]; this.page = a & 7; }
    else if (c === 0xae || c === 0xaf) this.on = c === 0xaf;
    else if (c === 0xa6 || c === 0xa7) this.dark = c === 0xa7;
    else if (c >= 0xb0 && c <= 0xb7) this.page = c & 7;
    else if (c < 0x10) this.column = (this.column & 0x70) | c;
    else if (c < 0x20) this.column = ((c & 7) << 4) | (this.column & 15);
  }
  feel() {}
  read(count) { return new Array(count).fill(this.on ? 0 : 0x40); }
  shows() { return { on: this.on, dark: this.dark, dots: Array.from(this.dots) }; }
}

export const CHIPS = { servoBoard: ServoBoard, balance: Balance, angle: Angle, lightDistance: LightDistance, screen: Screen };
