# _circuit.py — helpers for programs that were written for a real Pico. See simplePython.js.
import sys, asyncio, _board
import time as _time

due = _board.due


async def rest():
    await asyncio.sleep_ms(0)
    return True


async def sleep(s):
    await sleep_ms(s * 1000)


async def sleep_ms(ms):
    if ms < 0:
        raise ValueError("sleep length must be non-negative")
    whole = int(ms)
    _board.skip_us(int((ms - whole) * 1000))
    # Short waits are skipped over, until it is the circuit's turn
    if whole < 5 and not _board.due():
        _board.skip_us(whole * 1000)
    else:
        await asyncio.sleep_ms(whole)


async def sleep_us(us):
    if us < 5000:
        _board.skip_us(int(us))
        if _board.due():
            await asyncio.sleep_ms(0)
    else:
        await sleep_ms(us / 1000)


# In places where a program can't hand over its turn, time just moves on.
def skip_sleep(s):
    _board.skip_us(int(s * 1_000_000))


def skip_sleep_ms(ms):
    _board.skip_us(int(ms * 1000))


def skip_sleep_us(us):
    _board.skip_us(int(us))


def turn():
    _board.due()
    return True


async def _nothing():
    pass


_waiting = type(_nothing())


async def maybe(result):
    return await result if isinstance(result, _waiting) else result


def start(task):
    async def safely():
        try:
            await task
        except Exception as error:
            sys.print_exception(error)
    asyncio.create_task(safely())


def pin_changed(id, edge):
    import machine
    pin, handler, trigger = machine._handlers.get(id, (None, None, 0))
    if handler and trigger & edge:
        start(maybe(handler(pin)))


_time.sleep = skip_sleep
_time.sleep_ms = skip_sleep_ms
_time.sleep_us = skip_sleep_us
sys.modules["utime"] = _time


class _Rp2:
    pass


def _bootsel():
    return 0


_rp2 = _Rp2()
_rp2.bootsel_button = _bootsel
sys.modules["rp2"] = _rp2
