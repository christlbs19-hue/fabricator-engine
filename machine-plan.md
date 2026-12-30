# Plan: from parts to a working machine

Written before starting. A step is ticked only when it is built **and** tested. Each section is
published on its own, after all tests pass, so the live app always works.

**The idea in one line:** model → real parts → circuit and program → **one machine with real physics**,
where you see how hard every part has to work, also the motors, servos, bearings and screws.

**The same steps for each section:** look at what is there → build → automatic tests → touch
exercises in tablet and phone size → look at screenshots → fix → publish → check the live site.

## Section 1: the library, first group (★ in `parts-library-plan.md`)
1. - [ ] Script that prepares parts: read the maker's 3D file with its colours, make it light, find sizes and screw holes
2. - [ ] A card for each part: facts from datasheets, maker, licence, source
3. - [ ] Real parts in the modeller: they move, turn and copy as a whole, and can't be changed by accident
4. - [ ] “Real parts” on the Model page: groups, pictures, search
5. - [ ] “Put on”: a part clicks onto a face or a hole
6. - [ ] “Make room”: the right pocket and screw holes in your own part, with space for printing
7. - [ ] Not in the STL; shopping list with weights; credits page
8. - [ ] Sizes of every part compared with its datasheet

## Section 2: all other parts
1. - [ ] The rest of the list from the free libraries
2. - [ ] Own simple models for what I found nowhere: strong servo, brushless motor, gripper, load cell, lidar …
3. - [ ] Gear tool: number of teeth and size, with the right tooth shape
4. - [ ] Pulleys, shafts, springs, ball caster

## Section 3: what holds what
1. - [ ] Find out by itself which parts touch, and where
2. - [ ] Real parts with a moving half: servo arm, motor shaft, bearing ring
3. - [ ] Fixed, turns, slides: found automatically, and you can change it
4. - [ ] Loops, like a four-bar linkage

## Section 4: the Machine page, with real physics
1. - [ ] Your own parts and the real ones as bodies with their true weight and balance
2. - [ ] Motors, servos and steppers that behave like the real ones: weaker when faster, weaker at low voltage
3. - [ ] Drive by hand: a slider for each motor
4. - [ ] Floor, slope, things to lift and bump into; push it with your finger
5. - [ ] Bearings, wheels, gears and belts that pass on movement

## Section 5: mechanics and electronics together
1. - [ ] The circuit drives the motors, and the motors feed back into the circuit (current, voltage dips)
2. - [ ] Sensors feel the simulated world: distance, balance, switch, angle, line
3. - [ ] “Make the circuit”: a ready wired Pico circuit with a first program for the machine you built
4. - [ ] I2C in circuits, for the servo board, balance and distance sensors, and the screen

## Section 6: how hard does each part work?
1. - [ ] Own parts: live stress colours from the real forces, on the real shape
2. - [ ] Motors and servos: torque, gears, shaft bending, warming up
3. - [ ] Bearings and screws: load against what they can take
4. - [ ] One list, worst first, with a plain sentence for each part

## Section 7: machines to start from
1. - [ ] A servo arm that lifts something
2. - [ ] A small car with two motors that avoids walls
3. - [ ] A gripper or a linkage
4. - [ ] A walking or balancing machine
5. - [ ] Projects: several machines side by side, none overwritten

## Section 8: the walking robot
1. - [ ] Choose the servo in the legs: true strength, speed and weight
2. - [ ] Own shin (`own-parts-plan.md`), if there is time

## Section 9: again from the beginning
1. - [ ] Use everything as a new user would, on tablet and phone, and write down each problem
2. - [ ] Clumsy-user tests on all pages; compare physics with textbook formulas
3. - [ ] Speed and memory
4. - [ ] README, CLAUDE.md, honest report

## Rules
- Only files with a licence that allows it, with the maker's name. No facts invented: a number I
  can't find is marked as an estimate.
- Movement comes from forces only. Nothing is animated.
- Every simplification is written down where you can read it.
