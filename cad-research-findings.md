# CAD research findings

Input: `cad-ux-research.md` ("the file"). Research only: no app code was changed.

**Marks.** **[SOURCED]** has a link, or was read in our code or measured on our own engine (marked "code" or "measured"). **[INFERRED]** is my conclusion. **[UNKNOWN]** could not be answered.

**How far to trust this.** [SOURCED] The network here blocks the Plasticity, Shapr3D, Autodesk and research-paper sites. I read those through search results that quote the pages, not as full pages. I read OpenCascade's guide directly, and I ran the engine tests myself. Plasticity facts are for versions 26.1 and 26.2 (26.2 is dated 19 October 2026, [release notes][new]).

---

## 1. The 10 most important findings

1. **Our app accepts a broken shape.** [SOURCED, measured] On a box with 2 mm walls, rounding an outer corner by 7 mm or more gives an unsound solid, and the bigger the rounding, the more material is wrong. The app accepts it as if it worked. This was a bug, and it is fixed (change 1 in section 8): sizes up to 6.8 mm fit there.
2. **We can tell people the largest size that fits.** [SOURCED, measured] Finding it took 0.07 to 0.5 seconds. Today the app only says "Try a smaller one".
3. **Knowing which mode you are in is a real problem in Plasticity.** [SOURCED] One new user said working out the current and the needed mode was a big part of the difficulty ([Hacker News][hn]).
4. **"Select first, then get the likely tool" is the right pattern, and we have it.** [SOURCED] Plasticity ([preferences][pref]) and Shapr3D ([adaptive UI][s-adapt]) both work this way.
5. **Hovering, the file's first requirement, does not exist for a finger.** [INFERRED] We need a touch version. Onshape shows a crosshair away from the finger ([help][o-sel]).
6. **Plasticity now has constraints.** [SOURCED] Version 26.2 added them, for the Studio edition only, and they are not saved with the file yet ([release notes][new]). The file says there are none.
7. **Plasticity still has no list of steps you can edit.** [SOURCED] Its FAQ contrasts it with tools that use feature trees and design history ([FAQ][faq]). We work the same way, so undo matters a lot.
8. **Undo should say what it will undo.** [SOURCED] Shapr3D users complain that it doesn't, so they go back too far ([forum][s-undo]). Ours doesn't either, and a page reload empties the list (code: `storage.js`, `modeler.js`).
9. **Beginners struggle with 3D space itself, not only with buttons.** [SOURCED] A school study of Tinkercad grouped the problems into spatial thinking, the interface, and the picture in the student's mind ([3DnST][3dnst]).
10. **Long tutorials are not the answer.** [SOURCED] In a test with 70 people and four simple phone apps, readers of the tutorial did no better (91% against 94%) and found the tasks harder ([NN/g][nn-tut]). CAD is harder than those apps, so this is only a hint.

---

## 2. Glossary

[INFERRED] The comparisons and labels are my own wording. "Have" means the word is already in our app. Links show where I checked the meaning.

