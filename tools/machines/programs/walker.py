# Two legs that stand opposite step at the same time, then the other two.
STEP = 18         # degrees: how far a leg swings to the front and to the back
LIFT = 25         # degrees: how high a foot goes
TIME = 0.7        # s for both steps
TURN = 0          # -1 to 1: more than 0 is to the left

# servos: swing and lift of the front left leg, back left, back right, front right
legs = [(servos[2 * n], servos[2 * n + 1]) for n in range(4)]
LEFT = (True, True, False, False)
BEGINS = (0, 0.5, 0, 0.5)     # front left goes together with back right

def set_leg(n, part, strength):
    """part: 0 to 1, where this leg is in its step. First half on the floor, second half in the air."""
    swing, lift = legs[n]
    if part < 0.5:
        x, up = 1 - 4 * part, 0                              # on the floor: pushes back
    else:
        x, up = 4 * part - 3, math.sin((part - 0.5) * 2 * math.pi)   # in the air: to the front
    side = 1 - TURN if LEFT[n] else -(1 + TURN)
    swing.turn(STEP * x * side * strength)
    lift.turn(-LIFT * up * strength)

for n in range(4):
    set_leg(n, 0, 0)          # stand up first
time.sleep(0.5)

start = time.ticks_ms()
next_print = 0
while True:
    t = time.ticks_diff(time.ticks_ms(), start) / 1000
    for n in range(4):
        set_leg(n, (t / TIME + BEGINS[n]) % 1, min(1, t))
    if t > next_print:
        print("steps:", int(2 * t / TIME))
        next_print = t + 1
    time.sleep(0.02)
