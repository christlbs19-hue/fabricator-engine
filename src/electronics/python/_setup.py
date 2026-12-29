# _setup.py — connects MicroPython to the simulator's clock. A real Pico doesn't need this.
import sys, asyncio, asyncio.core, _board
from time import ticks_add, ticks_diff

ticks_us = _board.ticks_us


def ticks_ms():
    return ticks_us() // 1000


# asyncio normally asks the browser to wake it up later. Ask the virtual Pico instead.
class _Browser:
    @staticmethod
    def setTimeout(callback, ms):
        _board.wake_in(ms)
        return 1

    @staticmethod
    def clearTimeout(timer):
        pass


# MicroPython's own waiting list reads the real clock when a task has no wake-up time.
# This wrapper always uses robot time instead.
class _Queue:
    def __init__(self):
        self.tasks = asyncio.core.TaskQueue()
        self.peek = self.tasks.peek
        self.pop = self.tasks.pop
        self.remove = self.tasks.remove

    def push(self, task, when=None):
        now = ticks_ms()
        if when is None:
            when = now
        self.tasks.push(task, when)
        if self.tasks.peek() is task:
            asyncio.core._schedule_run_iter(max(0, ticks_diff(when, now)))


asyncio.core.js = _Browser
asyncio.core.ticks = ticks_ms
asyncio.core._task_queue = _Queue()
wake = asyncio.core._run_iter
asyncio.run = lambda program: program


# time.sleep() stops everything, so the simulator could never catch up with the program.
# Very short waits, which chips need while starting, are fine.
class _Time:
    pass


def _sleep_us(us):
    if us > 10_000:
        raise RuntimeError("time.sleep() doesn't work here. Use: await asyncio.sleep_ms(...)")
    _board.skip_us(us)


_time = _Time()
_time.ticks_us = ticks_us
_time.ticks_ms = ticks_ms
_time.ticks_add = ticks_add
_time.ticks_diff = ticks_diff
_time.time = lambda: ticks_us() // 1_000_000
_time.sleep_us = _sleep_us
_time.sleep_ms = lambda ms: _sleep_us(ms * 1000)
_time.sleep = lambda s: _sleep_us(s * 1_000_000)
sys.modules["time"] = _time
