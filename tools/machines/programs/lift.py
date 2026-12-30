# The lift goes up and down, gently.
lift = servos[0]
LOW, HIGH = -35, 45      # degrees: how far down and up
SECONDS = 2.5            # for one way

def go(begin, goal, seconds):
    """Slow at the start and at the end: a jerk would push the weight off."""
    start = time.ticks_ms()
    part = 0
    while part < 1:
        part = min(1, time.ticks_diff(time.ticks_ms(), start) / 1000 / seconds)
        soft = part * part * (3 - 2 * part)
        lift.turn(begin + (goal - begin) * soft)
        time.sleep(0.02)

go(0, LOW, SECONDS / 2)
while True:
    print("up")
    go(LOW, HIGH, SECONDS)
    time.sleep(1)
    print("down")
    go(HIGH, LOW, SECONDS)
    time.sleep(1)
