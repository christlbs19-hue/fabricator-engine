# vl53l4cd.py — reads the distance sensor with light, VL53L4CD. Written so it should also work on a
# real Pico (not tried on a real sensor yet).
#
# The start values in CONFIG and their order come from Adafruit's driver for this sensor:
# Copyright (c) 2022 Carter Nelson for Adafruit Industries, MIT licence.
import struct, time

CONFIG = (
    b"\x12\x00\x00\x11\x02\x00\x02\x08\x00\x08\x10\x01\x01\x00\x00\x00"
    b"\x00\xff\x00\x0f\x00\x00\x00\x00\x00\x20\x0b\x00\x00\x02\x14\x21"
    b"\x00\x00\x05\x00\x00\x00\x00\xc8\x00\x00\x38\xff\x01\x00\x08\x00"
    b"\x00\x01\xcc\x07\x01\xf1\x05\x00\xa0\x00\x80\x08\x38\x00\x00\x00"
    b"\x00\x0f\x89\x00\x00\x00\x00\x00\x00\x00\x01\x07\x05\x06\x06\x00"
    b"\x00\x02\xc7\xff\x9b\x00\x00\x00\x01\x00\x00"
)


class VL53L4CD:
    def __init__(self, i2c, address=0x29):
        self.i2c = i2c
        self.address = address
        if self._read(0x010F, 1) != b"\xeb":
            raise OSError("This is not a VL53L4CD")
        while self._read(0x00E5, 1) != b"\x03":  # is it awake?
            time.sleep_ms(1)
        self._write(0x002D, CONFIG)
        self._write(0x0087, b"\x40")              # one round, so it sets itself right
        self._wait()
        self._write(0x0086, b"\x01")
        self._write(0x0087, b"\x00")
        self._write(0x0008, b"\x09")
        self._write(0x000B, b"\x00")
        self._write(0x0024, b"\x05\x00")
        self._write(0x0087, b"\x21")              # from now on, again and again
        self.last = None

    def _write(self, register, data):
        self.i2c.writeto_mem(self.address, register, data, addrsize=16)

    def _read(self, register, count):
        return self.i2c.readfrom_mem(self.address, register, count, addrsize=16)

    def ready(self):
        """Is there a new measurement? About 20 times per second."""
        return not self._read(0x0031, 1)[0] & 1

    def _wait(self):
        for _ in range(500):
            if self.ready():
                return
            time.sleep_ms(1)
        raise OSError("The distance sensor doesn't answer")

    def distance(self):
        """In cm. None: nothing near enough. Between two measurements: the last one again."""
        if self.ready():
            fine = self._read(0x0089, 1)[0] & 0x1F == 9
            self.last = struct.unpack(">H", self._read(0x0096, 2))[0] / 10 if fine else None
            self._write(0x0086, b"\x01")
        return self.last
