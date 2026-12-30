# Plan: your own parts on the walking robot

**Goal:** draw a shin on the Model page, tap “Use on the robot”, and see the robot walk with it.
With its real weight, its real shape and the real forces of walking. Then you know whether it holds
*before* you print it.

**Status:** waiting for approval. Nothing of this is built yet.

## Part one: your own shin
The shin is the lower half of a leg: motor at the top, rubber foot at the bottom.

1. **Start shape.** Model page → Add → “Robot shin”: a simple shin with the right hole for the motor and
   a seat for the foot. You change it with the normal tools (thinner, holes, ribs, other length).
   Your own drawing from zero works too.
2. **Use on the robot.** Select a part → “Use on the robot”. Tap the hole that goes on the motor, then the
   face where the foot goes. The page finds both by itself for the start shape.
3. **Check before it goes on.** Clear messages if it can't work: no hole found, too short or too long
   for the robot, more than one loose piece.
4. **The robot wears it.** Robot page → Legs → “Standard tubes” or “My shin”, on all six legs.
   Weight, balance point and how hard it is to swing come from your shape and material.
5. **Live stress on your shape.** The colours of the stress map, on your own part, while it walks.
   Same meaning as now: safety number, hardest loaded leg, worst so far.
6. **Back and forth.** “Change this shin” opens it on the Model page. The robot keeps the last version
   until you send a new one. Kept on the device, also without internet.

## Part two: your own thigh
The same, for the upper half. It has a motor at both ends, so it is also twisted. The strength
calculation needs three extra directions for that.

## Later, not in this plan
A body of your own, different legs left and right, and sending the robot's program to a real Pico.

## What I measured first
The robot walked 6 seconds in the simulation with other legs, all six the same:

| Shins | Walks? | Hardest pull of a motor (limit 3.00 N·m) |
|---|---|---|
| normal (100 mm, 30 g) | yes | 0.71 N·m |
| 250 g each | yes | 0.99 N·m |
| 500 g each | yes | 1.40 N·m |
| 70 to 160 mm long | yes | 0.66 to 0.75 N·m |
| 60 mm long | no: the feet can't reach the ground in the right place | |

So there is a lot of room to try things. For the strength I can use the calculation of “Test strength”
that already exists: it is worked out once per shape, and after that the live map is only adding up.

## Honest limits
- The robot's legs still don't bump into each other or into your shape: only the rubber foot touches
  the floor. If another point of your part would hit the ground, I show a warning.
- Screws and the bearing of the motor are not calculated, only your part.
- The part counts as stiff while walking: it shows stress, but it doesn't spring.
- Printed layers make a part weaker in one direction. The cautious limits help, but don't replace a test.

## How I check it
- A round tube made on the Model page must walk the same as the standard tube, with nearly the same stress.
- Weight, balance point and swing of a simple block, compared with the textbook formulas.
- Standing still: the forces on the six feet together must equal the robot's weight.
- All old tests, touch exercises in tablet and phone size, and the frame rate with six own parts.

**Order:** part one, publish, you try it. Then part two.
