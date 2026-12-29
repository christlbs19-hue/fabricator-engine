# 6. Battery check: two jobs at the same time.
# One does squats, the other watches the battery. Look at the current graph under Power.
import asyncio
from robot import stand_up, place_foot, battery_volts, led

LOW = 7.0  # volts


async def squats():
    await stand_up()
    while True:
        for step in list(range(50)) + list(range(50, 0, -1)):
            for leg in range(6):
                place_foot(leg, dz=0.05 * step / 50)
            await asyncio.sleep_ms(20)


async def watch_battery():
    while True:
        volts = battery_volts()
        print("battery: %.2f V" % volts, "LOW!" if volts < LOW else "")
        for blink in range(4):
            if volts < LOW:
                led.toggle()
            else:
                led.on()
            await asyncio.sleep_ms(250)


async def main():
    await asyncio.gather(squats(), watch_battery())


asyncio.run(main())
