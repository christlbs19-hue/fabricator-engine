# Night plan

Written before starting. I tick off a step only when it is built **and** tested.
Every section is published on its own, after all tests pass, so the live app always works.

**Same steps for each part:** look at what is there → build → automatic tests → touch exercises in
tablet and phone size → look at screenshots → fix → publish → check the live site.

## Section 0: finish what was open
- [x] Sizes on the model, and sums like `50-8`

## Section 1: the rest of the changes from the research
1. - [x] **Undo with names** ("Undo: Round") and a short message after every step
2. - [x] **Change last step:** open the last step again with its numbers, instead of undoing and redoing it
3. - [x] **Precise touch:** show what your finger is on before you let go; "Edge or face?" when it is unclear
4. - [x] **Find a tool by goal:** type "tray" or "soft corners" and get the right tool
5. - [x] **Focus on this part:** hide the others for a moment

## Section 2: the tools that were left from the Plasticity list
1. - [x] **Arcs** in outlines: any side can be bent
2. - [x] **Offset:** follow the outline of a face, for trays, raised steps and rims
3. - [x] **Imprint:** looked into, not built. The engine joins the face again in the next step, and
        “Draw on this face” already does the same job
4. - [x] **Split** a part in two
5. - [x] **Patch:** only useful for open surfaces, and we work with solids. Instead: **Remove this hole**

## Section 3: circuits (the big new part)
1. - [x] **Research:** open-source circuit simulators, part libraries, circuit-board formats, licences
2. - [x] **Parts library:** power, resistor, capacitor, LED, diode, button, potentiometer, transistor,
       motor, regulator, timer chip, logic chips, op-amp, Raspberry Pi Pico with your own Python program
3. - [x] **Node editor:** place parts, connect their pins with a finger, change values, undo, saved on the device
4. - [x] **Real simulation:** voltages and currents from physics laws, compared with formulas and known circuits
5. - [x] **See it work:** current moving in the wires, LEDs that light up or burn out, a live graph
6. - [x] **Ready-made examples** to start from
7. - [x] **Professional schematic**, drawn automatically from the nodes
8. - [x] **Circuit board:** parts placed and connected automatically, with checks, and files a factory can use

## Section 4: from the beginning, make everything better
1. - [x] **Research:** why Plasticity and other good tools feel effortless; touch and beginner guidelines
2. - [x] **Use every page as a new user would**, and write down every problem
3. - [ ] **Fix the problems**, and rework the parts of the interface that need it
4. - [ ] **Look for bugs again**, in rounds, until a round finds nothing new
5. - [ ] **Report:** what is new, what isn't finished, what I couldn't check without your tablet

## Rules for tonight
- Only code we may use: our own, or open source with a licence that allows it. Sources get named.
- Nothing is called finished that isn't tested. Simplifications are written down.
- Nothing outside this project is changed, bought or signed up for.
