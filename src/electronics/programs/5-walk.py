# 5. Walk: hold the Forward, Back, Left and Right buttons.
# Three feet push while the other three step ahead. Then they swap.
import asyncio, math
from robot import stand_up, place_foot, foot_rest, pressed

SPEED = 0.10        # metres per second. Try 0.15
STEP_HEIGHT = 0.03  # metres
CYCLE = 1.0         # seconds for both groups to push once
TURN_RADIUS = 0.2   # metres
TICK = 0.02         # seconds between two orders to the motors
GROUP = (0, 1, 0, 1, 0, 1)  # which legs move together


def toward(now, goal):
    """Change speed a little at a time, so nothing jerks."""
    change = TICK / 0.3
    return min(goal, now + change) if goal > now else max(goal, now - change)


def step_leg(leg, phase, forward, turn):
    # How fast the body should move above this foot
    x, y = foot_rest(leg)
    spin = turn * SPEED / TURN_RADIUS
    vx = forward * SPEED - spin * y
    vy = spin * x

    p = (phase + GROUP[leg] / 2) % 1
    if p < 0.5:  # pushing: slide from front to back along the floor
        along = 0.5 - 2 * p
        up = 0
    else:        # stepping: swing through the air to the front
        q = 2 * p - 1
        along = -math.cos(math.pi * q) / 2
        up = STEP_HEIGHT * math.sin(math.pi * q)
    place_foot(leg, vx * CYCLE / 2 * along, vy * CYCLE / 2 * along, up)


async def main():
    await stand_up()
    print("ready: hold a button")
    phase = forward = turn = 0
    while True:
        want_forward = pressed("forward") - pressed("back")
        want_turn = pressed("left") - pressed("right")
        if want_forward and want_turn:  # both at once: share the speed
            want_forward /= 2
            want_turn /= 2
        forward = toward(forward, want_forward)
        turn = toward(turn, want_turn)

        moving = forward or turn or want_forward or want_turn
        if moving or phase:
            for leg in range(6):
                step_leg(leg, phase, forward, turn)
            before = phase
            phase = (phase + TICK / CYCLE) % 1
            # Only stop when all six feet are down: at the start or middle of a cycle
            if not moving and (phase < before or before < 0.5 <= phase):
                phase = 0
                for leg in range(6):
                    place_foot(leg)
        await asyncio.sleep_ms(20)


asyncio.run(main())