| Term | Simple meaning | Everyday comparison | Label for beginners |
|---|---|---|---|
| Solid | A closed shape with an inside | A block of wood | Part (have) |
| B-rep | A solid stored as its outer faces and how they join ([source][vdm]) | A box described by its six cardboard sides | Don't show |
| Mesh | A shape made of many small triangles | A disco ball | "STL" only |
| NURBS | A formula for smooth curves and surfaces | A bendy ruler held by weights | Don't show |
| Sheet | A surface with no inside ([source][p-obj]) | Paper | Don't show |
| Region | The area inside a closed outline ([source][p-obj]) | The dough inside a cookie cutter | Drawing (have) |
| Extrude | Give a flat drawing a thickness | Pasta through a die | Height (have) |
| Offset face | Move a face straight out or in ([source][p-solid]) | Pulling out a drawer | Push or pull (have) |
| Offset edge, inset | A smaller copy of the outline on the face | A picture frame | Inset |
| Fillet | A rounded edge | A worn bar of soap | Round (have) |
| Chamfer, "bevel" | A flat cut along an edge | A cut pencil edge | Bevel (have) |
| Draft, taper | A whole wall leans ([source][p-draft]) | A bucket or cake tin | Slope walls (have) |
| Shell, hollow | Empty the inside, leave walls ([source][p-hollow]) | A carved pumpkin | Hollow out (have) |
| Boolean | Join, cut or keep the overlap of parts ([source][p-bool]) | Cookie dough and a cutter | Join, Cut, Overlap (have) |
| Loft | A skin between two or more outlines ([source][p-loft]) | A tent over two hoops | Blend (have) |
| Sweep | A shape that travels along a path ([source][p-sweep]) | Toothpaste along a line | Path (have) |
| Patch | Close a hole in a surface ([source][p-patch]) | A drum skin | Close opening |
| Isoparam | An extra line that splits a face ([source][p-iso]) | Folding paper | Split face |
| Imprint | Press a line into a face, no depth ([source][p-imp]) | Drawing on clay | Split face |
| Match face | Replace a face by another surface ([source][p-match]) | Sanding until it fits | Fit to this surface |
| Work plane | The flat place you draw on ([source][p-plane]) | A sheet of paper held in the air | Drawing surface |
| G0 | Surfaces touch ([source][p-cont]) | A road with a kink | Sharp |
| G1 | They also run the same way | A road going straight into a curve | Smooth |
| G2 | They also bend equally at the join | A road that eases into a curve | Extra smooth |
| Direct modelling | Change the shape itself, no list of steps ([source][faq]) | Working in clay | Don't show |
| Parametric modelling | Change earlier steps, the rest follows ([source][vdm]) | Editing a recipe | Don't show |
| Constraint | A rule that stays true ([source][new]) | Two gears on one axle | Don't show yet |
| Kernel | The engine that calculates shapes | The motor of a car | Don't show |
| Tangent edges | Edges that flow into each other without a kink | One long kerb | Connected edges |
| Y-blend | A corner where three roundings meet ([source][p-fil]) | The corner of a dice | Do it automatically |

**Words in the file that can mean two things** [INFERRED]

- **Offset:** a face moves, or an edge is copied. Keep "Push or pull" and "Inset" apart.
- **Bevel:** people use it for a chamfer, a rounding or a sloping wall. You asked about this yourself (file, section 5).
- **Tool:** a button, or the part that cuts. Say "the part you tapped first" as we do now.
- **Extrude, thicken, offset:** three words for "make thicker". We need only Height and Push or pull.
- **Smooth:** how the shape is, or how finely the screen draws it.

---

## 3. How Plasticity works

**Selection**
- [SOURCED] Keys 1 to 4 choose points, edges, faces or solids. Key 5 turns all of them on. Before 26.1 that was Tab ([selection mode][p-sel], [migration guide][p-mig]).
- [SOURCED] Alt+click picks an edge loop, or related faces ([selecting objects][p-selobj]).
- [SOURCED] Selecting can start a tool at once. This is on by default and can be switched off ([preferences][pref]). A face starts Offset Face ([solid][p-solid]), an edge starts Fillet ([fillet][p-fil]), a region starts Extrude ([object types][p-obj]).

**Tool flow**
- [SOURCED] A tool shows handles and a panel. You confirm with OK or a right-click ([boolean][p-bool]).
- [SOURCED] Some keys change meaning inside a tool. T means "keep the cutting part" in Boolean ([boolean][p-bool]) and "connected edges" in Fillet ([fillet][p-fil]).
- [SOURCED] For an exact size, select, press `=`, then Tab, type, Enter ([dimension][p-dim]).

**Geometry**
- [SOURCED] It uses the Parasolid engine ([product site][plast]). Ours is OpenCascade.
- [SOURCED] One tool makes both roundings and bevels: a positive size rounds, a negative one bevels ([fillet][p-fil]).
- [SOURCED] Large roundings should be made before small ones ([fillet order][p-order]). Autodesk says the same for Fusion ([article][a-fil]).
- [SOURCED] Draft tilts faces, using another face as the reference. Uneven surfaces are possible but limited ([draft face][p-draft]).

