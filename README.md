# Fabricator Engine

A robotics workshop in the browser: design parts, build circuits, program a robot, and test
it all with real physics. **[Open it](https://christlbs19-hue.github.io/fabricator-engine/)**

You choose where the joints *should* be. Motor strength, gravity, friction and
contact decide where they actually *end up*. Nothing is animated by hand.

| Page | What you do there |
|---|---|
| `index.html` | Start: choose what to make, go on with a project, or take a machine that already works |
| `model.html` | Shape parts, test their strength, save them for 3D printing |
| `circuit.html` | Build circuits that run, get the diagram and a circuit board |
| `machine.html` | Your own parts with real motors, servos and sensors: see what moves, driven by a real circuit and program |
| `electronics.html` | Program the six-legged robot in Python |
| `hexapod.html` | Walk with the robot |
| `leg.html`, `bracket.html` | Two small experiments |

What all pages share: `src/style.css` (look), `src/ui/icons.js` (all small pictures),
`src/ui/firstSteps.js` (“Try it”, the first time), `src/render/studio.js` (light, shadow and
floor of the 3D pictures) and the menu in `vite.config.js`.

## How the parts connect: the leg page

```
parts.js ──► buildModel.js ──► legSim.js ──► scene.js     (3D picture)
(numbers)    (robot as XML)    (physics) ──► readouts.js  (live numbers)
                                  ▲
                     controls.js, pushStep.js  (target angles, limits)
```

`src/leg/main.js` starts all of this, then repeats every frame: step physics → show numbers → draw.

| File | Job |
|---|---|
| `src/parts/parts.js` | Mass, size and torque of every part. Start here. |
| `src/physics/buildModel.js` | Turns the parts into MJCF, MuJoCo's robot format |
| `src/physics/kinematics.js` | Geometry: foot position ↔ joint angles |
| `src/physics/pushStep.js` | The Push step motion, as a foot path |
| `src/physics/legSim.js` | Runs the physics. No graphics, so tests can use it |
| `src/physics/loadMujoco.js` | Loads the MuJoCo engine |
| `src/render/scene.js` | Draws what the physics says |
| `src/ui/` | Sliders, buttons, tabs, the live graph and the leg's readouts |
| `tests/leg.test.js` | Checks the physics automatically |

### The hexapod page

`hexapod.html` is a six-legged robot with 18 motors. Hold a button to make it walk.

| File | Job |
|---|---|
| `src/parts/hexapod.js` | Its parts, leg positions, walking settings and slider limits |
| `src/physics/hexapodGait.js` | Where each foot should be while walking or turning |
| `src/physics/hexapodModel.js` | Turns the parts into MJCF |
| `src/physics/hexapodSim.js` | Runs the physics. No graphics |
| `src/physics/hexapodServos.js` | Real servos for its legs, from the library: they get weaker the faster they turn |
| `src/hexapod/` | The page itself: 3D view, buttons, sliders and readouts |
| `tests/hexapod.test.js` | Checks standing, walking, turning, slipping and collapsing |

### The electronics page

`electronics.html` lets you program the hexapod in Python, on a virtual Raspberry Pi Pico.

```
your Python ──► pico.js ──► pca9685.js (2 servo boards) ──► wiredRobot.js (physics)
```

| File in `src/electronics/` | Job |
|---|---|
| `programs/` | The eight example programs |
| `python/robot.py` | Helpers for your programs: `move`, `place_foot`, `stand_up`, `pressed` |
| `python/pca9685.py` | Python driver for the servo boards |
| `python/machine.py`, `python/_setup.py` | Stand in for the real Pico's pins and clock |
| `simplePython.js`, `python/_simple.py` | Let ordinary programs with `time.sleep()` and `while True:` run, here and in circuits |
| `pico.js`, `pca9685.js`, `mpu6050.js`, `wiring.js` | The virtual hardware |
| `powerSupply.js` | Battery, wires, fuse. Its numbers are in `src/parts/power.js` |
| `powerPanel.js` | The Power tab |
| `picoLink.js`, `worker.js`, `picoService.js` | Run the Pico outside the page, so it can't freeze |
| `wiredRobot.js` | The hexapod, driven by servo pulses |
| `main.js`, `editor.js`, `colorPython.js`, `programs.js`, `electronicsScene.js` | The page itself |

### The modelling page

`model.html`: tap a face or an edge, drag its arrow, press Done. Export as STL or STEP.

| File in `src/model/` | What it does |
|---|---|
| `modeler.js` | The modelling itself: parts, steps, undo, files. No screen, so tests can use it |
| `combine.js`, `symmetry.js` | Safe join and cut; mirror planes and comparing two sides |
| `shapes.js`, `pattern.js` | The flat shapes you can draw, and where repeated copies go |
| `dimensions.js`, `sizeLabels.js` | The sizes that stand on the model, and typing new ones there |
| `toolFinder.js`, `stepNames.js` | “What do you want to make?”, and what each step is called |
| `partList.js`, `stepList.js` | The tabs Parts and Steps: choose, hide, go back several steps at once |
| `boxSelect.js` | Shift and drag: a box that chooses parts. To the right: what is inside. To the left: also what it touches |
| `viewMemory.js`, `terms.js` | The view stays while you visit another page; what other programs call each tool |
| `keys.js` | Keyboard: B box, C cylinder, D draw, E extrude, H hole, R round, S size, T turn, M mirror, F fit; digits, Enter, Esc |
| `largest.js` | Finds the largest size that fits, for helpful messages |
| `unround.js` | Takes rounded edges off and puts them back, for slopes |
| `strengthTest.js`, `strengthView.js` | “Test strength”: steps, numbers and the stress map |
| `path.js`, `walls.js` | Rounded paths and whether a pipe fits; finding outer walls |
| `drawPanel.js`, `measureTool.js` | Numbers while drawing; measuring |
| `liveMirror.js` | The live mirror switch in the panel |
| `describe.js` | Turns a shape into triangles, and says what each face and edge is |
| `modelWorker.js`, `modelLink.js` | Run the modeler in the background |
| `tools.js`, `toolPanel.js` | What each tool asks for, and how that is shown |
| `bar.js`, `viewCube.js` | The row of buttons under the picture; the cube that shows how you look |
| `holesTool.js`, `alike.js`, `align.js` | Holes for screws in one go; edges that are alike; catching where parts line up |
| `teeth.js` | Puts a gear on the teeth of another one, and a nut on its rod |
| `goals.js`, `riders.js`, `electronics.js` | What a tap means when you put a part somewhere; what comes along; free places for the electronics |
| `modelScene.js`, `handles.js`, `sketchPad.js` | The 3D view, the arrows and drawing |
| `sizeTool.js` | The squares that change a size: of a part, a new box or cylinder, or a drawing |
| `storage.js` | Keeps your model on this device |
| `../../tests/ease.test.js` | Whole jobs: holes, putting parts together, a small car |
| `../../tests/sizes.test.js` | Checks that a typed size comes out exactly |
| `../../tests/model.test.js` | Checks every tool against volumes worked out by hand |

### The library of real parts

95 parts you can buy, plus screws, gears, bearings and shafts in sizes. On the Model page: “Real part”.

| File | Job |
|---|---|
| `src/library/motors.js`, `boards.js`, `mechanics.js` | One card per part: size, holes, weight, what it can do. Start here to add one |
| `src/library/catalogue.js` | Finds a part; the list of sources and licences |
| `src/library/own.js`, `ownMotor.js`, `swap.js` | Your own motors: the recipe, what comes out of it, and putting one in the place of another |
| `src/library/ownActuator.js` | A saved actuator: its parts, how it looks, where it can be put |
| `src/ui/frame.js` | Around every page: full screen, hiding the panel, and keys that would close the browser |
| `src/library/ownMagnet.js`, `src/model/magnetTool.js` | Your own shapes as magnets or iron |
| `src/library/magnetics.js` | Coils, magnets and iron in every size: resistance, weight, how much current for long |
| `src/library/warnings.js` | What is hard to make in a size you chose, and why some sizes can't exist |
| `src/machine/loopField.js`, `src/library/outline.js` | The field of a coil that isn't round: rectangular or oval |
| `src/machine/magnets.js`, `magnetField.js` | How coils, magnets and iron pull and push each other, and the voltage that movement makes in a coil |
| `src/machine/machineMagnets.js`, `glide.js` | The same inside a machine: which piece slides, and its forces in the physics engine |
| `src/machine/rhythm.js`, `magnetPanel.js` | When each coil is on, and the sliders for it |
| `src/machine/measure.js`, `benchPanel.js` | Tries a magnet drive out on the side: versions next to each other, the best rhythm, graphs |
| `src/library/springs.js`, `springLook.js` | Springs: which wire gives which strength, and the drawing that stretches |
| `src/library/threads.js` | Threaded rod and nut: how hard to turn, how much is lost |
| `src/library/fits.js` | What goes on the shaft of a motor (“What fits”) |
| `src/library/solids.js`, `fitShape.js` | The simple exact shape of a part, and making room for it |
| `src/library/place.js`, `gears.js`, `look.js` | Placing parts; tooth shapes; loading the makers' 3D pictures |
| `public/library/`, `tools/library/` | The light 3D files, and the scripts that made them |
| `src/model/realPanel.js`, `realTools.js`, `ownTools.js` | The list and the tools on the Model page; “Make a motor” and “Change it” |
| `src/model/actuatorTools.js`, `makeActuator.js` | “Save as actuator”: which parts belong to it, and the recipe that comes out |
| `src/model/kitTool.js`, `actuatorKits.js`, `builder.js` | “Make an actuator”: choose a motor and how strong, and a gearbox or lift is built around it |
| `src/model/flatKit.js`, `src/machine/crawl.js` | A flat drive for robots of 1 or 2 cm; crawling with uneven pushes, and the search for the best ones |
| `src/model/circleKit.js`, `src/machine/circle.js` | “Coils in a circle”: a motor of your own, and how the page finds out which coil has to be on when |
| `src/model/magnetKits.js`, `src/machine/driveFacts.js` | “Two coils” in “Make an actuator”: holder, coils, C, springs, crank or ratchet; and what it can do |
| `src/library/readyMade.js` | Ready-made actuators to start from (only their numbers) |
| `src/machine/actuatorFacts.js` | How strong and how fast something is that you built, and what moves |
| `tests/library.test.js` | Compares every part with its datasheet |
| `tests/own.test.js` | Own motors: do they behave like their numbers say? |
| `tests/actuators.test.js` | Saved actuators: strength, places, copies, changing them, files |
| `tests/kits.test.js` | “Make an actuator”: everything fits, and a simulation turns as calculated |

### Themes

The palette button on top of every page. Nine ready-made ones, or your own: five colours and how round the corners are.

| File | What it does |
| --- | --- |
| `src/ui/themes.js` | The ready-made themes, and how all other colours are worked out from five. Keeps text readable |
| `src/ui/theme.js` | Which one is on, kept on this device |
| `src/ui/themePanel.js` | The panel to choose and make one |
| `src/render/palette.js` | The same colours for the 3D pictures |
| `tests/themes.test.js` | 400 random themes: everything can be read in each |

### The library of materials

175 materials, from PLA to tungsten, for your own parts: button **Material** on the Model page, or the tab **World** on the
Machine page. A part gets the colour, weight, strength, grip and bounce of what it is made of, and magnets pull it if it is magnetic steel.

| File | Job |
|---|---|
| `src/parts/materialData.js` | The numbers. Add a material here: one line |
| `src/parts/materials.js` | Which material a part has, and your own numbers |
| `src/parts/touch.js` | Two materials touch: how much grip, how much bounce. The floors |
| `src/machine/contacts.js` | The same, told to the physics engine |
| `src/ui/materialPicker.js`, `src/render/materialLook.js` | The list to choose from, and how a part looks |
| `tests/materials.test.js` | Weighs, drops and slides cubes, and holds a magnet next to them |

The numbers are typical ones, on the careful side. Density, stiffness and strength of 16 common ones were compared with the open material cards of
FreeCAD. Grip and bounce are estimates: they depend on dirt, surface and shape.

### The machine page

`machine.html` takes what you built on the Model page and lets it move.

```
Model page ──► record.js ──► assemble.js ──► machineModel.js ──► machineSim.js ──► machineScene.js
               (shapes)      (what holds     (robot as XML)      (physics)         (3D picture)
                              what?)
```

| File in `src/machine/` | Job |
|---|---|
| `pieces.js`, `touch.js` | Cuts a machine into pieces that can move, and finds where they touch |
| `assemble.js`, `belts.js` | What is fixed, turns or slides; gears and belts |
| `couplings.js` | Teeth, planetary gears, belts and threads: how one thing moves another |
| `massOf.js`, `collide.js` | True weight and balance; simple shapes to bump with |
| `machineModel.js`, `machineSim.js` | Turns it into MJCF, and runs it. No graphics |
| `motors.js` | How dc motors, servos and steppers behave, from their datasheet numbers |
| `rays.js`, `senses.js`, `line.js` | What the sensors feel: distance, balance, switches, angle, a line on the floor |
| `machineCircuit.js` | Lets a circuit and the machine run in step: voltage in, current back |
| `makeCircuit.js`, `starterProgram.js` | “Make the circuit”: wires everything to a Pico and writes the first program |
| `circuitDrive.js`, `programPanel.js` | The Program tab |
| `main.js`, `motorPanel.js`, `jointPanel.js`, `worldPanel.js`, `wheels.js`, `store.js` | The rest of the page |
| `forces.js` | Reads which force goes through every joint, contact, tooth and belt |
| `strength.js` | Compares them with what motors, bearings, shafts, gears and screws can take |
| `ownStress.js` | Live stress in your own parts, from sums made once in the background (`src/stress/loadedPart.js`) |
| `loadPanel.js` | The tab “Load”: the hardest working part first, and the colours |
| `tests/forces.test.js`, `tests/ownStress.test.js` | Checks forces, strength and stress against formulas |
| `tests/gearbox.test.js` | Planetary gears and threaded rods, compared with the formulas of a book |
| `tests/machine.test.js`, `machineHelp.js` | Checks movement against formulas and datasheets |
| `tests/machineCircuit.test.js` | Checks machines with circuits: motor formulas, sensors, a car that follows a line |

### Projects, and machines to start from

One machine is open at a time: its model, circuit, program and world. A project is a kept copy of all
that. Opening another one first puts the open one away.

| File | Job |
|---|---|
| `src/projects/projects.js` | Opens, adds, renames and deletes projects; files; what to do when two tabs are open |
| `src/start/cards.js` | The cards with pictures on the start page |
| `src/start/files.js` | “Everything on this device”: delete machines, circuits, own parts and programs, and bring them back |
| `tools/machines/` | The six machines as short scripts, built with the real modeller. Start here to add one |
| `tools/machines/programs/` | Their programs, in MicroPython |
| `public/machines/` | What `node tools/machines/make.mjs` makes of them. Run it again after changing a machine |
| `tests/machines.test.js` | Runs each machine with its circuit and program: does it do what its card says? |
| `tests/projects.test.js` | Nothing gets lost or mixed up |

### The circuit page

`circuit.html`: connect parts, and the circuit runs while you build. Then it draws the professional
diagram and makes a circuit board.

```
parts + wires ──► nets.js ──► simulation.js ──► solver.js (voltages and currents)
                     ├──► schematic.js ──► picture, KiCad diagram
                     └──► autoBoard.js ──► board.js (places) ──► router.js (tracks) ──► gerber.js, KiCad board
```

| File in `src/circuit/` | Job |
|---|---|
| `parts.js` | Every part: pins, values, warnings. Start here to add one |
| `models.js`, `solver.js`, `linear.js` | How each part behaves, and the mathematics that solves the whole circuit |
| `simulation.js` | Connects both to the page: running, measuring, breaking |
| `symbols.js`, `values.js` | The drawing of each part; reading and writing `4k7`, `100 nF` |
| `examples.js` | 18 finished circuits |
| `pico/device.js` | The Raspberry Pi Pico as a part: its power supply and pins |
| `pico/virtualPico.js`, `machine.py` | Runs real MicroPython; its pins are those of the circuit |
| `pico/runs.js`, `runner.js`, `panel.js`, `programs.js` | Keeps programs and circuit in step; the editor; programs to start from |
| `main.js`, `circuitView.js`, `scope.js`, `store.js` | The page: building with fingers, the graph, saving |
| `schematic.js`, `schematicSvg.js`, `diagramPage.js`, `arranger.js`, `tidy.js` | The professional diagram, and “Tidy up” |
| `board.js`, `router.js`, `autoBoard.js`, `boardPage.js`, `boardSvg.js` | Placing parts, drawing tracks, checking the distances |
| `footprints.js`, `silk.js`, `strokeFont.js` | Holes and outlines of the real parts, and the print on the board |
| `gerber.js`, `zip.js`, `kicadBoard.js`, `kicadSchematic.js`, `spice.js`, `partsList.js` | Files for factories, KiCad and SPICE; shopping list and advice |
| `../../tests/circuit.test.js` | Checks the simulation against formulas and against ngspice |
| `../../tests/circuitPico.test.js` | Checks programs together with circuits |
| `../../tests/circuitBoard.test.js` | Checks diagrams, boards and files, also with random circuits |

The arrangement of the diagram comes from [elkjs](https://github.com/kieler/elkjs) (Eclipse Public
Licence 2.0). Everything else on this page was written for this project.

### The bracket page

`bracket.html` is a separate page: sliders → exact shape → mass and an STL file to 3D print.

| File | Job |
|---|---|
| `src/parts/brackets.js` | Bracket sizes and slider limits |
| `src/parts/materials.js` | Materials, see “The library of materials” |
| `src/stress/` | The stress calculation (runs in the background) and the coloured map |
| `src/bracket/testBench.js` | Force, material and live answers |
| `src/stress/legStress.js` | Stress in the walking robot's leg tubes |
| `src/hexapod/legPanel.js`, `legStressView.js` | Choosing the tubes, and drawing them in colour |
| `tests/legStress.test.js` | Checks the leg stress against motors, foot sensors and formulas |
| `tests/stress.test.js` | Checks the stress against formulas and against CalculiX |
| `src/cad/loadCad.js` | Loads the CAD engine (Replicad + OpenCascade) |
| `src/cad/bracket.js` | Builds the shape, mass and STL. No graphics, so tests can use it |
| `src/bracket/` | The page itself: 3D view and sliders |
| `tests/bracket.test.js` | Checks mass and STL size against hand calculations |

## Run it

Needs Node 22 or newer.

```
npm install
npm run dev      # open the address it prints
npm test         # physics tests, no graphics
npm run build    # makes the website in dist/
```

Every push to `main` tests, builds and publishes the site to GitHub Pages.
One-time setting: **Settings → Pages → Source → GitHub Actions**.

You can edit files on github.com from a tablet: open a file, tap the pencil, commit.
The site updates a few minutes later.

## 5 experiments

Predict what will happen *before* you look. A changed part can make `npm test` fail,
which also stops the site updating. That is useful information, not a disaster:
undo the change, or ask whether the test or the part is wrong.

1. **Longer thigh.** In `parts.js`, change the thigh `length` from `0.10` to `0.12`.
   Does the knee need more or less torque to stand?
2. **Springy motor.** In `parts.js`, change `stiffness` from `20` to `8`.
   Raise the body mass. How far is "actual" from "target" now?
3. **Moon leg.** In `buildModel.js`, change gravity from `-9.81` to `-1.62`.
   How weak can the motors be before the leg collapses? Now let it collapse, raise the
   torque to 3 and press Stand. Surprise!
4. **Violent push.** In `pushStep.js`, change `duration` from `0.35` to `0.1`.
   At which friction does the foot start to slip?
5. **Crouch.** In `buildModel.js`, change `STAND_HEIGHT` from `0.15` to `0.11`.
   Why does standing lower need more knee torque?
