# Plan: from parts to a working machine

Written before starting. A step is ticked only when it is built **and** tested. Each section is
published on its own, after all tests pass, so the live app always works.

**The idea in one line:** model → real parts → circuit and program → **one machine with real physics**,
where you see how hard every part has to work, also the motors, servos, bearings and screws.

**The same steps for each section:** look at what is there → build → automatic tests → touch
exercises in tablet and phone size → look at screenshots → fix → publish → check the live site.

## Section 1: the library, first group (★ in `parts-library-plan.md`)
1. - [x] Script that prepares parts: read the maker's 3D file with its colours, make it light, find sizes and screw holes
2. - [x] A card for each part: facts from datasheets, maker, licence, source
3. - [x] Real parts in the modeller: they move, turn and copy as a whole, and can't be changed by accident
4. - [x] “Real parts” on the Model page: groups, pictures, search
5. - [x] “Put on”: a part clicks onto a face or a hole
6. - [x] “Make room”: the right pocket and screw holes in your own part, with space for printing
7. - [x] Not in the STL; shopping list with weights; credits page
8. - [x] Sizes of every part compared with its datasheet

## Section 2: all other parts
1. - [x] The rest of the list from the free libraries
2. - [x] Own simple models for what I found nowhere: strong servo, brushless motor, gripper, load cell, lidar …
3. - [x] Gear tool: number of teeth and size, with the right tooth shape
4. - [x] Pulleys, shafts, springs, ball caster

## Section 3: what holds what
1. - [x] Find out by itself which parts touch, and where
2. - [x] Real parts with a moving half: servo arm, motor shaft, bearing ring
3. - [x] Fixed, turns, slides: found automatically, and you can change it
4. - [x] Loops, like a four-bar linkage

## Section 4: the Machine page, with real physics
1. - [x] Your own parts and the real ones as bodies with their true weight and balance
2. - [x] Motors, servos and steppers that behave like the real ones: weaker when faster, weaker at low voltage
3. - [x] Drive by hand: a slider for each motor
4. - [x] Floor, slope, things to lift and bump into; push it with your finger
5. - [x] Bearings, wheels, gears and belts that pass on movement

## Section 5: mechanics and electronics together
1. - [x] The circuit drives the motors, and the motors feed back into the circuit (current, voltage dips)
2. - [x] Sensors feel the simulated world: distance, balance, switch, angle, line
3. - [x] “Make the circuit”: a ready wired Pico circuit with a first program for the machine you built
4. - [x] I2C in circuits, for the servo board, balance and distance sensors, and the screen

## Section 6: how hard does each part work?
1. - [x] Own parts: live stress colours from the real forces, on the real shape
2. - [x] Motors and servos: torque, gears, shaft bending, warming up
3. - [x] Bearings and screws: load against what they can take
4. - [x] One list, worst first, with a plain sentence for each part

## Section 7: machines to start from
1. - [x] A servo arm that lifts something
2. - [x] A small car with two motors that avoids walls
3. - [x] A gripper or a linkage
4. - [x] A walking or balancing machine
5. - [x] Projects: several machines side by side, none overwritten

## Section 8: the walking robot
1. - [x] Choose the servo in the legs: true strength, speed and weight
2. - [ ] Own shin (`own-parts-plan.md`): left out for now. On the Machine page you can now design every part
   of every leg yourself, with live stress. The four-legged walker shows how

## Section 9: again from the beginning
1. - [x] Use everything as a new user would, on tablet and phone, and write down each problem
2. - [x] Clumsy-user tests on all pages; compare physics with textbook formulas
3. - [x] Speed and memory
4. - [x] README, CLAUDE.md, honest report

## Rules
- Only files with a licence that allows it, with the maker's name. No facts invented: a number I
  can't find is marked as an estimate.
- Movement comes from forces only. Nothing is animated.
- Every simplification is written down where you can read it.