**Limits**
- [SOURCED] No editable history ([FAQ][faq]). Constraints are not saved yet ([release notes][new]).
- [SOURCED] Since 26.2, a failed Boolean, Hollow or Thicken shows the problem place in red ([release notes][new]).
- [SOURCED] User opinions: shortcuts overload ([MoI forum][moi]), a face that stops part-way ([McNeel forum][mcn]), and a confusing interface ([Hacker News][hn]). These are single opinions, not measurements.

---

## 4. Our app today

- [SOURCED, code] **Stack:** Vite, Three.js, Replicad 1.2 with OpenCascade in a background worker, plain JavaScript. It is made for touch first.
- [SOURCED, code] **Shape tools:** box, cylinder, drawing, spin, path, blend, push or pull, round or bevel, slope, hollow, move, copy, turn, mirror, live mirror, repeat, join, cut, overlap, measure, strength test, STL and STEP.

[SOURCED, code] Compared with section 6 of the file:

| Requirement | State | Where, and what is missing |
|---|---|---|
| 1 Show what will be selected | Missing | `main.js` `tap()`: highlighted only after the tap |
| 2 Actions for the selection | Partial | `showPanel()`: in the side panel, not near the shape |
| 3 Same tool cycle everywhere | Partial | Preview, Done, Cancel, Enter and Esc work. Enter does nothing while drawing |
| 4 Sizes on the model | Partial | `numberField.js`: typed in the panel. `50-8` is ignored without a message |
| 5 Undo and autosave | Partial | Saved after each step, 40 undo steps. No names, and lost on reload |
| 6 Useful errors | Partial | `PLAIN_ERRORS`: only slopes, tight bends and a few others say what would fit |
| 7 Search | Missing | |
| 8 Smart drawing surface | Partial | "Draw on this face" after tapping a face |
| 9 Extrude options | Partial | Add, Cut, Cut through. No slope, no "new part" |
| 10 Match a size | Missing | |
| 11 Change the last step | Missing | |
| 12 Repeat | Present | `pattern.js`: whole parts, and drawn shapes |
| 13 Hollow | Partial | `do_shell`: one opening only |
| 14 Focus, 15 Pictures | Missing | |
| 16 Keep names | Partial | Names are kept in the save file, but can't be changed |
| 17 Loft and sweep | Present | Blend and Path, without guide lines |
| 18 to 23 | Missing | Match face, wrapping, text, variable rounding, patch, shortcuts |

---

## 5. Answers to the gaps

Ranked by how much the answer changes our app.

1. **Why do roundings fail, and can we explain it?** [SOURCED] Causes named by Autodesk: the size is too big for the shape, or the chain of edges is broken ([article][a-fil]). OpenCascade's reference says a rounding can fail when its size does not fit the shape ([reference][occ-fil]). OpenCascade's guide says that roundings of different sizes meeting in a corner can leave a gap ([guide][occ]). A bug report describes a rounding that came out as an invalid shape ([tracker][occ-bad]). My test shows that this happens in our app too.
2. **What did my tests show?** [SOURCED, measured]

   | Test | Result |
   |---|---|
   | Largest rounding, one edge of a box | Found in 0.09 s |
   | Largest rounding, 12 edges of a box | Found in 0.15 s (9.9 mm of 10) |
   | 4 corners of a hollow box with holes | Search took 0.5 s, but it went up to 29.9 mm, far past where the shape breaks |
   | Thickest wall that fits | Found in 0.07 s |
   | Hollow box, 2 mm wall, corner 6.7 mm | Correct |
   | Same box, corner 7 mm | Broken, accepted. The engine's own check does catch it |
   | Same box, corner 20 mm | Broken, 933 mm³ missing, accepted |
   | Round both ends of a 10 mm wide plate by 4.99 mm | Works |
   | The same with exactly 5 mm | Fails |

   These are times on this computer. A tablet will be slower.
