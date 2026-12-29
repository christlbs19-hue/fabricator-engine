# robot.py — makes the six-legged robot easy to command.
#
# Legs:   0 front left    3 front right
#         1 middle left   4 middle right
#         2 back left     5 back right
# Joints: SWING turns the leg forward and back, LIFT raises the thigh, KNEE bends it.
# Distances are in metres: x = forward, y = left, z = up.
import asyncio, math
from machine import Pin, ADC, I2C
from pca9685 import PCA9685
from mpu6050 import MPU6050

SWING, LIFT, KNEE = 0, 1, 2

# --- Wiring ---------------------------------------------------------------
i2c = I2C(0, sda=Pin(4), scl=Pin(5), freq=400_000)
servo_boards = (PCA9685(i2c, 0x40), PCA9685(i2c, 0x41))  # left legs, right legs
balance = MPU6050(i2c)
battery_pin = ADC(26)
led = Pin("LED", Pin.OUT)
buttons = {
    "forward": Pin(10, Pin.IN, Pin.PULL_DOWN),
    "back": Pin(11, Pin.IN, Pin.PULL_DOWN),
    "left": Pin(12, Pin.IN, Pin.PULL_DOWN),
    "right": Pin(13, Pin.IN, Pin.PULL_DOWN),
}

# --- The robot's measurements ---------------------------------------------
LEGS = (  # where each leg is bolted on, and the direction it points in degrees
    (0.09, 0.05, 45), (0, 0.06, 90), (-0.09, 0.05, 135),
    (0.09, -0.05, -45), (0, -0.06, -90), (-0.09, -0.05, -135),
)
HIP, THIGH, SHIN = 0.03, 0.10, 0.10  # lengths of the parts of a leg
REACH = 0.13    # how far out the foot rests
HEIGHT = 0.12   # from the foot up to the hip when standing
LYING = 0.115   # raise all feet by this much and the belly touches the floor
MIDDLE = (0, 60, 90)  # the angle each kind of servo has at a 1500 us pulse


def pressed(name):
    return buttons[name].value() == 1


def battery_volts():
    """Battery voltage. Two resistors divide it by 3, because a pin survives only 3.3 V."""
    return battery_pin.read_u16() / 65535 * 3.3 * 3


def tilt():
    """(nose up, left side up) in degrees. 0, 0 means level."""
    x, y, z = balance.acceleration()
    nose = math.atan2(x, math.sqrt(y * y + z * z))
    left = math.atan2(y, z)
    return math.degrees(nose), math.degrees(left)


def move(leg, joint, degrees):
    """Turn one motor to an angle."""
    pulse = 1500 + (degrees - MIDDLE[joint]) * 1000 / 90
    servo_boards[leg // 3].pulse(leg % 3 * 3 + joint, pulse)


def relax():
    """Switch all motors off."""
    for leg in range(6):
        for joint in range(3):
            servo_boards[leg // 3].off(leg % 3 * 3 + joint)


def foot_rest(leg):
    """Where a foot rests, measured from the middle of the body: (x, y)."""
    x, y, angle = LEGS[leg]
    a = math.radians(angle)
    return x + REACH * math.cos(a), y + REACH * math.sin(a)


def place_foot(leg, dx=0, dy=0, dz=0):
    """Move a foot to its resting place plus (dx, dy, dz)."""
    a = math.radians(LEGS[leg][2])
    out = REACH + dx * math.cos(a) + dy * math.sin(a)
    side = -dx * math.sin(a) + dy * math.cos(a)

    # Point the leg at the foot. Then thigh, shin and the line from hip to foot
    # make a triangle, and the law of cosines gives its angles.
    r = math.sqrt(out * out + side * side) - HIP
    z = dz - HEIGHT
    cos_knee = (r * r + z * z - THIGH ** 2 - SHIN ** 2) / (2 * THIGH * SHIN)
    if not -1 <= cos_knee <= 1:
        raise ValueError("leg %d can't reach that far" % leg)
    knee = math.acos(cos_knee)
    lift = math.atan2(r, -z) + math.atan2(SHIN * math.sin(knee), THIGH + SHIN * math.cos(knee))

    move(leg, SWING, math.degrees(math.atan2(side, out)))
    move(leg, LIFT, math.degrees(lift))
    move(leg, KNEE, math.degrees(knee))


async def stand_up():
    """Push the body up slowly. If the motors are already on, just stand straight."""
    steps = 60 if servo_boards[0].is_off(0) else 0
    for step in range(steps + 1):
        for leg in range(6):
            place_foot(leg, dz=LYING * (1 - step / steps) if steps else 0)
        await asyncio.sleep_ms(20)
    await asyncio.sleep_ms(300)
