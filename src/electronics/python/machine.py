# machine.py — stands in for the real "machine" module, which controls the Pico's pins.
# Only the parts this robot needs: Pin, ADC and I2C.
import _board


class Pin:
    IN = 0
    OUT = 1
    PULL_UP = 1
    PULL_DOWN = 2

    def __init__(self, number, mode=IN, pull=None, value=None):
        self.number = 25 if number == "LED" else number
        if not isinstance(self.number, int) or not 0 <= self.number <= 29:
            raise ValueError("invalid pin")
        self.mode = mode
        if value is not None:
            self.value(value)

    def value(self, new=None):
        if new is None:
            return _board.get_pin(self.number)
        if self.mode == Pin.OUT:
            _board.set_pin(self.number, 1 if new else 0)

    def on(self):
        self.value(1)

    def off(self):
        self.value(0)

    def toggle(self):
        self.value(1 - self.value())


class ADC:
    """Measures a voltage from 0 to 3.3 V as a number from 0 to 65535."""

    def __init__(self, pin):
        self.number = pin.number if isinstance(pin, Pin) else pin
        if self.number not in (26, 27, 28):
            raise ValueError("only pins 26, 27 and 28 can measure voltage")

    def read_u16(self):
        return _board.read_adc(self.number)


class I2C:
    def __init__(self, id=0, *, scl=None, sda=None, freq=400_000):
        pass

    def _check(self, address):
        if not _board.i2c_has(address):
            raise OSError(5, "nothing answers at this I2C address")

    def scan(self):
        return [a for a in range(8, 120) if _board.i2c_has(a)]

    def writeto_mem(self, address, register, data):
        self._check(address)
        _board.i2c_write(address, register, bytes(data).hex())

    def readfrom_mem(self, address, register, count):
        self._check(address)
        return bytes.fromhex(_board.i2c_read(address, register, count))
