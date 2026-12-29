# 2. One knee: move a single motor.
# The other 17 motors are off, so only one leg moves.
import asyncio
from robot import move, KNEE

LEG = 3  # front right. Try 0 to 5


async def main():
    while True:
        for degrees in (60, 120):
            print("knee to", degrees)
            move(LEG, KNEE, degrees)
            await asyncio.sleep_ms(1000)


asyncio.run(main())
