# Fabricator Engine: project memory

Read this first. Update it after each milestone.

## Vision
A browser-based robotics simulator. I assemble robots from real components (motors,
gears, frames, PCBs, single-board computers), test them with realistic physics, and
later export files to manufacture them. Animation comes from physics: I command a
joint, and the motion results from motor strength, gravity, friction and collisions.

## Roadmap
1. One robot leg with real motor limits (**built, online and works for me; tablet smoothness not confirmed yet**)
   - Side test: adjustable bracket with STL export (**built and works for me**)
2. Six-legged hexapod that walks (**built, online and works for me; tablet frame rate not noted yet**)
3. Virtual electronics running code that controls the motors
   - Part one: Pico, servo boards, Python programs (**built, online and works for me**)
   - Part two: battery, wiring, fuse, balance sensor (**built, waiting for my tablet check**)
   - Part three: own circuits, simulated live, with diagram and circuit board (**built, waiting for my tablet check**)
4. Stress analysis by material and thickness
   - Part one: test bench with live stress map on the bracket page (**built, online**)
   - Part two: live stress in the walking robot's legs (**built, waiting for my tablet check**)
5. Modelling tool in the style of Plasticity, modelled on how Chili3D works
   - First version: push/pull, round/bevel, draw on faces, move/join/cut, STL and STEP (done)
   - Mirroring: mirror on any flat face or in the middle, and live mirror (done)
   - Robot parts: repeat, hollow out, spin, overlap, measure, slots, polygons (done)
   - Curved shapes: path (pipe, rail), blend, sloped walls (done)
   - Strength test for own parts, and slopes next to rounded or bevelled edges (**built, waiting for my tablet check**)
   - Sizes that break a shape are refused, and the page offers the largest that fits (works for me)
   - Sizes on the model: tap one, type a new size or a sum like `50-8` (**built, waiting for my tablet check**)
   - Undo with names, change the last step, “Edge or face?”, find a tool by goal, show one part only (**built, waiting for my tablet check**)
   - Tray/step/rim, split, remove a hole, bent sides in outlines (**built, waiting for my tablet check**)
   - Ideas and their ranking: `cad-research-findings.md`
   - Less friction (`ease-plan.md`): buttons under the picture, holes in one go, parts that find each other (**built, waiting for my tablet check**)
   - Library of 95 real parts, plus parts in sizes (**built, waiting for my tablet check**). Plan: `parts-library-plan.md`
   - Own parts on the six-legged robot: `own-parts-plan.md`, not built. The Machine page does it for any machine
   - Later: curved surfaces
6. Machines: own parts and real parts together, moving with real physics. Plan: `machine-plan.md`, with a tick for every finished step.
   Live load on every part, own or bought (**built, waiting for my tablet check**)
   Projects side by side, and six machines to start from (**built, waiting for my tablet check**)
   Own magnet drives (`magnet-plan.md`): coils, magnets and iron, with real magnetic force (**built, waiting for my tablet check**)
   Own actuators (`actuator-plan.md`): make and change motors, save what you built as an actuator, make a gearbox or lift around a motor, ready-made ones (**built, waiting for my tablet check**)
7. Export: 3D-print files (done), PCB files and parts list (done, on the Circuit page)

Build one milestone at a time. Show a short plan and wait for approval first.

## Working with me
- I'm a beginner: small files, clear names, comments that explain WHY.
- I use a Samsung Android tablet with Chrome: large touch controls, smooth frame rate.
- Say honestly what works and what doesn't.

## Rules
- Live numbers go through `src/ui/steady.js` (average or highest of the last second), or they flicker.
  Only the graphs, stress colours and warnings show every moment.
- Never fake motion with keyframes or by setting joint positions. Only Reset may.
- SI units inside the code (m, kg, N·m, rad). Degrees only at the UI edge.
- Part data lives in `src/parts/parts.js`, not in physics or rendering code.
- Physics code never imports graphics, so tests can run it.
- Few dependencies: MuJoCo, Three.js, Replicad (with its OpenCascade engine), MicroPython,
  elkjs (arranges the circuit diagram, EPL-2.0), Vite. Tests use Node's own runner.

## Commands
`npm run dev`, `npm test`, `npm run build`. Pushing to `main` publishes the site.

## Decisions
- **Single-threaded MuJoCo:** the multi-threaded build needs headers GitHub Pages can't send.
- **Motors** are MuJoCo `position` actuators; `forcerange` is the hard torque limit.
- **Body** has two slide joints and no hinge, so it can't tip.
- **Foot friction** uses `priority="1"`; otherwise MuJoCo takes the larger of foot and floor.
- **0.5 ms steps and elliptic friction:** see "learned" below.
- **Push step** drives the foot 6 cm backward and holds. It does not lift the foot:
  a one-legged robot would fall. Real stepping comes with the hexapod.
