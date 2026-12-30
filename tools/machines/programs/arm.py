# The robot arm picks up a block, puts it down somewhere else, and brings it back.
base, shoulder, elbow, grip = servos

HEIGHT = 86      # mm: how high the shoulder is
UPPER = 100      # mm: from the shoulder to the elbow
HAND = 107       # mm: from the elbow to the finger tips

def aim(out, high):
    """Which angles bring the finger tips there? out: away from the base, high: above the table, in mm."""
    up = high - HEIGHT
    far = min(math.sqrt(out * out + up * up), UPPER + HAND - 1)
    bend = math.acos(max(-1, min(1, (far * far - UPPER * UPPER - HAND * HAND) / (2 * UPPER * HAND))))
    lean = math.atan2(out, up) - math.atan2(HAND * math.sin(bend), UPPER + HAND * math.cos(bend))
    return math.degrees(lean), math.degrees(bend) - 90

place = [0, 120, 90]     # where the finger tips are now: angle of the base, out, high

def go(angle, out, high, seconds):
    """Goes there gently: slow at the start and at the end."""
    begin, goal = place[:], (angle, out, high)
    start = time.ticks_ms()
    part = 0
    while part < 1:
        part = min(1, time.ticks_diff(time.ticks_ms(), start) / 1000 / seconds)
        soft = part * part * (3 - 2 * part)
        for i in range(3):
            place[i] = begin[i] + (goal[i] - begin[i]) * soft
        lean, bend = aim(place[1], place[2])
        base.turn(place[0])
        shoulder.turn(lean)
        elbow.turn(bend)
        time.sleep(0.02)

OPEN, CLOSED = 90, -90
LEFT, RIGHT = 60, 0      # degrees: the two places for the block
OUT = 97                 # mm: how far out it stands

def pick(angle):
    print("pick up at", angle)
    grip.turn(OPEN)
    go(angle, OUT, 60, 1.2)
    go(angle, OUT, 6, 0.8)
    grip.turn(CLOSED)
    time.sleep(0.5)
    go(angle, OUT, 60, 0.8)

def put(angle):
    print("put down at", angle)
    go(angle, OUT, 60, 1.2)
    go(angle, OUT, 8, 0.8)
    grip.turn(OPEN)
    time.sleep(0.4)
    go(angle, OUT, 60, 0.8)

go(RIGHT, 120, 90, 0.5)
while True:
    pick(RIGHT)
    put(LEFT)
    pick(LEFT)
    put(RIGHT)
