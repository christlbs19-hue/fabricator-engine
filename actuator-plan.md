# Plan: your own actuators

**Goal:** change any actuator that is there already, make your own from nothing, save them, and use them like any part you can buy.
A step gets its tick when it is built **and** tested. Each section is published on its own.

## Section 1: “My motor”
1. - [x] One place that knows your own parts, on every page and in every file (`src/library/own.js`)
2. - [x] The tool: motor, servo, stepper or something that pushes straight, from the numbers of a datasheet.
   In N·m or kg·cm, or from KV and resistance. With or without a gearbox inside
3. - [x] Its body: round, box, or the same as a motor from the library. Shaft or flat disc, screw holes, weight
4. - [x] It turns, draws current and shows its load on the Machine page, and works on the Circuit page
5. - [x] Use it again in another project

## Section 1b: Edit an actuator that is there already
1. - [x] “Change it” on every motor and servo of the library: its numbers and body are filled in, you change what you like
2. - [x] The changed one takes the place of the old one: same spot, and what sits on it stays on it
3. - [x] Change your own motor again later. Keep the old one, or change all of them in this model at once
4. - [x] Own ones in the library: rename, delete, save as a file, open a file

## Section 2: Gearboxes that real actuators use
1. - [x] Gears that turn around each other (planetary). Compare with the textbook
2. - [x] A ring gear with teeth inside
3. - [x] Threaded rod and nut: turning becomes pushing, with the friction of the thread. Compare with the textbook
4. - [x] The load on their teeth and threads

5. - [x] Tap the teeth of a gear, and a new one goes where their teeth fit

## Section 3: “Save as actuator”
1. - [x] Find out by itself what comes out, how strong and how fast it is
2. - [x] Save it with a name; it is in the library, as one part
3. - [x] On the Machine page everything inside really runs: motor, gears, loads
4. - [x] Edit a saved one: open it, change motor, gears or housing, save it again. Those in your model follow
5. - [x] As a file, for another device (the ready-made ones come with section 4)

## Section 4: “Make an actuator” around a motor
1. - [x] Planetary gearbox: choose how much stronger, and gears, housing and output appear
2. - [x] Two gears, and a screw that pushes
3. - [x] Ready-made actuators to start from

## Section 5: Again from the beginning
1. - [ ] A whole actuator with real taps on tablet and phone, then used in an arm
2. - [ ] Clumsy use on all pages
3. - [ ] README, CLAUDE.md, honest report

## Rules
- Movement comes from forces only. Nothing is animated.
- No invented facts: what isn't known is an estimate and says so.
- Every simplification is written down where you can read it.