- **Relative paths** (`base: './'`), so the site works under any repo name.

- **Replicad makes exact part shapes** in the browser. It has its own page (`bracket.html`),
  because the CAD engine is a ~7 MB download that the other pages must not load.
- **`src/cad/` works in mm**, because STL has no unit and printing apps assume mm. It
  converts from metres on the way in. Everything else stays SI.
- **FreeCAD is not in the app.** It may be used separately to double-check mass and stress.

- **Hexapod walks as a tripod** (`hexapodGait.js`): fixed foot paths, no balance sensors.
  Its body has a free joint, so it can fall. 1 ms steps are enough here; a test checks for creep.
- **Hexapod motors have weight** (60 g each, `motorBody` in `parts/hexapod.js`). On the Robot page real servos can go in
  instead (`hexapodServos.js`): strength falls with speed, softness and brake as on the Machine page. The Program page still
  has the imaginary motor, because its battery model belongs to that one.

- **Programs run in real MicroPython**, inside a web worker, so Stop always works.
  One fresh worker per run: MicroPython uses globals, so two copies in one place corrupt
  each other (the tests use threads for the same reason).
- **The Pico runs on robot time**, not real time (`python/_setup.py`), about 40 ms ahead of
  the physics, so its orders arrive in time. `asyncio.run(` is turned into `await asyncio.run(`.
- **Servo boards keep their memory** when a program stops, like real ones. Reset clears it.
- **Fast loading:** each page starts its engine download early (`vite.config.js`), and
  `public/sw.js` keeps files on the device. Only files with a hash in their name are served
  from the saved copy first, so updates always show up.