3. **How do you pick small things with a finger?** [SOURCED] Onshape: touch and hold, a crosshair appears away from the finger, and you lift when the right thing lights up ([help][o-sel]). This idea is patented, US 10,073,617 ([patent][o-pat]). I could not read the claims, so we should not copy that gesture exactly. Google advises touch areas of at least 48 dp ([guide][g-touch]); our buttons follow that.
4. **How do other apps confirm a change?** [SOURCED] In Shapr3D you tap an empty area to finish ([adaptive UI][s-adapt]). Tinkercad accepts a typed size with Enter or by tapping elsewhere ([scaling][t-scale]). [SOURCED, code] Ours also applies the change when you tap elsewhere. It is a known pattern, but nothing on screen says that it happened.
5. **Which work plane is used?** [SOURCED] Space uses the selection and turns the view. Shift+Space uses it without turning the view ([planes][p-plane]). Tinkercad drops a new work surface on a face, and it turns orange when it is not level ([help][t-wp], [blog][t-wpb]).
6. **What do beginners find hard?** [SOURCED] In 32 interviews, newcomers to 3D printing struggled with complex software, the 3D domain, and matching the result to what they meant. They also avoided planning, which led to false starts ([Hudson 2016][hud16]). Children missed steps in tutorials ([Hudson 2018][hud18]).
7. **Can a failed step show where the problem is?** [SOURCED] Plasticity 26.2 does this in red ([release notes][new]). [SOURCED, measured] We can try each edge alone: 40 edges took 0.5 s. [UNKNOWN] The engine's own fault report told me nothing useful in one test. That test may have been wrong.
8. **Can deleting a face repair the shape?** [SOURCED] OpenCascade can, if the neighbouring faces meet and cover the gap ([guide][occ]). [SOURCED, measured] That part is missing from the engine version we use.
9. **What exactly can the engine's slope tool tilt?** [SOURCED] Flat, cylindrical and cone faces only, it spreads to smooth neighbours, and it must not change which edges exist ([reference][occ-draft]). This explains why slopes next to roundings failed before, and why our new method is needed.
10. **Loft, sweep or patch?** [SOURCED] Loft joins outlines ([loft][p-loft]). Sweep follows a path ([sweep][p-sweep]). Patch closes a hole ([patch][p-patch]).

**Uncertain shortcuts.** The file says uncertain keys are marked (?), but none are. I checked the list instead:

| Keys | Result |
|---|---|
| 1 to 5, G, O, E, C, B, L, Q, H, Alt+H, `.`, Alt+X, Shift+P, Shift+I, Ctrl+R | [SOURCED] Confirmed ([solid][p-solidc], [common][p-common], [selection][p-sel], [isoparam][p-iso], [sketch][p-sketchc], [essentials][p-ess]) |
| QQ | [SOURCED] Q opens Boolean, and Q inside it means Union ([solid commands][p-solidc]) |
| T, L and V while rounding | [SOURCED] Connected edges, stop point, variable point ([fillet][p-fil]) |
| Space, Shift+Space, Pipe, `=`, X | Corrected in section 6 |
| F as search, D, A, GG, RR, R, S, Ctrl+D, Ctrl+G, Alt+Z | [UNKNOWN] Not confirmed |

---

## 6. Corrections to `cad-ux-research.md`

1. [SOURCED] **3.1, "no real sketch constraints":** out of date since 26.2. There are live constraints, Studio only, not saved yet ([release notes][new]).
2. [SOURCED] **Section 8, Space and Shift+Space are swapped.** Space turns the camera, Shift+Space does not ([planes][p-plane]).
3. [SOURCED] **Section 8, B for a pipe:** the manual gives P for Pipe ([solid commands][p-solidc]). It may differ inside a tool.
4. [SOURCED] **3.6, "Tab plus =":** `=` opens the sizes, then Tab lets you type ([dimension][p-dim]).
5. [SOURCED] **Section 8, X:** the manual gives X for deleting objects and Shift+X for deleting faces ([essentials][p-ess]). A forum user got the warning "Can't heal wound" on Delete, and lost the whole object with Backspace ([McNeel forum][mcn]). How the keys behave exactly stays unclear.
6. [SOURCED] **Section 8, Tab:** since 26.1, "lock distances" is on S and "select all types" is on 5 ([migration guide][p-mig]).
7. [SOURCED] **Section 2, point 7, failures are poorly explained:** partly out of date. 26.2 marks some failures in red ([release notes][new]). But "Can't heal wound" ([McNeel forum][mcn]) is a good example of a message a beginner can't use.
8. [SOURCED] **"Uncertain ones are marked (?)":** no mark exists in the file.
9. [INFERRED] **P0 requirement 1 (hover)** only suits a mouse. Tablets need another way.
10. [INFERRED] **P2 lists Loft and Sweep as later work.** We already have both.
11. [UNKNOWN] **3.6, sums such as `50-8` and matching hole sizes:** I found neither in the manual text I could reach. They may still exist, since the file saw them in a video.
12. [UNKNOWN] **3.1, roundings that follow a moved face:** I found no manual text on this.

