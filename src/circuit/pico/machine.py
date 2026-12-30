# machine.py — the pins of the virtual Pico in your circuit. The real Pico has the same module.
import _board
import _circuit

_handlers = {}


class Pin:
    IN = 0
    OUT = 1
    OPEN_DRAIN = 2
    PULL_UP = 1
    PULL_DOWN = 2
    IRQ_FALLING = 4
    IRQ_RISING = 8

    def __init__(self, id, mode=-1, pull=-1, *, value=None):
        if id == "LED":
            id = 25
        if isinstance(id, str) and id.startswith("GP"):
            id = int(id[2:])
        if isinstance(id, Pin):
            id = id.id
        if not isinstance(id, int) or not (0 <= id <= 22 or 25 <= id <= 28):
            raise ValueError("invalid pin")
        self.id = id
        self.init(mode, pull, value=value)

    def init(self, mode=-1, pull=-1, *, value=None):
        if value is not None:
            _board.set_level(self.id, 1 if value else 0)
        if mode != -1 or pull != -1:
            _board.set_mode(self.id, max(mode, 0), 0 if pull in (-1, None) else pull)

    def value(self, new=None):
        if new is None:
            return _board.get_level(self.id)
        _board.set_level(self.id, 1 if new else 0)

    __call__ = value

    def on(self):
        self.value(1)

    def off(self):
        self.value(0)

    high = on
    low = off

    def toggle(self):
        _board.set_level(self.id, 1 - _board.out_level(self.id))

    def irq(self, handler=None, trigger=12, **other):
        _handlers[self.id] = (self, handler, trigger)
        _board.listen(self.id, trigger if handler else 0)
        return self

    def __repr__(self):
        return "Pin(GPIO%d)" % self.id


class Signal:
    def __init__(self, pin, *args, invert=False, **more):
        self.pin = pin if isinstance(pin, Pin) else Pin(pin, *args, **more)
        self.invert = 1 if invert else 0

    def value(self, new=None):
        if new is None:
            return self.pin.value() ^ self.invert
        self.pin.value((1 if new else 0) ^ self.invert)

    def on(self):
        self.value(1)

    def off(self):
        self.value(0)


class PWM:
    """Switches a pin on and off very fast. The duty says which part of the time it is on."""

    def __init__(self, pin, *, freq=0, duty_u16=0, duty_ns=None):
        self.id = Pin(pin).id
        self._freq = freq
        self._duty = duty_u16 / 65535
        if duty_ns is not None:
            self._duty = duty_ns * freq / 1e9
        self._send()

    def _send(self):
        _board.set_pwm(self.id, self._freq, min(1, max(0, self._duty)))

    def init(self, *, freq=None, duty_u16=None, duty_ns=None):
        if freq is not None:
            self.freq(freq)
        if duty_u16 is not None:
            self.duty_u16(duty_u16)
        if duty_ns is not None:
            self.duty_ns(duty_ns)

    def freq(self, new=None):
        if new is None:
            return self._freq
        if not 8 <= new <= 62_500_000:
            raise ValueError("freq must be from 8 to 62500000")
        self._freq = new
        self._send()

    def duty_u16(self, new=None):
        if new is None:
            return round(self._duty * 65535)
        self._duty = min(65535, max(0, new)) / 65535
        self._send()

    def duty_ns(self, new=None):
        if new is None:
            return round(self._duty * 1e9 / self._freq)
        self._duty = new * self._freq / 1e9
        self._send()

    def deinit(self):
        _board.set_pwm(self.id, 0, 0)


class ADC:
    """Measures a voltage from 0 to 3.3 V as a number from 0 to 65535."""

    CORE_TEMP = 4

    def __init__(self, pin):
        n = pin if isinstance(pin, int) else Pin(pin).id
        self.id = n + 26 if n in (0, 1, 2) else n
        if self.id not in (4, 26, 27, 28):
            raise ValueError("Pin doesn't have ADC capabilities: use 26, 27 or 28")

    def read_u16(self):
        return _board.read_adc(self.id)


class Timer:
    ONE_SHOT = 0
    PERIODIC = 1

    def __init__(self, id=-1, **settings):
        self._run = 0
        if settings:
            self.init(**settings)

    def init(self, *, mode=PERIODIC, period=-1, freq=None, callback=None):
        self.deinit()
        ms = 1000 / freq if freq else period
        _circuit.start(self._go(self._run, mode, ms, callback))

    def deinit(self):
        self._run += 1

    async def _go(self, run, mode, ms, callback):
        while True:
            await _circuit.sleep_ms(ms)
            if run != self._run:
                return
            if callback:
                await _circuit.maybe(callback(self))
            if mode == Timer.ONE_SHOT:
                return


def _missing(name):
    def make(*args, **more):
        raise NotImplementedError(name + " isn't in this simulation yet")
    return make


I2C = SoftI2C = _missing("I2C")
SPI = SoftSPI = _missing("SPI")
UART = _missing("UART")


def freq(new=None):
    return 125_000_000


def unique_id():
    return b"fabricat"


def reset():
    raise SystemExit
