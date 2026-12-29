# 4. Wave: stand on five legs and say hello with the sixth.
import asyncio, math
from robot import stand_up, place_foot, move, SWING, LIFT, KNEE

LEG = 3  # front right


async def main():
    await stand_up()
    print("hello!")
    move(LEG, LIFT, 130)
    move(LEG, KNEE, 40)
    for step in range(200):
        move(LEG, SWING, 25 * math.sin(step / 8))
        await asyncio.sleep_ms(20)
    place_foot(LEG)  # foot back on the floor
    print("done")


asyncio.run(main())
