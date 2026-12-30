# Plan: less between what you want and what you get

**Goal:** you think “four holes in the corners” or “this arm on that servo”, and a few taps later it is there.
A step gets its tick when it is built **and** tested. Each section is published on its own.

## What got in the way
Counted from the steps you have to do (a tap, a drag or one typed number is one action):

| What you want | Before | Goal | Counted now, on tablet and phone size |
|---|---|---|---|
| Four M3 holes in the corners of a plate | 13 | 5 | 4 |
| Move a part | 5 | 3 | 3 |
| Round the four upright corners of a box | 7 | 4 | 4 |
| Sink a servo into a plate, with pocket and screw holes | 7 | 4 | 4 |
| Put your own arm on a servo horn | 8 or more, and never exact | 4 | 4 |
| Put a wheel on a motor | 5 | 3 | 3 |

Why it takes so long:
- After a tap, the buttons for it are far down in the panel. On a phone three quarters of the panel is out of sight.
- You must switch by hand between “Faces and edges” and “Whole parts”.
- The software knows a lot (which wheel fits which shaft, that a sunk servo needs a pocket), but asks you anyway.

## Section 1: What you can do is where you are looking (built)
1. - [x] A row of buttons under the picture with what fits the thing you tapped: a face, an edge, a part, or nothing yet
2. - [x] No more switching: tap = face or edge, tap it again = the whole part
3. - [x] A chosen part can be dragged at once: with its arrows, or freely with the dot in its middle. It catches where parts line up
4. - [x] Join, cut and overlap: press the button, tap the other part, done
5. - [x] Turn starts with a quarter turn, because that is what you nearly always need
6. - [x] A small cube shows how you look at the model. Tap a side to look from there

(Dragging with a finger anywhere on the part was left out: on a large part you could then no longer look around.)

## Section 2: The things you do most, in one go (built)
1. - [x] Holes: M2 to M5 or your own size, through or deep, where you tapped, or in the corners. Room for screw heads
2. - [x] The distances of a hole to the sides stand on the model, and you can type them
3. - [x] Edges: “All like it”, “All edges”, and “Round it” for all around a face
4. - [x] Give a part a name, because the Machine page talks about your parts by name
5. - [x] A shorter panel: the buttons moved out of it

## Section 3: Parts that find each other (built)
1. - [x] “Put against”: tap a face, hole or post of your own part, tap where it goes. It turns and moves by itself, and can become one part right away
2. - [x] “Part here”: a real part goes straight to where you tapped, and cuts its own pocket and screw holes
3. - [x] “What fits”: choose a motor or servo, and the wheels, arms and gears for its shaft are offered. One tap puts it on
4. - [x] Repaired: edges behind a thin plate could be tapped through it. New servos started sunk into the floor. Part numbers jumped

## Section 4: From model to moving machine (built)
1. - [x] From the Model page straight to moving, with one button: “Let it move”
2. - [x] Make a whole small machine as a new user, write down every stumble, and take those away. A small car (plate, two motors, two wheels, caster, electronics, circuit, program) is now 30 actions, on a tablet and on a phone. The stumbles:
   - A motor stood on its head. Now it lies at the nearest edge, with its shaft out over it
   - A wheel stayed behind when its motor moved, turned or was mirrored. Now what sits on a part comes along, and you can switch that off
   - The mirror had to be moved to the middle. Now it stands in the middle of the part below by itself
   - A caster went on top. Now it goes under the plate, and “On the other side” is there for every part
   - A mirrored servo had no pocket. Now it gets its own
   - Small faces on a phone were hard to tap: their edges caught the finger
   - “Sunk” holes couldn't be dragged (a mistake of mine)
   - A new box appeared inside an old one when you made it larger. Now it stays beside the others
   - “Put against” used the middle of a side. Now the spot you tapped is the spot that lands there
3. - [x] The same for the circuit and the program: “Electronics” puts battery, Pico, drivers and converters on free places, and says what doesn't fit. “Let a program drive it” makes circuit and program

## Section 5: Again from the beginning
1. - [x] Do all tasks of the table with real taps on tablet and phone, and count
2. - [x] Clumsy use: random taps and drags on every page
3. - [x] README, CLAUDE.md, honest report

Everything here was tested with a simulated tablet and phone, not yet with a real one.

## Ideas for later
- Turning a part by dragging an arc, and moving a hole that is there already
- A servo that moves away leaves its old pocket behind
- Electronics beside a machine that is screwed to the table, if its own plates are too small

## Rules
- Nothing is taken away: every tool that exists stays, and “What do you want to make?” still finds it.
- What the software does by itself must be visible, and one Undo takes it back.
