# 1. Blink: the "hello world" of electronics.
# Look at the small light on the robot's back.
import asyncio
from machine import Pin

led = Pin("LED", Pin.OUT)


async def main():
    while True:
        led.toggle()
        print("light:", led.value())
        await asyncio.sleep_ms(500)  # try 100


asyncio.run(main())
