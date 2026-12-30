# A robot on two wheels. It leans forward? Then the wheels have to go forward too, under its weight.
LEAN = 9.5       # % of motor for each degree that it leans
SWING = 1.0      # % for each degree per second: brakes the swinging
SPEED = 1.5      # it drives already? Then a bit more, or it never gets under its own weight again
PLACE = 0.8      # how much it wants to go back to where it started
QUICK = 0.03     # s: how fast its motors follow

def tilt():
    """How far it leans forward, from the direction of gravity, in degrees."""
    x, y, z = balance.acceleration()
    return math.degrees(math.atan2(-z, y))

lean = tilt()
speed = 0              # how fast it drives, about
place = 0
last = time.ticks_us()
next_print = 0
start = time.ticks_ms()
while True:
    now = time.ticks_us()
    dt = time.ticks_diff(now, last) / 1_000_000
    last = now
    turning = balance.rotation()[0]
    # The gyro is quick but drifts away, gravity is slow but right: use both
    lean = 0.99 * (lean + turning * dt) + 0.01 * tilt()

    power = LEAN * lean + SWING * turning + SPEED * speed + PLACE * place
    if abs(lean) > 40:
        power = 0      # it fell over
    power = max(-100, min(100, power))
    speed += (power - speed) * min(1, dt / QUICK)
    place += speed * dt
    drive(power)

    t = time.ticks_diff(time.ticks_ms(), start) / 1000
    if t > next_print:
        print("leans", round(lean, 1), "power", round(power))
        next_print = t + 1
    time.sleep(0.003)
