# 8. Stay level: keep the body flat when the ground slopes.
# Run it, then open Power and move the Ground slope slider.
import asyncio, math
from robot import stand_up, place_foot, foot_rest, tilt

# How much of the error to fix each time. Try 0.005 (lazy) and 0.05 (too eager: its own
# movement confuses the sensor, and it starts to shake)
GAIN = 0.02
MOST = 15       # degrees
LOWEST = -0.05  # metres: a leg can't stretch further than this


def limit(value, most):
    return max(-most, min(most, value))


async def main():
    await stand_up()
    fix_nose = fix_left = 0
    while True:
        nose, left = tilt()
        # Still tilted? Then correct a little more. This is called feedback.
        fix_nose = limit(fix_nose + GAIN * nose, MOST)
        fix_left = limit(fix_left + GAIN * left, MOST)
        for leg in range(6):
            # Nose too high? Pull the front feet in and push the back feet out.
            x, y = foot_rest(leg)
            up = x * math.tan(math.radians(fix_nose)) + y * math.tan(math.radians(fix_left))
            place_foot(leg, dz=max(LOWEST, up))
        await asyncio.sleep_ms(20)


asyncio.run(main())