- **Power** (`powerSupply.js`): current from motor torque → voltage lost in battery and wire
  (Ohm's law) → weaker motors, and a Pico restart below its minimum. A restart also wipes the
  servo boards and starts the program again. The fuse melts from I² heat.
- **A slope is tilted gravity**, not a tilted floor. The 3D view turns the picture to match.
- **Look:** all colours are variables at the top of `style.css`. Orange = main action or where
  you are; green, yellow and red only mean good, careful and bad. The top bar is added to
  every page by `vite.config.js`. Shared controls live in `src/ui/`.

- **Stress** (`src/stress/`): our own small finite-element solver in a worker. One calculation
  per shape for 1 N in each direction; force, material and colours are then only
  multiplications, so they are live. Rough answer first, then a fine one.
- **Leg stress uses beam formulas** (`legStress.js`), not finite elements: MuJoCo gives the
  force and moment in each joint, and a tube is simple enough. It runs after every physics
  step, so short hits count too.
- **Strength of own parts** (`analysePart.js`): the part is filled with 5,000, then 45,000 blocks.
  The cuts follow big flat faces, so straight walls are exact; elsewhere a block counts for how
  full it is. Solved with multigrid (`multigrid.js`). Within 12% of CalculiX for stress and 2%
  for bending, also on turned plates and on parts with thin walls. The verdict adds 18% because it can come out too low.
- **The washer's edge is left out of the peak stress.** A stiff, sharp edge has no real answer
  there: it only grows with smaller bricks. We read half a thickness away from it.
- **Blue map, red above the limit.** Light = high stress. Red is never used below the limit.

- **Modelling** (`src/model/`): `modeler.js` holds the parts and runs small step objects
  (`{ type: 'push', ... }`), first as a preview, then for real. It runs in a worker. Undo keeps
  the old lists of parts. This page uses mm everywhere, like all CAD files.
- **Changes count at once** (`main.js`): a tool stays open until something else is done, and that
  finishes it. Nothing asks "Done?", because Undo is there. The panel can switch the question on
  (`fabricator-ask`). Deleting anywhere offers "Bring it back" in place of asking first.
- **The view turns around what you chose** (`steadyView` in `render/zoom.js`): the controls
  turn, then camera and target are shifted so that the pivot stays where it was on the screen.
  Making it the new target would make the picture jump.
- **Flat views** (`render/flatCamera.js`, Model): front, top … and drawing have no perspective. One camera for both: same place, other projection; `flat` 0…1. Never work out sizes, rays or “where is the eye” from `camera.position` yourself: use `heightAt`, `ray`, `eyeFor`. Outlines: `model/contours.js`. Turning the view brings the perspective back, unless “Flat view” is Always.
- **Zooming** (`render/zoom.js`, Model and Machine): before every step the target is put as deep as what is under the mouse, so a notch is
  always 15% and never slows down. If the pivot is out of the picture, the view turns around what you point at.
- **Sizes are free** (`library/warnings.js`): what is hard to make gives a warning, never a refusal. Refuse only what can't exist or
  be calculated, and say why (`whyNot`). Don't add narrow min/max to fields; a size of a shape has `min: LEAST`. Magnets under 1 mm
  sink into their stops by up to 0.1 mm on the Machine page, and say so.
- **Attach** (`attach.js`, `attachTool.js`): `part.holds` lists what a part is attached to, and the
  Machine page fixes those together before anything else. If they don't touch, a rod is made, and
  a slot in what is in its way, as long as `assemble()` says the core slides. Without a rod it
  still holds, but the Joints tab says that nothing connects them in reality.
- **Live mirror repeats the action on the other side**, it doesn't copy half of the part, so you
  can draw on both sides at once. It refuses parts whose sides differ (`symmetry.js`).
- **A repeat belongs to a drawn shape** (`shape.repeat`), so it can still be changed while drawing.
  Repeating a hole that is already cut is not possible.
- **Words on the page:** path = sweep, blend = loft, slope = draft, hollow out = shell, spin = revolve.
- **Chili3D is only an example of how to work, never a source of code.** It is AGPL: copying
  code would put this whole project under that licence.

- **Squares for size** (`sizeTool.js`, `moveSide()` in `modeler.js`): a white one moves a side, the yellow one scales everything. A side takes what
  is on it along (rounded edges, feet): the part is parted where all its walls run straight, and gets longer or shorter there. Holes stay round.
- **Sizes on the model** (`dimensions.js`, `sizeLabels.js`): a size of a face runs to the far side
  of the part, which stays put. They are HTML buttons over the 3D view and must never cover an
  arrow or another part you may want to tap.

- **Change last step** undoes it and opens the same tool object again. That works because undo
  gives back the very same shapes, so face and edge ids stay right. Cancel does redo. Only
  steps of tools that are still in memory can be changed, so not after a reload.
- **An unclear tap is not blocked by a question:** the best guess is chosen, and a button offers
  the other one ("Face instead").

- **No imprint and no patch.** An imprinted line disappears in the next step, because the seam
  clean-up joins the two halves of the face again; "Draw on this face" gives the same result.
  Patch fills gaps between open surfaces, and we only have solids. "Remove this hole" covers the
  practical use.

- **Circuits have their own solver** (`src/circuit/solver.js`), because the good open-source ones are
  GPL (CircuitJS) or a huge download (ngspice). No source is perfect: each has some resistance, so
  a short circuit gives a large current instead of an error. Compared with ngspice: a few mV.
- **Every diagram is read back before it is shown** (`readsRight`): what the lines and dots say must
  equal the circuit. If not, it is drawn in another way, in the end with names instead of lines.
- **Boards are always checked by separate code** (`check` in `board.js`), which measures every
  distance again and doesn't trust the router.
- **Ordinary Pico programs work** (`time.sleep`, `while True:`). `simplePython.js` puts in
  `await` where a program waits. The Program page (the robot) uses the same file, so there is one rule everywhere.
- **Only four pages in the menu:** more names don't fit on a phone. The leg and the bracket are experiments:
  they are on the start page.
- **No tour, but “Try it”** (`firstSteps.js`): the first time, the page asks for one real action after
  another. Only with a fresh example, never on top of someone's own work.
- **Tools have a picture above the name** (`tiles`), all drawn by us in `icons.js`. The main action is
  orange, and there is only one at a time.
- **One light for all 3D pictures** (`studio.js`), without tone mapping: the colours of a stress map must
  match the legend. Moving pictures drop their shadow when the device is too slow.
- **Same circuit, same board:** the placing uses fixed “random” numbers.
- **Files of the circuit page were tested with the real programs:** KiCad 7 reads the same
  connections from every example, its rule check finds nothing on the boards, and gerbv shows the
  factory files. Hole positions were compared with KiCad's library. After changing these files, do that again.

- **Real parts are plain data** (`src/library/`): an exact simple shape for fitting, and the maker's own
  3D file only as a picture. Numbers that no datasheet gives are marked `unsure` and shown as estimates.
  Only files with a permitting licence, makers named on `parts.html`.
- **Own motors are recipes** (`library/own.js`): what you filled in, never changed; another number is another id. `partOf` knows
  them like any part. Everything that is kept (model, machine record, circuit, project) carries its recipes along, and `learn()` reads them.
- **A saved actuator is all of its parts**, not one block: `part.of` = `{ act, copy, key, place, name }` keeps them together
  in the model, so the Machine page moves and loads each of them. Only “Change it” (`loosen`) makes them free, then they have
  `was`. “Save” (`group`) changes all others of the same `act`. Steps on one part of it are refused in `own()` in `modeler.js`.
- **“Make an actuator”** (`kitTool.js`) keeps its numbers in the recipe as `kit`, so “Change it” can open them again;
  the parts are built in the worker (`kit` in `modelWorker.js` → `actuatorKits.js`) in a model of their own, and the step
  `remake` swaps all copies while the parts keep their ids. Opening the parts by hand and saving drops `kit`.
- The screws of those housings are only holes and a note, not parts: they carry load as one piece with the plate
- An actuator with something sticking out behind its base has a way to be put called `Base plate`; `goals.js` takes it on
  parts that can be cut. After `remake`, what sits on its `Output …` or `Table` moves along and its room is cut again
- **Steppers**: the slider raises the speed bit by bit (`pace`); `field` is where it points, `angle` where the shaft is.
  If they drift apart it skips steps, and the panel says so. A program can still ask for a jump, and then it really skips
- **Describing a real part is slow** (a ring gear: half a second), so `describeAt()` describes it once and moves that picture.
- **Motor numbers must respect energy** (`wrongWith` in `ownMotor.js`): N·m per A can't be more than V per rad/s. Two
  servos in the library broke that; their currents are estimates now.
- **The Machine page finds the joints itself** (`assemble.js`, rules at the top): parts that touch are fixed,
  shafts in holes at least 0.15 mm wider turn. A fixed contact that would lock a motor becomes “Not joined”.
  Everything can be changed by hand.
- **Every piece is its own body in MuJoCo**, also when fixed to its neighbour, so the force between any two
  pieces can be read. At the start no body is turned: its own directions are those of the room.
- **Motors get their force through `qfrc_applied`** in every step, from the datasheet's stall and free
  values. So they get weaker with speed and with low voltage.
- **Circuit and machine are calculated in step** (`machineCircuit.js`): every millisecond the circuit gives
  each motor its current and gets its speed back. So a stuck motor draws more, and the battery sags.
  Programs get news from their sensors every 5 ms. The page waits for the program, so a slow device shows
  slow motion (and says so), never wrong motion.
- **Load on every part** (tab “Load”): `forces.js` reads what goes through every joint and contact, about 250 times per
  second. `strength.js` compares it with book formulas (shaft = beam, tooth = Lewis) and datasheets. A limit that no
  datasheet gives is called “about”. Nothing breaks in the simulation: it only tells you.
- **Own parts in a machine float** (`loadedPart.js`): nothing is held still. For 1 N at every place where something
  pushes, the stress is worked out once, balanced by the part's own weight and turning. Live it is only adding up.
- **Knocks are smoothed over 0.01 s.** Parts that can't bend make a knock much harder than it really is.
- **“Weak spots”** colours each part up to its own highest stress, so there red never appears.
- **Around every page** (`ui/frame.js`, put in by `vite.config.js`): only the panel and lists may scroll, never the page (`overflow: clip`), or a
  tablet's address bar makes the window jump. Ctrl+W counts as Ctrl+Z: on a French keyboard with an English layout it *is* that key, and
  it would close the page. "Panel" hides the panel for that page; on the Model page the open tool then floats on the picture.
- **The panel of the Model page has four tabs** (Parts, Steps, Settings, Files). `reveal(id)` opens the tab something is in: use it before you point at it.
  Hidden and see-through are only how you look at it: never a step, never in a file. Not done from the research file: pictures to trace, text in a part.
- **Keys on the Model page** (`model/keys.js`): ten letters, each the first one of the word on its button, and no more: the user asked for few.
  A key without something chosen asks for it through the tool finder. A digit goes into the first number of the open tool. The small letters
  on the buttons only show with a mouse, or after the first key. A mouse grabs arrows from less far away than a finger.
- **Which part is which** is a list of links (`settings.links`); without one, parts of the same kind pair up in order.
- **“Make the circuit”** gives a normal circuit: it opens on the Circuit page and can become a board.
- **Magnets** (`machine/magnets.js`): a magnet or coil acts like magnetic charge on its two ends, so every field and force is an exact
  formula. Iron gets rings of charge on its surface, so that no field is left inside. Compared with a separate calculation: within 5%.
  Machines with magnets run in steps of 0.1 ms. The flux of a coil is what is kept from step to step, so energy adds up (a test checks it).
- **Two on one axis** look up what they do to each other in a table that fills itself. Parts that touch count as 0.05 mm apart.
- **Coils that aren't round** (`coilbox-WIDTHxDEPTHxCORNERxLENGTHxTURNSxWIRExCORE`, `loopField.js`): the same two charged ends, as a
  polygon with an exact formula for each side; round corners are 3 straight sides of equal area. A test checks it against Biot and
  Savart. They have `card.coil` but no `card.round`, and need to know where their width goes (`long`). Their iron core counts as a
  round rod with as much iron.
- **Coils in a circuit:** the circuit gives a coil its current, the machine gives back the voltage that moving magnets make in it.
  Every coil gets an H-bridge of its own, so one circuit serves iron and magnets; only the program differs. With coils the circuit is
  calculated in finer steps, so PWM of 20,000 per second is real there. On the Circuit page it is shown slower, and only the mean heats.
- **Comparing drives** (`measure.js`) runs a private copy of the machine until it repeats itself, so your own one is never touched.
  All jobs are generators that do a little per picture. “As good” means within 3%; of those the fastest and coolest wins.
- **What slides** (`glide.js`): a magnet or iron in a hole at least 0.1 mm wider. Its stops are limits of the joint, not collisions.
- **Between two coils** (`betweenCoils`, `loosened` in `assemble.js`): a magnet or iron between two coils that look at each other slides
  there, also if it touches the casing (then a note asks for 0.2 mm of room) or nothing guides it. Anywhere else touching still means glued.
  Poles that look past the coils hardly push: `glideHints` says so, a new magnet starts with its poles to the coil (`wayToCoil`),
  and “Turn the poles” turns them there first. `tests/betweenCoils.test.js`.
- **Own shapes as magnets or iron** (`library/ownMagnet.js`, step `magnet`): the formulas only know round rods. A drawn cylinder or ring is one
  rod, so exact. Any other shape becomes up to 9 rods with the same amount of material, each about as wide as high (blocks: within 8% of the
  exact pull; rods closer together than they are thick gave a third too much). Iron is always one rod, so an estimate. `machine/magneticParts.js`
  is the only place that knows both kinds. The way of the north side turns with the part, and STL leaves these parts out: they are bought.
- **Springs** (`library/springs.js`): a real part in two halves. If something else guides both ends it only pushes (a tendon in MuJoCo);
  else it is the joint. It holds on only at its ends, and its coils that touch are a hard stop.
- **One-way bearings and ratchets** are a turning joint whose lower limit follows along (`follow` in `machineSim.js`): a bearing at once,
  a ratchet tooth by tooth. So holding back is a force of the joint like any other.
- **Two layouts for a magnet drive** (`magnetKits.js`): a magnet sits between the coils, iron is a longer rod that reaches into both. The
  sizes to start with (`GOOD`) were found by trying in the simulation; a crank needs bigger ones, or it doesn't get going.
- **Crawling** (`machine/crawl.js`): a short hard push, then a long soft one back; the ground only lets go at the hard one. How fast, and even
  which way, depends on weight and on the knocks at the ends, so the page searches (coarse, then the best three again for longer).
- **The flat drive** (`flatKit.js`): the magnet lies *across* its way, in a groove. `glide.js` therefore also knows two parallel flat walls,
  and the axis of what slides turns with its body, because this one drives over the ground.
- **Deleting** (`start/files.js`): one list for everything, each line with a way back until the page is left. The open machine can go too:
  an empty one takes its place first.
- **A motor of your own** (`machine/circle.js`): the rotor is turned once in steps, only in numbers, to see how hard each coil turns it at every
  angle. From these waves come the poles and the turn of each coil, so coils may be placed and wired in any way. It runs in step with the
  field, like a stepper: no sensor. For magnets that turn on a fixed axis the sums are kept for every degree (`fromRound`), or a tablet is too slow.
- **The pages always work on one open machine;** a project is a kept copy (`src/projects/projects.js`). WHY: no page had
  to change how it saves. A tab that shows an old project never saves, and loads again (`belongs`, `whenAnother`).
- **Machines to start from are scripts** (`tools/machines/`), built step by step with our own modeller, so they open and
  change like your own work. A test runs every one with its program.
- **Teeth, belts and threads are one kind of sum** (`couplings.js`): “how fast do the two run past each other where they
  touch” stays 0, over all joints on the way between them. So planets on a turning carrier need no rule of their own. The sum
  is in metres, so what MuJoCo needs to keep it is the force on the teeth. A nut that is guided gets no joint from its thread.
- **Teeth never glide through each other.** Same size and roughly in place (`meshing`): the exact sum, with a note if they sit badly.
  Also a gear that lies across a rack, and one that is as tight as its still-standing axle (`stillGears`): both run, with a note.
  Otherwise (other size, nothing holds them): each tooth really pushes (`toothContact.js`). A dragged gear jumps into the gaps
  (`intoTeeth` in `model/teeth.js`). Hand-drawn teeth don't do this yet: for the physics an own part is a rough shape.
- **A belt isn't a part.** Two toothed pulleys in one line get a belt, unless you take it off.
- **A row of buttons under the picture** (`bar.js`) shows only what fits the thing you tapped. Tap = face or edge, tap it
  again = whole part, tap next to everything = nothing. There is no switch between faces and parts any more.
- **Every part remembers what it sits on** (`part.on`, `riders.js`), so a wheel comes along with its motor. It is an offer
  you see and can switch off in each tool, not a hidden rule. Deleting takes only what you chose.
- **Placing guesses the usual way** (`goals.js`): a gear motor lies at the nearest edge with its shaft out, a caster goes
  under the plate, a sunk servo cuts its pocket. The guess is shown as numbers and choices, so it can be changed.
- **“Electronics”** (`electronics.js`) finds free places on own parts that don't move, and says what fits nowhere.
  It must ask for the same kinds of parts as `makeCircuit.js`: change them together.
- **Edges behind a surface can't be tapped,** and on a face that is small on the screen edges reach less far.
- **Menu:** Model, Circuit, Machine, Robot. Program is linked from the Robot and start pages.

## Known simplifications
- Materials: parts stay stiff while they move, also rubber (the Load tab says how much it would give way). Grip and bounce are estimates:
  one number per material, the same at every speed, and below 0.1 m/s nothing bounces. Wood counts along its grain. Heat is only a fact in the list.
  Magnetic steel is pulled, at most 8 parts, and not if a magnet or coil sits inside it. No currents in moving aluminium or copper.
- Crawling: friction of the ground is one number, the same moving or not. Real speeds can differ a lot, even the direction can.
- Magnets: iron is ideal up to 2 T and forgets everything; no currents inside metal, so fast switching is a bit too good. Shafts, screws,
  springs and motors don't feel magnets. How hard a knock bounces is a guess. A piece that slides can't tilt or jam in its tube.
- Only one motor of your own (or one row of coils) per machine is driven by the ready rhythm and program. Coils that belong to something else stay off.
- Springs only push along their length, and don't get tired. One-way bearings hold without any play. What a ratchet holds, and how
  much its pawls and small bearings brake, are estimates.
- Sensors on machines: a sound sensor misses surfaces it hits flatter than about 20°. Light sensors measure
  what sends back the most light. No noise, no sunlight, no soft or black surfaces.
- On the Machine page the ripple of motor currents is calculated more coarsely (mean within 1%).
  A motor driver rests 3 ms after its voltage was too low; the real time differs by type.
- Machines: parts don't bend while they move, gears and joints have no play, belts don't slip or stretch,
  gears and threads rub as hard as they press (grip 0.15, an estimate). A nut stops at the ends of its rod. Own parts bump with a smooth cover if they are
  hollow-shaped. Motor inertia is an estimate (0.04 s to spin up). The magnets' pull of a stepper is ideal.
- Load: a force is spread evenly over the place where two parts touch, and a screw isn't tightened. The heat of motors is an
  estimate for still air at 20 °C. No wear, no layers that split, no hard knocks. Boards and wheels aren't judged.
- Circuits: no heat building up over time, no resistance or noise in wires, all parts of a kind are
  equal. Chips are simple models (logic levels and output resistance). “Broken” rules are cautious typical limits.
- Impossible wirings (48 V into a chip's output) can have no answer. The simulation then goes on with rough
  numbers and says so. A 100,000 per second signal can't run at real speed: choose a slower one.
- Pico in a circuit: a pin that a program reads is up to 0.06 s old, so very fast conversations between
  pins (reading a keypad row by row) don't work. Signals faster than 1000 per second are shown as
  1000 per second. I2C works, SPI and UART don't. A function that sleeps can't be called inside `[… for … in …]`.
- Boards: only parts with legs, two sides, no large ground area, no holes for heat. Nothing was
  ordered from a factory yet, so the first real board should be a small, cheap one.
- Strength of own parts: one force, spread evenly over the pushed faces; held faces don't move at
  all. Sharp inside corners have more stress than shown. One part at a time, no screws or contact.
- “Electronics” looks at boxes around parts, not at their exact shape, and not at wires or balance. Moving a servo leaves its old pocket.
- Live mirror: push, round/bevel, holes, drawings, new boxes/cylinders and new real parts only. Move, turn, join, cut
  and delete work on the chosen parts alone.
- Modelling: only flat faces and full round holes/posts can be pushed. Steps can be undone but
  not edited later. One model at a time is kept on the device.
- Stress: solid material, small bending, one stretch ratio (0.35) for all materials, no layer
  splitting, drops, wear or heat. In the legs only the free part of each tube is checked:
  not the joints or screws. The legs don't visibly bend, and nothing snaps. Within 10% of CalculiX for normal
  plates; 8–13% too low for the thinnest, shortest one. Material limits are cautious typical values.
- The Pico runs much faster than a real one, and I2C takes no time.
- Battery, wire, fuse and servo-current numbers are guesses. Motor speed doesn't depend on
  voltage. Wiring is a choice between two ready-made setups.
- The hexapod walks on flat ground only, and its legs can pass through each other.
- Bracket mass assumes solid PLA; a print with infill weighs less. The bracket is not
  on the robot yet and has no strength check.
- One torque slider sets both motors of the leg. The limit is the same at every speed
  (real motors get weaker as they spin faster). On the Robot page only with “Strength set by hand”.
- On the single leg, motor weight isn't modelled separately. Links are solid capsules that can't bend.
- Robot parts collide with the floor but not with each other.
- The part values are plausible, not from a real datasheet.

## What I've learned
- **A round thing can't be spun by a magnet around its own axis.** Rounding in the sums did it, and a loose magnet became a perpetual
  motion machine. Energy that comes from nowhere is the best alarm there is: count it, in every new kind of physics.
- **Ask the engine where things are only after `mj_forward`.** A new MjData has everything at 0, and the magnets believed it.
- **Iron sticks to an iron core that is switched off.** The iron version of a drive works better with coils without cores.
- **A thing that only just touches gets kicked.** A shaft that ended exactly at the height of the table got a force of nearly nothing at
  a point of nearly nothing, and jumped. Machines on the table now stand 0.02 mm above it.
- **Try the layout, not only the numbers.** Iron next to a coil needed 30 times too much heat; the same iron reaching into it works.
- **PWM doesn't smooth the current of a tiny coil without iron:** its current follows within 15 millionths of a second. So such coils
  get the lowest supply voltage that is enough (`makeCircuit.js`), or they are heated for nothing.
- **A balancing robot must first be in balance.** With its weight 4 mm behind the axle no program could hold it: it had to
  race backwards from the start. Moving the battery helped more than all tuning.
- **An old tab can overwrite new work.** The Circuit page saved on closing, also when nothing was changed there. Now it only
  saves what changed, and looks for news when you come back.
- **Datasheets can break the laws of physics.** A 35 kg servo gave out more energy than its current brings in. The test
  that compares pull and speed with voltage and current found it. Then we count with a possible current, and say so.
- **Look at pictures of what a script built.** The lift's rib stood the wrong way round; every number was fine.
- **A search that stops isn't a search that found it.** The strength solver's smoothing blew up some wrinkles,
  the search then stopped early, and tubes and thin sheets came out up to 20% (once 40%) too weakly loaded. All
  plates in the tests were fine. Now it can't blow up, a stop without an answer is an error, and
  walled shapes are compared with CalculiX too.
- **A switch without a gap between on and off never stops switching.** A weak battery made the motor drivers
  switch endlessly and the page froze. Real chips have the same cure: hysteresis and a short rest.
- **Build test machines like a user would, then look at them.** My line sensors looked forward instead of down,
  and all numbers looked plausible. Now the page says when a sensor sees no floor.
- **Soft joints cheat.** MuJoCo's equality constraints gave way under load until `solimp` was set to
  0.9999. Gears then pass on the full force.
- **Two halves of one part must never bump into each other**, or a gripper is stuck in itself.
- **Watch a whole job, not single tools.** Every tool worked, but building a small car showed nine stumbles that no test had found.
- **A second method with the same name silently replaces the first.** `follow` in `modeler.js` broke all pipes. Only running all
  tests again showed it.
- **Test every part in the library with every new way to place parts.** Tapping the bare floor failed online for a while.
- **Test again after the last small fix.** Twice in one night a small change broke something else, and only
  repeating all exercises showed it.
- **Random use finds other mistakes than planned use.** Press and drag anywhere, with a fixed random seed.
- **Compare only what matters.** The circuit solver compared voltages against 0 V. A circuit that isn't
  connected to 0 V then never settled. Now it compares the voltage across each part.
- **`device.pins` already means something in the simulation** (the number of pins). A second use of
  that name was silently overwritten. Look for a name before using it.
- **Test with random circuits too.** All 14 examples were drawn right, but 1 in 50 random ones wasn't.
- **Compare with a program you didn't write.** ngspice found a diode leaking backwards; KiCad's
  library showed that my relay was mirrored. My own tests had missed both.
- **A position motor always sags a little.** It acts like a spring: torque needs an
  error between target and actual. Heavier body, bigger error.
- **A hard torque limit causes collapse.** Once the motor is at its limit, more error
  gives no more torque.
- **Friction is what moves the body.** The same motor command moves it less on ice.
- **Simulations can create fake motion.** With 1 ms steps the foot vibrated and a leg
  "standing still" crept 27 mm/s. A test now guards against it.
- **Rolling isn't slipping.** A ball foot's centre moves when it rolls. Measure the
  speed of the point touching the floor.
- **Steady walking needs almost no grip.** On flat ground, near-ice doesn't slow the
  hexapod. Friction matters when speed CHANGES: it starts slower and slides further
  when stopping.
- **Fast moves cost current.** Standing up in 0.2 s peaks at about 11 A, in 1.5 s at 5 A.
  On shared wiring the fast one restarts the Pico.
- **Feedback can be too eager.** With a gain of 0.05 the levelling program shook: its own
  movement disturbed the sensor. 0.02 settles to within 0.2°.
- **A steady answer can still be wrong.** The peak stress stopped changing with a finer mesh,
  but was 28% too high: the one spot that mattered never got finer. Only the comparison with
  CalculiX showed it. Those numbers are now in `tests/stress.test.js`.
- **Replicad destroys a shape when it moves, mirrors, exports or groups it.** Always `clone()` first.
- **The CAD engine's seam clean-up is dangerous:** it changes the shapes you started with (also
  the ones kept for Undo) and can turn half a round wall inside out. Always go through
  `src/model/combine.js`, never call `fuse`/`cut`/`intersect` directly on parts.
- **Don't test a solid by overlapping it with an identical copy.** The engine can get that wrong
  for a good solid. Cut it into blocks and add those up instead.
- **Colours come from the theme.** In CSS only `var(--…)`, on a canvas `inkOf('--…')`, in 3D `palette` / `themed(material, 'accent')`. A fixed colour
  looks fine in the dark and vanishes in a light theme. `themes.js` works everything out from five colours and keeps it readable.
- **Materials:** a part has `material`: an id, or an object with own numbers. Nothing chosen = PLA, and grey. Always ask `materialOf(part)`,
  never `MATERIALS[...]`: a magnet, iron and library parts have their own. Two different chosen ones can't be joined.
- **The physics engine mixes two touching materials wrongly** (it takes the larger grip): teflon on rubber would stick. `contacts.js` writes
  such pairs out one by one. And a bounce made by springs trembles at rest, which shook a balance sensor: `Bounces` takes it away below 0.1 m/s.
- **Size I work in** (`range.js`): mm, cm or m. Starting sizes in the tools are written for cm and go through `sized()`; the least
  an arrow reaches through `least()`. New tools must do the same. Every own part keeps the range it was made in (`Ranges`, saved with
  the model as `ranges`); chosen, it brings back its steps. Nothing is ever refused because of it. `tests/range.test.js`.
- **Close it** (`lid.js`, `do_lid`): a lid for an opening with an unbroken rim in one flat face (tap the face, the rim or the bottom).
  Always a part of its own, attached (`holds`) to the part, so what is inside can be put in first. The lip is only as long as
  there is room above what is inside (`highestIn`, measured where things stand now). An opening that runs out over an edge, or lies
  between two parts, has no such rim and gets no button. `tests/lid.test.js`.
- **The engine's hollow-out never says when walls don't fit:** it returns the old shape or nonsense.
  `hollow()` in `modeler.js` checks volume, outside size and soundness.
- **A pipe that folds into itself looks fine to the engine** (sound, expected volume). Only the
  geometry checks in `src/model/path.js` find it.
- **Sloping a wall together with a hole in it can fail.** Holes and pockets are left out (`walls.js`).
- **The engine rounds right through thin walls** and returns a broken solid with a believable
  volume. Always check with `isSound()`, not only by volume.
- **Largest size that fits** (`largest.js`): found by trying, about ten times, and remembered
  while a finger drags. Only offer a size that was really tried.
- **The engine can't slope a wall with a rounded edge, or a full cylinder.** `unround.js` takes
  rounds and bevels off, tilts, and puts them back; it checks itself by volume. Cylinders get a
  ring cut off. Still impossible: slot-shaped walls, and some parts with every edge rounded.
- **Thin walls sloped too far turn inside out** and still count as sound. The volume then grows
  where it should shrink, and that is how we notice.
