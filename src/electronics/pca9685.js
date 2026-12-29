// pca9685.js — a virtual PCA9685, the chip on a common 16-channel servo board.
//
// The real chip is a set of numbered memory slots ("registers"). Code writes numbers
// into them over I2C, and the chip makes a steady pulse on each output from then on,
// even if the program that wrote them has stopped. This copies the parts servos need.

const MODE1 = 0x00;
const FIRST_OUTPUT = 0x06; // 4 registers per output: ON low, ON high, OFF low, OFF high
const PRESCALE = 0xfe;
const SLEEP = 0x10;          // MODE1 bit: outputs stopped
const AUTO_INCREMENT = 0x20; // MODE1 bit: each byte written goes to the next register
const FULL_OFF = 0x10;       // OFF-high bit: this output is switched off
const CLOCK = 25e6;          // Hz, the chip's own clock

export class Pca9685 {
  /** `registers` lets a chip keep its memory while the Pico restarts, like real hardware. */
  constructor(registers) {
    if (registers) {
      this.registers = Uint8Array.from(registers);
      return;
    }
    this.registers = new Uint8Array(256); // the values after power-on:
    this.registers[MODE1] = SLEEP | 0x01;
    this.registers[PRESCALE] = 0x1e;
    for (let n = 0; n < 16; n++) this.registers[FIRST_OUTPUT + 4 * n + 3] = FULL_OFF;
  }

  write(start, bytes) {
    let r = start;
    for (const byte of bytes) {
      // The real chip only accepts a new frequency while it sleeps.
      const locked = r === PRESCALE && !(this.registers[MODE1] & SLEEP);
      if (!locked) this.registers[r] = byte;
      if (this.registers[MODE1] & AUTO_INCREMENT) r = (r + 1) & 0xff;
    }
  }

  read(start, count) {
    const step = this.registers[MODE1] & AUTO_INCREMENT ? 1 : 0;
    return Array.from({ length: count }, (_, i) => this.registers[(start + i * step) & 0xff]);
  }

  /** Length of the pulse on one output in microseconds. 0 = no pulse. */
  pulse(output) {
    const [onLow, onHigh, offLow, offHigh] = this.registers.slice(FIRST_OUTPUT + 4 * output);
    if (this.registers[MODE1] & SLEEP || offHigh & FULL_OFF) return 0;
    // WHY 4096: the chip divides each cycle into 4096 ticks (12 bits). At 50 Hz one
    // tick is 4.9 µs, so a servo moves in steps of about 0.44°.
    const on = onLow | ((onHigh & 0x0f) << 8);
    const off = offLow | ((offHigh & 0x0f) << 8);
    const ticks = (off - on + 4096) % 4096;
    return (ticks * (this.registers[PRESCALE] + 1) * 1e6) / CLOCK;
  }
}