---

## 7. Inferences

### What each Plasticity feature really solves

[INFERRED] All rows. Confidence: medium, unless noted. The evidence for each feature is in section 3.

| Feature | The real problem | What it assumes you know | What we should do |
|---|---|---|---|
| Selection modes | Edges, faces and parts overlap on screen | Which mode you need | **Simplify:** two modes is enough, and ask when a tap is unclear |
| Tool starts by itself | Too many clicks | That something has started | **Adopt** (done), and say what is happening |
| Boolean target and tool | Which part survives? | The jargon | **Adopt** our wording: "keeps the part you tapped first" |
| Work planes | A screen is flat, the model is not | Thinking in planes | **Automate:** always draw on a face or the ground |
| Round and bevel in one number | One tool instead of two | That minus means bevel | **Avoid:** two clear buttons (done) |
| Fillet order | The engine fails on bad orders | Engine behaviour | **Automate:** try other orders ourselves |
| Match face, isoparam | Reusing shapes instead of numbers | Surfaces | **Simplify** to "same size as this one" |
| G2, Y-blend, tension | Reflections on products | Surface quality | **Leave out:** little use for printed robot parts (high) |
| Many shortcuts | Speed | Hours of practice, and a keyboard | **Avoid** (high) |
| Constraints | Shapes that stay related | Planning ahead | **Leave out** for now |

### Inferences to test

1. **A number beats "try smaller".** [INFERRED]
   - *Evidence:* you reported the slope message as wrong. Plasticity and Fusion users also get stuck on roundings ([Fusion][a-fil]).
   - *Reasoning:* a beginner can't know the limit, but we can calculate it.
   - *Confidence:* high.
   - *Test:* ask three people to round an edge "as much as possible". Count the tries with and without the number.
2. **Applying a change by tapping elsewhere causes unnoticed edits.** [INFERRED]
   - *Evidence:* our code does it, and mode confusion is reported in Plasticity ([Hacker News][hn]).
   - *Reasoning:* a person who only wants to look at another face also applies the change.
   - *Confidence:* medium. Shapr3D uses a similar pattern.
   - *Test:* ask after five minutes: "What has changed since the start?"
3. **"Change the last step" gives most of the benefit of a full history.** [INFERRED]
   - *Evidence:* in the file (3.4, 7:47), grooves came out too deep and several steps were repeated.
   - *Reasoning:* mistakes are usually seen right after the step.
   - *Confidence:* medium.
   - *Test:* note how often people press Undo once and then repeat the same tool.
4. **Beginners search for a goal, not a tool name.** [INFERRED]
   - *Evidence:* your own question about bevel or chamfer when you needed slope.
   - *Reasoning:* you can't search for a word you don't know.
   - *Confidence:* high on the need, medium on whether people will use a search box on a tablet.
   - *Test:* show five pictures and ask "What would you type?" Use the answers as search words.
5. **Wrong taps on edges and faces are a hidden cost on touch.** [INFERRED]
   - *Evidence:* Onshape built a special gesture for it ([help][o-sel]).
   - *Reasoning:* a finger covers the thing it points at.
   - *Confidence:* high.
   - *Test:* ask for ten named edges on the hollow box and count the misses.
