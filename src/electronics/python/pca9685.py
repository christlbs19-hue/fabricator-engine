# pca9685.py — talks to one servo board. Written so it should also work on a real Pico.
import time


class PCA9685:
    def __init__(self, i2c, address):
        self.i2c = i2c
        self.address = address
        self.set_freq(50)

    def _write(self, register, *values):
        self.i2c.writeto_mem(self.address, register, bytes(values))

    def set_freq(self, hz):
        """How many pulses per second. Hobby servos expect 50."""
        self.freq = hz
        self._write(0x00, 0x30)  # sleep: the frequency can't change while it runs
        self._write(0xFE, round(25_000_000 / 4096 / hz) - 1)
        self._write(0x00, 0x20)  # wake up
        time.sleep_us(500)       # its clock needs a moment to start

    def pulse(self, output, microseconds):
        """Pulse length on one output, 0 to 15."""
        ticks = round(microseconds * self.freq * 4096 / 1_000_000)
        ticks = max(0, min(4095, ticks))
        self._write(0x06 + 4 * output, 0, 0, ticks & 0xFF, ticks >> 8)

    def off(self, output):
        """No pulse at all: the servo goes limp."""
        self._write(0x06 + 4 * output, 0, 0, 0, 0x10)

    def is_off(self, output):
        return bool(self.i2c.readfrom_mem(self.address, 0x06 + 4 * output, 4)[3] & 0x10)
