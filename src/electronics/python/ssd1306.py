# ssd1306.py — a small screen of 128 × 64 dots. Has the same names as MicroPython's own driver, so
# programs from the internet fit. Draw with fill, text, pixel, line, rect …, then call show().
import framebuf


class SSD1306_I2C(framebuf.FrameBuffer):
    def __init__(self, width, height, i2c, addr=0x3C, external_vcc=False):
        self.width = width
        self.height = height
        self.pages = height // 8
        self.i2c = i2c
        self.addr = addr
        self.buffer = bytearray(width * self.pages)  # eight dots, one above the other, are one byte
        super().__init__(self.buffer, width, height, framebuf.MONO_VLSB)
        self._commands(
            0xAE, 0x20, 0x00,                          # off; go through the memory line by line
            0x40, 0xA1, 0xA8, height - 1, 0xC8,        # which way is up
            0xD3, 0x00, 0xDA, 0x12 if height > 32 else 0x02,
            0xD5, 0x80, 0xD9, 0xF1, 0xDB, 0x30,        # its clock and voltages
            0x81, 0xFF, 0xA4, 0xA6, 0x8D, 0x14)        # brightness; the higher voltage for the dots
        self.fill(0)
        self.show()
        self.poweron()

    def _commands(self, *all):
        for c in all:
            self.i2c.writeto(self.addr, bytes((0x80, c)))

    def poweron(self):
        self._commands(0xAF)

    def poweroff(self):
        self._commands(0xAE)

    def contrast(self, value):
        self._commands(0x81, value)

    def invert(self, yes):
        self._commands(0xA7 if yes else 0xA6)

    def show(self):
        self._commands(0x21, 0, self.width - 1, 0x22, 0, self.pages - 1)
        self.i2c.writevto(self.addr, (b"\x40", self.buffer))
