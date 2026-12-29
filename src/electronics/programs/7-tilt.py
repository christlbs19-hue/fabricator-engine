# 7. Tilt: read the balance sensor.
# Open Power, move the Ground slope slider and watch the numbers.
import asyncio
from robot import tilt


async def main():
    while True:
        nose, left = tilt()
        print("nose up: %5.1f   left side up: %5.1f" % (nose, left))
        await asyncio.sleep_ms(500)


asyncio.run(main())
