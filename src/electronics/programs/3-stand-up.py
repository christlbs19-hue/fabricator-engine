# 3. Stand up: 18 motors working together.
# We say where the FEET should go. place_foot() works out the motor angles.
import asyncio
from robot import place_foot, LYING

SECONDS = 1.5  # try 0.2: what happens to the motors?


async def main():
    steps = int(SECONDS * 50)  # 50 small moves per second
    for step in range(steps + 1):
        raised = LYING * (1 - step / steps)  # from LYING down to 0
        for leg in range(6):
            place_foot(leg, dz=raised)
        await asyncio.sleep_ms(20)
    print("standing!")


asyncio.run(main())
