# mpu6050.py — reads the balance sensor. Written so it should also work on a real Pico.
import struct


class MPU6050:
    def __init__(self, i2c, address=0x68):
        self.i2c = i2c
        self.address = address
        i2c.writeto_mem(address, 0x6B, b"\x00")  # wake up

    def acceleration(self):
        """(x, y, z) in g. Lying flat and still: about (0, 0, 1)."""
        data = self.i2c.readfrom_mem(self.address, 0x3B, 6)
        return tuple(n / 16384 for n in struct.unpack(">hhh", data))

    def rotation(self):
        """(x, y, z) in degrees per second. Never exactly 0: cheap gyros drift."""
        data = self.i2c.readfrom_mem(self.address, 0x43, 6)
        return tuple(n / 131 for n in struct.unpack(">hhh", data))
