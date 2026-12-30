// programs.js — programs to start from. They also run on a real Pico with MicroPython.

export const PROGRAMS = {
  blink: { name: 'Blink', code: `# The first program everyone tries.
from machine import Pin
import time

led = Pin(15, Pin.OUT)
board_led = Pin("LED", Pin.OUT)

while True:
    led.toggle()
    board_led.toggle()
    time.sleep(0.5)
` },
  button: { name: 'Button', code: `# Press the button: the light goes on or off.
from machine import Pin
import time

# PULL_UP: without a press the pin is high. The button connects it to GND.
button = Pin(14, Pin.IN, Pin.PULL_UP)
led = Pin(15, Pin.OUT)

while True:
    if button.value() == 0:
        led.toggle()
        print("The light is", "on" if led.value() else "off")
        while button.value() == 0:  # wait until you let go
            time.sleep(0.01)
    time.sleep(0.01)
` },
  fade: { name: 'Fade', code: `# A light that breathes. PWM switches it on and off very fast.
from machine import Pin, PWM
import time

led = PWM(Pin(15))
led.freq(1000)

while True:
    for level in range(0, 101, 2):
        led.duty_u16(level * level * 6)
        time.sleep(0.02)
    for level in range(100, -1, -2):
        led.duty_u16(level * level * 6)
        time.sleep(0.02)
` },
  knob: { name: 'Knob and servo', code: `# The servo follows the knob.
from machine import Pin, PWM, ADC
import time

knob = ADC(26)
servo = PWM(Pin(16))
servo.freq(50)

last = None
while True:
    part = knob.read_u16() / 65535        # 0 to 1
    pulse = 500_000 + part * 2_000_000    # 0.5 to 2.5 ms, in ns
    servo.duty_ns(int(pulse))
    angle = round(part * 180 - 90)
    if last is None or abs(angle - last) > 2:
        print("angle", angle)
        last = angle
    time.sleep(0.05)
` },
  motor: { name: 'Motor speed', code: `# Slow, faster, full speed, stop.
from machine import Pin, PWM
import time

motor = PWM(Pin(17))
motor.freq(1000)

while True:
    for percent in (40, 70, 100, 0):
        print("speed", percent, "%")
        motor.duty_u16(int(percent / 100 * 65535))
        time.sleep(1.5)
` },
  print: { name: 'Measure and print', code: `# Shows the voltage on GP26 once per second.
from machine import ADC
import time

sensor = ADC(26)

while True:
    volts = sensor.read_u16() * 3.3 / 65535
    print("GP26:", round(volts, 2), "V")
    time.sleep(1)
` },
  distance: { name: 'Distance on a screen', code: `# How far away is it? Shows the distance and beeps when it gets close.
from machine import I2C, Pin, time_pulse_us
from ssd1306 import SSD1306_I2C
import time

trig = Pin(3, Pin.OUT)
echo = Pin(2, Pin.IN)
buzzer = Pin(15, Pin.OUT)
i2c = I2C(0, sda=Pin(4), scl=Pin(5))
screen = SSD1306_I2C(128, 64, i2c)

def distance():
    """In cm. None: nothing near enough."""
    trig.low()
    time.sleep_us(5)
    trig.high()                               # a short pulse: "measure now"
    time.sleep_us(10)
    trig.low()
    us = time_pulse_us(echo, 1, 30_000)       # how long the sound was on its way
    return us * 0.0343 / 2 if us > 0 else None

while True:
    cm = distance()
    screen.fill(0)
    screen.text("Distance", 0, 0)
    if cm is None:
        screen.text("nothing near", 0, 20)
    else:
        screen.text("%.1f cm" % cm, 0, 20)
        screen.rect(0, 44, 128, 12, 1)
        screen.fill_rect(0, 44, min(128, int(cm / 2)), 12, 1)
    screen.show()
    buzzer.value(cm is not None and cm < 20)
    time.sleep(0.1)
` },
  level: { name: 'Keep level', code: `# The servo turns against the tilt, so what sits on it stays level.
from machine import I2C, Pin, PWM
from mpu6050 import MPU6050
import math, time

i2c = I2C(0, sda=Pin(4), scl=Pin(5))
sensor = MPU6050(i2c)
servo = PWM(Pin(16))
servo.freq(50)

angle = 0
last = time.ticks_us()
while True:
    x, y, z = sensor.acceleration()
    turning = sensor.rotation()[1]                     # degrees per second
    now = time.ticks_us()
    dt = time.ticks_diff(now, last) / 1_000_000
    last = now
    # The turning sensor is quick but drifts, gravity is slow but right. Together: both good.
    gravity = math.degrees(math.atan2(-x, math.sqrt(y * y + z * z)))
    angle = 0.95 * (angle + turning * dt) + 0.05 * gravity
    pulse = 1500 - angle * 1000 / 90                   # 1500 us is the middle
    servo.duty_ns(int(max(600, min(2400, pulse)) * 1000))
    time.sleep(0.01)
` },
  wave: { name: 'Servo board: wave', code: `# Three servos on one servo board make a wave.
from machine import I2C, Pin
from pca9685 import PCA9685
import math, time

i2c = I2C(0, sda=Pin(4), scl=Pin(5))
print("Boards found:", [hex(a) for a in i2c.scan()])
board = PCA9685(i2c, 0x40)

def turn(output, degrees):
    board.pulse(output, 1500 + degrees * 1000 / 90)

start = time.ticks_ms()
while True:
    t = time.ticks_diff(time.ticks_ms(), start) / 1000
    for n in range(3):
        turn(n, 50 * math.sin(2 * t - n))
    time.sleep(0.02)
` },
  drive: { name: 'Two motors: drive', code: `# Two motors on a driver board: forward, turn, back, stop.
from machine import Pin, PWM
import time

class Motor:
    def __init__(self, enable, a, b):
        self.speed_pin = PWM(Pin(enable))
        self.speed_pin.freq(500)
        self.a = Pin(a, Pin.OUT)
        self.b = Pin(b, Pin.OUT)

    def run(self, percent):
        """100 is full speed, -100 full speed backward."""
        self.a.value(percent > 0)
        self.b.value(percent < 0)
        self.speed_pin.duty_u16(int(abs(percent) / 100 * 65535))

left = Motor(10, 11, 12)
right = Motor(13, 14, 15)

while True:
    for name, l, r in (("forward", 80, 80), ("turn", 80, -80), ("back", -60, -60), ("stop", 0, 0)):
        print(name)
        left.run(l)
        right.run(r)
        time.sleep(1.5)
` },
};
