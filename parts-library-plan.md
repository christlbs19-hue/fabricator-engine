# Plan: a library of real robot parts

**Goal:** Model page → “Real parts” → tap a servo → it stands in your design at its true size.
Tap “Make room for it” and your own part gets the right hole and screw holes.

**Status:** waiting for approval. Only researched, nothing of this is built yet.

## Where the free 3D models come from
I read the file lists and licences of these libraries on 30 December 2026.

| Library | 3D files (STEP) | Licence | Use it? |
|---|---|---|---|
| [Adafruit CAD Parts](https://github.com/adafruit/Adafruit_CAD_Parts) | 491 | MIT: free, keep their notice | **Yes, first choice** for sensors and boards |
| [FreeCAD Parts Library](https://github.com/FreeCAD/FreeCAD-library) | 2,592 | CC-BY 3.0: free, name the maker | **Yes, first choice** for motors and mechanics |
| [KiCad 3D models](https://gitlab.com/kicad/libraries/kicad-packages3D) | 7,262 | CC-BY-SA 4.0: a collection must keep the same licence | A few, in their own folder. Some files may be GPL: check each one |
| [SparkFun 3D Models](https://github.com/sparkfun/3D_Models) | 597 | CC-BY-SA 4.0 | Only if the others lack something |
| [bd_warehouse](https://github.com/gumyr/bd_warehouse) | made by code | Apache 2.0 | As example for our own gears and threads |
| NopSCADlib | made by code | GPL 3 | No, that licence would reach into our own code |
| GrabCAD, SnapEDA, Printables, shop sites | very many | personal use, or different for each file | **No.** You may download them for yourself, but we may not put them in the app |

## The list
**A** = Adafruit, **F** = FreeCAD, **K** = KiCad, **✏** = I found no good free model, so we draw a simple
one ourselves with the sizes from the datasheet. **★** = first group.

**1. Makes it move**
- ★ Micro servo SG90 (F), ★ metal micro servo (A), ★ standard servo Futaba S3003 (F), turning-round servo SM-S4303R (F), servo arms (F)
- ★ Yellow gear motor “TT” (A, F), ★ small metal gear motor (F, Pololu), 37 mm gear motor with encoder (F)
- ★ Stepper NEMA 17 (A, F), NEMA 23 (F), ★ small stepper 28BYJ-48 (F)
- Solenoid (A), small vacuum pump (F), fans 40 and 50 mm (F)
- Strong servo MG996R size ✏, brushless motor and its controller ✏, gripper ✏

**2. Brain**
- ★ Raspberry Pi Pico (F), ★ Arduino Nano (F), Arduino Mega (F), ★ ESP32 board (F), Feather boards (A)
- Raspberry Pi 4 (F), Pi Zero (A), camera (A, F)

**3. Drives the motors**
- ★ Servo board PCA9685, 16 servos (A), ★ L298N (F), DRV8871 (A), ★ stepper driver A4988 (A), relay (K)

**4. Feels the world**
- ★ Distance with sound HC-SR04 (F), ★ distance with light VL53L4CD (A)
- ★ Balance: BNO085, BNO055, LSM6DSOX (A), popular MPU-6050 board ✏
- Compass (A), angle AS5600 (A), turning knob (A, F), current INA219 (A), line/reflection TCRT (A, K)
- Colour and gesture (A), temperature and air BME280 (A), thermal camera (A), GPS (A), microphone (A)
- ★ Limit switch (F, A), force (load cell) ✏, motion (PIR) ✏, lidar ✏

**5. Power**
- ★ Battery 18650 (A) and holder (K), LiPo cells (A), AA holders (A, F), 2 and 3 cell LiPo packs ✏
- ★ Step-down converter LM2596 (F), 5 V converter (A), LiPo charger (A)
- Switch (F), emergency stop (F), fuse (K), ★ plug XT60 (K), JST plugs (K), screw terminals (F)

**6. Shows and hears you**
- OLED screen (A), LCD (F), light rings and strips (A), speaker (A), buzzer (F), joystick (A), radio boards (A)

**7. Mechanics**
- ★ Bearings 608, 623, 624, 6803 (F), ★ screws and nuts M2 to M5 (F), spacers (F), ★ 65 mm wheel (F)
- Belt pulleys GT2 (F), shaft couplings (F), linear bearings and MGN12 rails (F), 2020 profile (A)
- Gears, belts, springs, ball caster, shafts ✏. Gears get their own small tool: type the number of teeth

## What I tried already
- I opened 18 of these files in our own CAD engine: servos, motors, boards, sensors, battery, bearing,
  wheel, plug. **All 18 opened**, and their sizes look right (608 bearing: 22 × 22 × 7 mm).
- Most take under 3 seconds, on my computer. The Raspberry Pi 4 is 52 MB and takes 18 seconds:
  far too heavy for a tablet.
- So each part gets a **light copy** made beforehand. The tablet only loads the light copy, and only
  when you use the part.

## Part one: the library, with the ★ parts
1. **Prepare the parts** with a script: light copy, preview picture, and a card with size, weight,
   voltage, strength, maker, licence and source. Facts come from datasheets, not from the 3D model.
2. **“Real parts” on the Model page:** groups with pictures, search (“servo”, “distance”), tap to place.
   Moving, turning and hiding work as with your own parts.
3. **Snap:** a servo's shaft or a bearing's hole clicks onto a hole of your part.
4. **Make room for it:** cuts the right pocket and screw holes in your part, with a little space for
   3D printing (0.2 mm, you can change it). This is what makes the library really useful.
5. **Not printed by accident:** real parts stay out of the STL file, and go on a **shopping list**.
6. **Credits page** with every maker and licence. Works without internet for parts you used before.

## Part two: all other parts, and the ✏ ones

## Part three: connected with the rest
- The same Pico, servo board and sensors on the Circuit page as in the 3D model, in one list
- A real servo from the library in the robot's legs: its true strength and weight in the simulation

## Honest limits
- A 3D model shows the outside. It doesn't know how a sensor works: that is part three, one by one.
- Cheap copies of servos and boards differ by up to about a millimetre. Measure yours before printing;
  the page will say so.
- Models from volunteers can have mistakes. I compare the outside sizes of each part with its
  datasheet, and leave a part out if they don't match.
- “Everything for robotics” has no end. This list covers small robots; adding a part later is one card.

## How I check it
Sizes against datasheets, licence and maker for every file, a cut-out that the part really fits in,
loading time and memory with 20 parts, all old tests, touch exercises in tablet and phone size.

## Order with the other plan
First part one of this library, then **your own shin** (`own-parts-plan.md`): the shin needs a hole that
fits a motor, and “Make room for it” makes exactly that.