6. **Some correct actions look as if nothing happened.** [INFERRED]
   - *Evidence:* the file (3.1, 1:37). In our app, Slope is also missing without a reason when a top face is chosen (code: `showPanel()`).
   - *Reasoning:* a missing button teaches nothing.
   - *Confidence:* medium.
   - *Test:* ask someone to slope a box after tapping its top.
7. **A short guided first part works better than a tour.** [INFERRED]
   - *Evidence:* the tutorial test ([NN/g][nn-tut]), and children missing tutorial steps ([Hudson 2018][hud18]).
   - *Reasoning:* people learn from doing, one step at a time.
   - *Confidence:* medium. Neither study is about adults using CAD.
   - *Test:* the tray test in section 7 of the file.

---

## 8. Recommended changes

[INFERRED] The ranking is my judgement. "Engine" says what I measured or read in the code. Effort: S is small, M is medium, L is large.

| # | Change | Benefit | Effort | Engine |
|---|---|---|---|---|
| 1 | **Never accept a broken shape, and say the largest size that fits**, with a "Use 6.7 mm" button. For rounding, bevel, walls and push | Very high | S to M | Yes, measured. Needs the soundness check added |
| 2 | **Sizes on the model:** tap the number at the arrow and type. Accept `50-8`. Say when an entry isn't understood | High | M | Yes |
| 3 | **Undo with names, and "Change last step"** | High | M | Yes. The earlier shapes are still in memory |
| 4 | **Precise touch:** light up what the finger is on before you let go, and offer "Edge or face?" when it is unclear | High | M | Not needed. Avoid Onshape's patented gesture |
| 5 | **Find a tool by goal:** "lean the walls", "make a tray", "soft corners" | High | S to M | Not needed |
| 6 | **Say what is happening:** a short "Pushed 5 mm" with Undo. Show unavailable tools with the reason | High | S | Not needed |
| 7 | **Slope inside the Height tool** | Medium | S to M | Yes. The engine's own way gives the walls different angles, so use our slope step after the height |
| 8 | **Inset, then push in** (tray, groove) as one tool | Medium | M | Yes, measured on flat square and round faces |
| 9 | **Same size as…** for holes and roundings | Medium | M | Yes for holes. Roundings must be recognised first |
| 10 | **Short first part:** make a tray in five steps, can be skipped | Medium | M | Uses number 8 |
| 11 | **Focus on this part**, with a clear way back | Medium | S | Not needed |
| 12 | **Fully rounded ends** | Low to medium | S | Exactly half fails, just under half works |
| 13 | **Pictures to trace**, sized by two points | Medium | M | Not needed |
| 14 | **Text** to engrave | Medium | M | Yes, but needs a font file |
| 15 | **Repeat a cut around a cylinder** | Low to medium | M | Yes, 12 cuts took 0.2 s |
| 16 | Variable rounding | Low | M | Yes, measured |

**What our engine or app can't do today** [SOURCED, measured or code]
- Delete a face and close the gap: missing from our build.
- Roundings that follow a moved face: not automatic. `unround.js` does it for slopes only.
- Move single faces of any shape: only flat faces and round holes or posts.
- Bend a row of shapes onto any curved surface: not tested. [UNKNOWN]

**Leave out for now** [INFERRED]: constraints, extra-smooth surfaces, zebra display, patches, custom shortcuts, and a full editable history (L).

---

## 9. Still unanswered

- [UNKNOWN] How real beginners do with **our** app. Nobody has been watched yet. This matters more than anything else here.
- [UNKNOWN] How often a finger picks the wrong edge or face on your tablet.
- [UNKNOWN] How long the "largest size" search takes on your tablet.
- [UNKNOWN] What Onshape's patent exactly forbids. That needs the full claims, and a lawyer if it matters.
- [UNKNOWN] What Plasticity says when a rounding fails.
- [UNKNOWN] Whether Plasticity keeps its undo list after closing, and how many steps it holds.
- [UNKNOWN] Details inside the pages I could only read as excerpts, above all the studies of beginners.
- [UNKNOWN] A fair comparison of Parasolid and OpenCascade. I found opinions, no measurements.

