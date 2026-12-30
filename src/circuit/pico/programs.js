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
};
