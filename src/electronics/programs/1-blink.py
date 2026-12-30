# 1. Blink: the "hello world" of electronics.
# Look at the small light on the robot's back.
from machine import Pin
import time

led = Pin("LED", Pin.OUT)

while True:
    led.toggle()
    print("light:", led.value())
    time.sleep(0.5)  # try 0.1