[new]: https://doc.plasticity.xyz/whats-new
[hn]: https://news.ycombinator.com/item?id=41519784
[pref]: https://doc.plasticity.xyz/plasticity-essentials/preferences
[faq]: https://www.plasticity.xyz/faq
[plast]: https://www.plasticity.xyz/
[p-sel]: https://doc.plasticity.xyz/plasticity-essentials/plasticity-interface/selection-mode
[p-selobj]: https://doc.plasticity.xyz/plasticity-essentials/selecting-objects
[p-mig]: https://doc.plasticity.xyz/migration-26.1
[p-obj]: https://doc.plasticity.xyz/plasticity-essentials/object-types
[p-plane]: https://doc.plasticity.xyz/plasticity-essentials/plasticity-interface/construction-plane
[p-ess]: https://doc.plasticity.xyz/all-commands/plasticity-essentials
[p-solid]: https://doc.plasticity.xyz/solid
[p-solidc]: https://doc.plasticity.xyz/all-commands/solid-commands
[p-common]: https://doc.plasticity.xyz/all-commands/common-commands
[p-sketchc]: https://doc.plasticity.xyz/all-commands/sketch-commands
[p-dim]: https://doc.plasticity.xyz/common/dimension
[p-fil]: https://doc.plasticity.xyz/solid/fillet-shell
[p-order]: https://doc.plasticity.xyz/cad-essentials/fillet-order-of-operations
[p-draft]: https://doc.plasticity.xyz/solid/draft-face
[p-hollow]: https://doc.plasticity.xyz/solid/hollow
[p-bool]: https://doc.plasticity.xyz/solid/boolean
[p-loft]: https://doc.plasticity.xyz/solid/loft
[p-sweep]: https://doc.plasticity.xyz/solid/sweep
[p-patch]: https://doc.plasticity.xyz/solid/patch
[p-iso]: https://doc.plasticity.xyz/solid/isoparam
[p-imp]: https://doc.plasticity.xyz/solid/imprint
[p-match]: https://doc.plasticity.xyz/solid/match-face
[p-cont]: https://doc.plasticity.xyz/cad-essentials/continuity-curve-and-surface
[s-adapt]: https://support.shapr3d.com/hc/en-us/articles/7873882619548-Adaptive-user-interface
[s-undo]: https://discourse.shapr3d.com/t/better-undo-functionality/41698
[o-sel]: https://cad.onshape.com/help/Content/selection.htm
[o-pat]: https://patents.google.com/patent/US10073617
[g-touch]: https://support.google.com/accessibility/android/answer/7101858
[t-scale]: https://www.tinkercad.com/help-center/scaling-shapes
[t-wp]: https://www.tinkercad.com/help-center/workplane-tool
[t-wpb]: https://www.tinkercad.com/blog/tinkertip-add-a-workplane
[3dnst]: https://dl.acm.org/doi/fullHtml/10.1145/3459990.3460717
[hud16]: https://hci.cs.sfu.ca/HudsonCHI16.pdf
[hud18]: https://www.research.autodesk.com/publications/investigating-how-online-help-and-learning-resources-support-childrens-use-of-3d-design-software/
[nn-tut]: https://www.nngroup.com/articles/mobile-tutorials/
[a-fil]: https://www.autodesk.com/support/technical/article/caas/sfdcarticles/sfdcarticles/Error-The-fillet-chamfer-could-not-be-created-at-the-requested-size.html
[occ]: https://github.com/Open-Cascade-SAS/OCCT/blob/master/dox/user_guides/modeling_algos/modeling_algos.md
[occ-fil]: https://dev.opencascade.org/doc/refman/html/class_b_rep_fillet_a_p_i___make_fillet.html
[occ-bad]: https://tracker.dev.opencascade.org/view.php?id=21595
[occ-draft]: https://dev.opencascade.org/doc/refman/html/class_b_rep_offset_a_p_i___draft_angle.html
[vdm]: https://arxiv.org/pdf/2301.02999
[moi]: https://moi3d.com/forum/lmessages.php?webtag=MOI&msg=11209.4
[mcn]: https://discourse.mcneel.com/t/plasticity-new-software/152284/247
