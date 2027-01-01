// main.js (modelling page) — connects taps, tools, the 3D picture and the CAD worker.
//
// The way of working follows Chili3D and Plasticity: choose something, drag its arrow,
// see the result right away, and press Done (or simply tap the next thing).

import '../style.css';
import { cardOf, materialOf, USUAL } from '../parts/materials.js';
import { PartList } from './partList.js';
import { showSteps } from './stepList.js';
import { BoxSelect } from './boxSelect.js';
import { keepView, takeView } from './viewMemory.js';
import { setupTabs } from '../ui/tabs.js';
import { MaterialPicker } from '../ui/materialPicker.js';
import { attachTool } from './attachTool.js';
import { lidTool, openingAt } from './lid.js';
import { Ranges, RANGES, sized, upTo, weightText, workIn } from './range.js';
import { magnetTool, wayToCoil } from './magnetTool.js';
import { PARTS, partOf, SIZED_CHOICES, sizedKind, sizeOf } from '../library/catalogue.js';
import { spotOf, wayOf } from '../library/place.js';
import { weightOf } from '../library/facts.js';
import { fitsOn } from '../library/fits.js';
import { otherKinds } from '../library/magnetics.js';
import { ModelScene } from './modelScene.js';
import { ModelLink } from './modelLink.js';
import { MOUSE } from 'three';
import { Handles } from './handles.js';
import { SketchPad } from './sketchPad.js';
import { ToolPanel } from './toolPanel.js';
import { LiveMirror } from './liveMirror.js';
import { belongs, keepPicture, openProject, whenAnother } from '../projects/projects.js';
import { forgetPart, keepPart, loadActuators, loadModel, loadRecord, saveModel, saveRecord } from './storage.js';
import { loadSettings } from '../machine/store.js';
import { recordOf } from '../machine/record.js';
import { add, dot, flatFrame } from './vec.js';
import { DRAW_NOTES, outlineInputs, pointInputs, SHAPES, shapeInputs } from './drawPanel.js';
import { drawingSizes } from './dimensions.js';
import { SizeLabels } from './sizeLabels.js';
import { align } from './align.js';
import { Bar } from './bar.js';
import { ViewCube } from './viewCube.js';
import { Keys } from './keys.js';
import { ToolFinder } from './toolFinder.js';
import { intoTeeth } from './teeth.js';
import { StrengthTest } from './strengthTest.js';
import { actuatorSpec, keptSpecs, learn, specOf } from '../library/own.js';
import { belongsTo, saveTool } from './actuatorTools.js';
import { kitMotor } from './actuatorKits.js';
import { kitTool, numbersOf } from './kitTool.js';
import { motorTool } from './ownTools.js';
import { inWords, measureTool } from './measureTool.js';
import { RealPanel } from './realPanel.js';
import { electronicsFor, placeElectronics } from './electronics.js';
import { bottomOf, carriersOf, ridersOf, wholes, withRiders } from './riders.js';
import { againstTool, placeTool, roomTool, sizeTool } from './realTools.js';
import { holesTool } from './holesTool.js';
import { alikeEdges } from './alike.js';
import { drawingGrips, partSizes, resizeTool } from './sizeTool.js';
import * as tools from './tools.js';
import { setupChoice } from '../ui/choice.js';
import { saveFile } from '../ui/saveFile.js';
import { FirstSteps } from '../ui/firstSteps.js';
import { putIcons } from '../ui/icons.js';
import { keepOffline } from '../ui/keepOffline.js';

const el = (id) => document.getElementById(id);
const GROUND = flatFrame([0, 0, 0], [0, 0, 1]);
const TAP = 8; // px a finger may slide and still be a tap
const CATCH = 7; // px: this close to lined up, a dragged part catches
const TURN = 5; // degrees, while dragging a ring
const HINTS = {
  faces: 'Tap a face to push or pull it, or an edge to round it. Tap a face twice for the whole part.',
  parts: 'Tap more parts to add them. Tap next to them when you are ready.',
  empty: 'Nothing here yet. Add a box, a cylinder or a drawing.',
};

putIcons();
const scene = new ModelScene(el('view'));
const link = new ModelLink();
let snap = 1;            // mm, see showRange()
let ranges = new Ranges(localStorage.getItem('fabricator-range')); // what you worked in last time
let pick = 'faces';      // or 'parts', while several whole parts are being chosen
let choice = null;       // see ModelScene.showChoice
let tool = null;         // the open tool, see tools.js
let drawingOn = null;    // { frame, part, size, plan, layers } while drawing, see startDrawing
let live = null;          // the live mirror, see liveMirror.js
let strength = null;     // the strength test, see strengthTest.js
let working = false;     // a step is being done
let changing = null;     // the finished step that is open again, see changeLast()

/** Tools that did a step, by the id of that step: enough to open it again. */
const finished = new Map(); // id → { tool, choice, mirror }
const firstSteps = new FirstSteps('model', [
  { when: 'look', text: 'Drag next to the box to look around it. Zoom with two fingers or the mouse wheel.' },
  { when: 'face', text: 'Tap the top of the box.' },
  { when: 'push', text: 'Drag the arrow up. The box grows. Then tap next to it.' },
  { when: 'edge', text: 'Now tap an edge and drag its arrow. It gets round. Then tap next to it.' },
  { when: 'undo', text: 'Press the undo arrow at the top right. Nothing you do here is final.' },
], 'That is how everything works here: tap something, then change it. “What do you want to make?” finds every tool.');
let lastStep = null;        // { name, id } of the step that Undo would take back

const picture = (id) => scene.parts.get(id)?.picture; // with the material of the part, see ModelScene.setParts
const chosenFace = () => picture(choice?.part)?.faces.find((f) => f.id === choice.face);
/** The opening that "Close it" would close: you tapped its rim, the face around it, or its bottom. */
const openingHere = () => (choice?.parts ? null : openingAt(picture(choice?.part), choice ?? {}));
/** The hole or post whose rim is chosen. */
const roundAtRim = () => (choice?.edges?.length === 1
  ? picture(choice.part).faces.find((f) => f.rims?.includes(choice.edges[0])) : undefined);
/**
 * Does a change count at once? WHY: everything can be undone, so nobody has to say "Done" to it.
 * The tool stays open with its numbers until you do something else, and that finishes it.
 */
let atOnce = localStorage.getItem('fabricator-ask') !== '1';
/** Not for those that only look, wait for a tap, or make something that needs a name first. */
const plain = () => atOnce && Boolean(tool) && !(tool.passive || tool.saves || tool.kit || tool.makes || tool.withPart || tool.wantsSide);
const counts = () => plain() && Boolean(tool.step());
/** Is a tool really in use? One that only offers itself doesn't count, see "idle" in tools.js. */
const busy = () => Boolean(tool) && !(tool.idle && !tool.step());
const bar = new Bar();
const allParts = () => [...scene.parts.keys()];
/** The chosen parts, if all of them are real ones from the library. Else null. */
const realOnes = () => (choice?.parts?.every((id) => scene.isReal(id)) ? choice.parts : null);
/** The saved actuator that is chosen: { act, name, copy, … }, see modeler.js. Or null. */
const chosenActuator = () => {
  const { of } = scene.parts.get(choice?.parts?.[0]) ?? {};
  return of && choice.parts.every((id) => scene.parts.get(id).of?.copy === of.copy) ? of : null;
};
const isOpen = () => [...scene.parts.values()].some((p) => p.was); // is an actuator being changed?
/** The live mirror. A step that is changed keeps the mirror it was made with. */
const mirrorNow = () => (changing ? changing.mirror : live.plane);
const round = (mm) => Math.round(Math.round(mm / snap) * snap * 1000) / 1000;

// ---- Tools ------------------------------------------------------------------------

const panel = new ToolPanel({ onChange: (key, value) => changeTool({ [key]: value }, key), snap: () => snap });
const handles = new Handles(scene, (spot, e) => { if (!working && !drawingOn) tap(spot, e.pointerType, e.shiftKey); }, ({ grip }) => {
  // It may have grown out of the picture. Not while dragging: then the square would run away from the finger
  const box = grip && !drawingOn && tool && scene.previewBox();
  if (!box) return;
  tool.fit = true; // the last shape may still be on its way
  scene.keepInView([{ min: box.min.toArray(), max: box.max.toArray() }]);
});
const labels = new SizeLabels(scene, handles, {
  snap: () => snap,
  onChange: (size, value) => {
    if (drawingOn) return changeDrawing(size.set(value));
    changeTool(size.set(value), null);
    panel.refresh(tool);
  },
  onDone: () => (tool?.quick && tool.step() ? finishTool() : true),
});

/** The sizes that stand on the model right now. */
function showSizes() {
  const one = choice?.parts?.length === 1 && !busy() ? choice.parts[0] : null;
  if (drawingOn) showDrawingGrips();
  if (strength.active) labels.show([]);
  else if (drawingOn) labels.show(pad.newest ? drawingSizes(drawingOn.frame, () => pad.newest ?? { kind: 'outline', points: [[0, 0]] }) : []);
  else if (one !== null && scene.isWhole(one)) labels.show([]); // you can't change its size
  else if (one !== null) {
    labels.show(partSizes(one, picture(one), mirrorNow, openTool), allParts().filter((id) => id !== one).map(picture));
  } else labels.show(choice?.parts && !busy() ? [] : tool?.sizes?.() ?? []);
}

function fail(message, fits) {
  panel.fail(message, fits);
  labels.fail(message);
}

function openTool(next) {
  if (next !== changing?.tool) changing = null;
  tool = next;
  scene.ignored = tool?.useSpot && tool.part !== null ? wholes(scene.parts, [tool.part]) : null;
  panel.show(tool);
  fail(null);
  scene.highlight.visible = !tool?.hidesChoice;
  if (tool) document.querySelector('.panel').scrollTop = 0;
  showArrows();
  tryTool();
  showPanel();
}

/** Squares on the shape that was just drawn, unless the next tap means a new point. */
function showDrawingGrips() {
  const shape = pad.newest;
  const can = shape && !pad.draft && !['outline', 'path'].includes(pad.tool);
  handles.show(can ? drawingGrips(drawingOn.frame, () => shape).map((grip) => ({ ...grip, onDrag: (mm) => { if (pad.newest === shape) changeDrawing(grip.onDrag(round(mm))); } })) : []);
}

function showArrows() {
  handles.show((tool?.arrows?.() ?? []).map((arrow) => ({
    ...arrow,
    // A ring that is only tapped: a quarter turn
    onTap: arrow.ring && (() => { changeTool(arrow.onDrag(arrow.value() + 90), null); panel.refresh(tool); }),
    onDrag: (moved, axes) => {
      if (arrow.ring) moved = Math.round(moved / TURN) * TURN;
      const values = tool.catches ? caught(arrow, moved, axes)
        : arrow.slide ? arrow.onDrag(moved, CATCH * scene.mmPerPixel(arrow.at())) : arrow.onDrag(arrow.ring ? moved : round(moved));
      const rebuild = 'mode' in values && values.mode !== tool.values.mode;
      changeTool(values, rebuild ? 'mode' : null);
      panel.refresh(tool);
    },
  })));
}

/** Every coil in the model, see wayToCoil(). */
const coilsHere = () => [...scene.parts.values()].map((p) => p.picture).filter((p) => p.real && partOf(p.real)?.coil).map(({ real, place }) => {
  const { coil, round } = partOf(real);
  return { at: add(place.at, place.z, coil.length / 2), axis: place.z, across: coil.outside ?? round?.d ?? coil.wide };
});

/** For dragging a gear or a rack: itself, and the others with teeth. Or null. */
function toothedOnes(ids) {
  const of = (id) => { const { real, place } = scene.parts.get(id).picture; const card = real && partOf(real); return card?.gear || card?.rack ? { card, place } : null; };
  const mine = ids.length === 1 && of(ids[0]);
  const others = mine ? [...scene.parts.keys()].filter((id) => !ids.includes(id) && scene.shows(id)).map(of).filter(Boolean) : [];
  return others.length ? { mine, others } : null;
}

/** Where a dragged part goes: on the grid, or lined up with another part if that is close. */
function caught(arrow, moved, axes = ['xyz'.indexOf(arrow.color)]) {
  const goal = arrow.slide ? moved : ['x', 'y', 'z'].map((k) => (k === arrow.color ? moved : tool.values[k]));
  const { box, others } = tool.catches;
  const { toothed } = tool.catches;
  tool.spin = null;
  const teeth = toothed && intoTeeth(toothed.mine, toothed.others, goal.map((v, i) => (axes.includes(i) ? round(v) : v)), axes);
  if (teeth) { Object.assign(tool, { line: teeth.line, spin: teeth.spin }); return teeth.at; }
  const lined = align(box, goal, axes, others, CATCH * scene.mmPerPixel(arrow.at()));
  tool.line = lined.lines.length ? lined.lines : null;
  const [x, y, z] = goal.map((v, i) => (axes.includes(i) ? lined.at[i] ?? round(v) : v));
  return { x, y, z };
}

/** key: which input changed, or null if an arrow did. */
function changeTool(values, key) {
  const wasBusy = busy();
  tool.used = true;
  Object.assign(tool.values, values);
  if (tool.catches && !handles.dragging) tool.line = tool.spin = null; // typed, so no longer lined up
  tool.changed?.(key);
  if (key) panel.refresh(tool, key); // one number can change another
  // Some choices change which numbers belong to the tool.
  if (tool.choices?.some((c) => c.key === key) || tool.fields.some((f) => f.options && f.key === key)) {
    panel.show(tool);
    showArrows();
    showSizes();
  } else if (tool.spec !== undefined) panel.showResult(tool); // what a motor can do changes with every number
  if (choice?.face !== undefined && tool.distance !== undefined) moveHighlight();
  if (busy() !== wasBusy) showPanel(); // it was only an offer until now
  scene.redraw();
  showGuides();
  tryTool();
}

/** Blue helpers: the mirror of the open tool or else the live one, and a line to spin around. */
function showGuides() {
  if (strength.active) {
    scene.showMirror(null);
    return;
  }
  scene.showMirror(tool?.plane !== undefined || tool?.useFace ? tool.plane : mirrorNow());
  const { frame, plan } = drawingOn ?? {};
  const upright = plan === 'spin' && [-sized(150), sized(150)].map((v) => add(frame.origin, frame.y, v));
  scene.showLine(tool?.line ?? upright ?? null);
}

/** The chosen face moves along at once; the exact shape follows when it is ready. */
function moveHighlight() {
  const face = chosenFace();
  if (face?.kind === 'flat') scene.highlight.position.set(...face.normal.map((v) => v * tool.distance));
}

async function tryTool() {
  const mine = tool;
  const step = live.apply(tool?.step() ?? null, mirrorNow());
  setReady((step !== null && !tool?.kit) || Boolean(tool?.passive || (tool?.saves && !tool.wrong)));
  link.dropPreviews();
  if (!step) {
    fail(null);
    scene.clearPreview();
    return;
  }
  try {
    const result = await link.preview(step);
    if (!result || tool !== mine || working || tool.step() === null) return;
    scene.showPreview(result);
    setReady(true);
    if (atOnce) showNumbers(result.pictures);
    scene.keepInView(result.pictures, !tool.fit, Boolean(tool.fit && tool.again));
    tool.fit = false; // only once: later it would pull the picture away from your finger
    fail(null);
  } catch (error) {
    if (tool !== mine) return;
    scene.clearPreview();
    setReady(false);
    fail(error.message, error.fits);
  }
}

function setReady(can) {
  const ready = can && tool?.ready !== false; // some tools still work something out
  el('done').disabled = !ready;
  el('undo').disabled = !lastStep && !tool?.step();
  if (counts()) el('redo').disabled = true; // as after any change
  for (const same of document.querySelectorAll('[data-press="done"]')) same.disabled = !ready;
}

/** Does what the open tool shows. Returns false if that wasn't possible. */
async function finishTool() {
  if (working) return false;
  if (tool?.makes) return finishMotor();
  if (tool?.saves) return finishActuator();
  if (tool?.kit) return finishKit();
  const step = live.apply(tool?.step(), mirrorNow());
  if (!step) {
    choose(tool?.passive || tool?.idle ? null : choice);
    return true;
  }
  const { part, face, again, spec, replaces, values: { old } } = tool;
  const id = ++stepId;
  finished.set(id, { tool, choice, mirror: mirrorNow() });
  const onEdges = Boolean(choice?.edges);
  const whole = Boolean(choice?.parts);
  if (!await change('commit', { step, id }, fail)) return false;
  if (spec) keepMotor(spec, old === 'replace' ? replaces : null);
  if (onEdges || step.type === 'push') firstSteps.did(onEdges ? 'edge' : 'push');
  if ((face || again) && whole && picture(part)) choose({ parts: [part] }); // on with the next size
  return true;
}

/** Something else comes now: first do what is open. Without "Done", what can't be done is left out, or it would be in the way. */
async function settle() {
  if (working) return false;
  if (!tool?.step() || await finishTool()) return true;
  if (!counts()) return false;
  const why = el('tool-error').textContent;
  await cancelTool();
  flash(`Left out: ${why}`);
  return true;
}

async function cancelTool() {
  finder.forget();
  flash(null);
  link.dropPreviews();
  scene.clearPreview();
  const again = changing !== null; // cancelling a change brings the old step back
  choose(busy() && !tool.idle && !again ? choice : null); // back to what the tool was for
  if (again) await change('redo');
}

/** Escape: nothing is chosen any more. What you changed stays; a tool you didn't use yet leaves nothing behind. */
async function escape() {
  if (!counts() || !tool.used) return cancelTool();
  if (await settle()) choose(null);
}

/** A new motor: first into "My own", then it is put somewhere like any other part. */
function finishMotor() {
  const { spec, values: { old }, replaces } = tool;
  if (!spec) return false;
  keepMotor(spec, old === 'replace' ? replaces : null);
  const spot = goesTo;
  goesTo = null;
  putPart(spec.id, spot);
  return true;
}
async function keepMotor(spec, instead) {
  if (!await keepPart(spec, instead)) flash('This device could not keep it in the list. It stays in this model.');
}

/** "Save as actuator": its recipe, then its parts in the model become one, then the library. */
async function finishActuator() {
  const { ids, was, replaces, values: { name, out } } = tool;
  if (!ids.length) return false;
  try {
    // place: the same middle as before, so that the others fit too
    const { spec, keys, place } = await link.ask('make', { parts: ids, name, place: was?.place, chosen: out, joins: loadSettings().joins, picture: scene.portrait(ids) });
    await know([spec]);
    if (!await change('commit', { step: { type: 'group', parts: ids, keys, real: spec.id, place, follow: replaces === spec.id ? null : replaces }, id: ++stepId }, fail)) return false;
    scene.focusOn(null);
    await keepMotor(spec, replaces);
    choose({ parts: ids });
    flash(`“${spec.name}” is saved. Find it under “Real part”, “My own”.`);
    return true;
  } catch (error) {
    fail(error.message);
    return false;
  }
}

/** Builds what "Make an actuator" asks for. It isn't in the model yet, only known by its id. */
async function buildKit(values) {
  const made = await link.ask('kit', { values, own: specOf(values.motor) ? [specOf(values.motor)] : [] });
  learn([made.spec]);
  return made;
}
function openKit(values, change = null) {
  const short = (card) => ({ 'motor-micro': 'Micro DC', 'motor-37': '37 mm DC', 'stepper-28': 'Small stepper' }[card.id] ?? card.name.replace('Stepper motor ', ''));
  const motors = [...PARTS, ...keptSpecs().filter((s) => s.form).map((s) => partOf(s.id))].filter(kitMotor).map((card) => [card.id, short(card)]);
  if (values.motor && !motors.some(([id]) => id === values.motor) && partOf(values.motor)) motors.push([values.motor, short(partOf(values.motor))]);
  openTool(kitTool({ motors, values, change, taken: takenNames(), free: place(80), build: buildKit, tell: () => {
    if (!tool?.kit) return;
    panel.showResult(tool);
    if (tool.wrong) flash(tool.result); // on a phone the panel may be scrolled down
    tryTool();
  } }));
}
/** Its name and picture, then into "My own". A new one is then put somewhere, like any other part. */
async function finishKit() {
  const { built, ready, change: old, values: { name, old: how } } = tool;
  if (!ready || el('done').disabled) return false;
  const { spec: seen } = built;
  const instead = old && how === 'replace' ? old.act : null;
  const box = !instead && scene.previewBox();
  const spec = actuatorSpec({ ...seen, name, picture: box ? scene.portrait([], box) : undefined });
  await know([spec]);
  if (instead && old.count) {
    if (spec.id !== instead && !await change('commit', { step: tool.step(spec.id), id: ++stepId }, fail)) return false;
    const [{ copy }] = [...scene.parts.values()].filter((p) => p.of?.act === spec.id).map((p) => p.of);
    const chosen = allParts().filter((id) => scene.parts.get(id).of?.copy === copy);
    const pictured = { ...spec, picture: scene.portrait(chosen) };
    learn([pictured]);
    choose({ parts: chosen });
    keepMotor(pictured, instead);
    flash(`“${spec.name}” is changed.`);
    return true;
  }
  if (seen.id !== spec.id) scene.clearPreview();
  keepMotor(spec, instead);
  const spot = goesTo;
  goesTo = null;
  putPart(spec.id, spot);
  return true;
}
/** "Change it" for one that was made with numbers. */
function remake(act) {
  const copies = new Set([...scene.parts.values()].filter((p) => p.of?.act === act).map((p) => p.of.copy));
  openKit(numbersOf(act), { act, name: specOf(act).name, count: copies.size });
}

/** Recipes of own parts, for this page and for the modeler behind it. */
async function know(specs, guess = false) {
  if (!specs.length) return;
  learn(specs, guess);
  await link.ask('learn', { own: specs });
}

/** A model from another device can have actuators that this one never saw. All their parts are there, so make the recipe again. */
async function knowOthers() {
  const unknown = [...scene.parts.values()].filter((p) => p.of && !specOf(p.of.act)).map(({ of }) => of);
  for (const act of new Set(unknown.map((of) => of.act))) {
    const { copy, place, name } = unknown.filter((of) => of.act === act).sort((a, b) => a.name.length - b.name.length)[0]; // "Hip", not "Hip 2"
    const ids = allParts().filter((id) => scene.parts.get(id).of?.copy === copy);
    const { spec } = await link.ask('make', { parts: ids, name, place });
    await know([{ ...spec, id: act }], true);
  }
}

/** "Change it" for a saved actuator: its parts are free again, and nothing else is in the way. */
async function openActuator({ copy, name }) {
  const ids = allParts().filter((id) => scene.parts.get(id).of?.copy === copy);
  if (!await change('commit', { step: { type: 'loosen', copy }, id: ++stepId })) return;
  choose(null);
  if (scene.parts.size > ids.length) { scene.focusOn(ids); scene.glideTo('corner'); }
  showPanel();
  flash(`“${name}” is open: change, add or delete parts. Then press “Save actuator”.`, true);
}

let stepId = 0;
let touched = null; // the point of the chosen face that was tapped, in mm

/**
 * Open the last step again with its numbers. WHY this is safe: undo brings back the very same
 * shapes, so everything the tool remembers about them is still true.
 */
async function changeLast() {
  if (!await settle()) return;
  const before = finished.get(lastStep?.id);
  if (!before || !await change('undo')) return;
  changing = before;
  choice = before.choice;
  scene.showChoice(choice);
  openTool(before.tool);
  moveHighlight();
  el('tool-title').textContent = `Change: ${before.tool.title}`;
}

/** Everything that changes the model comes through here. */
async function change(what, extra, onError = say) {
  if (working) return false;
  working = true;
  link.dropPreviews();
  document.body.classList.add('working');
  try {
    const undone = lastStep;
    const [before, range] = [new Set(allParts()), ranges.of(chosenIds())];
    receive(await link.ask(what, extra), () => ranges.keep(before, allParts(), range));
    say(null);
    if (what === 'undo') firstSteps.did('undo');
    if (what === 'undo') flash(`Undone: ${undone?.name}`);
    else if (lastStep) flash(lastStep.name);
    save();
    return true;
  } catch (error) {
    scene.clearPreview();
    onError(error.message, error.fits);
    return false;
  } finally {
    working = false;
    document.body.classList.remove('working');
  }
}

/** ready(): the parts are there, but nothing is chosen yet. */
function receive({ parts, select, undo, redo, steps }, ready) {
  const wasOpen = isOpen();
  scene.setParts(parts);
  ready?.();
  if (wasOpen && !isOpen()) scene.focusOn(null); // the opened actuator is closed again: show everything
  if (scene.focus && select?.parts) scene.focusOn([...new Set([...scene.focus, ...select.parts])]); // or new parts would be invisible
  lastStep = undo || null;
  showSteps(el('step-list'), steps, (by) => { openTool(null); change('go', { by }); });
  for (const [id, step] of [['undo', undo], ['redo', redo]]) {
    el(id).disabled = !step;
    el(id).title = `${id === 'undo' ? 'Undo' : 'Redo'}${step ? `: ${step.name}` : ''}`;
    el(id).setAttribute('aria-label', el(id).title);
  }
  pick = 'faces';
  // Nothing new to choose? Then what you had stays chosen, if it is still there.
  choose(select ?? (stillThere(choice) ? choice : null));
}

function stillThere(what) {
  if (what?.parts) return what.parts.every((id) => scene.parts.has(id));
  const shape = picture(what?.part);
  if (!shape) return false;
  if (what.edges) return what.edges.every((id) => shape.edges.some((e) => e.id === id));
  return shape.faces.some((f) => f.id === what.face);
}

let picturing = 0; // a small picture for the start page, when you pause for a moment
async function save() {
  try {
    const text = await link.ask('save', { ranges: ranges.toJSON(allParts()) });
    if (!belongs()) return; // another tab opened another machine: this page loads again
    await saveModel(text);
    await saveRecord(recordOf([...scene.parts].map(([id, { name, of, holds, material, picture: p }]) => ({ ...p, id, name, of, holds, material }))));
    clearTimeout(picturing);
    picturing = setTimeout(() => keepPicture(scene.drawNow()), 1500);
  } catch (error) {
    say(`Not saved on this device: ${error.message}`);
  }
}

// ---- Choosing -----------------------------------------------------------------------

/** point: where it was tapped, if it was. */
function choose(next, point = null) {
  touched = point;
  tapped = null;
  el('other-choice').hidden = true;
  choice = next?.parts ? { parts: wholes(scene.parts, next.parts) } : next;
  if (!choice) pick = 'faces';
  if (stuff.open && choice?.part !== undefined) choice = { parts: [choice.part] }; // a material is for the whole part
  showRange();
  scene.showChoice(choice);
  const face = chosenFace();
  if (face) firstSteps.did('face');
  if (stuff.open) { openTool(null); showStuff(); } else if (face && face.kind !== 'other') openTool(tools.pushTool(choice.part, face, picture(choice.part), mirrorNow));
  else if (choice?.edges) openTool(tools.edgeTool(choice.part, choice.edges, picture(choice.part)));
  else if (choice?.parts) {
    const { parts } = choice;
    const along = ridersOf(scene.parts, parts);
    openTool(withRiders(tools.moveTool([...parts], scene.bounds(parts), false, otherBoxes([...parts, ...along]), true, toothedOnes(parts)), along));
  } else openTool(null);
  finder.chosen();
}

const middleOf = ({ min, max }) => min.map((v, i) => (v + max[i]) / 2);
const otherBoxes = (parts) => allParts().filter((id) => !parts.includes(id) && scene.shows(id)).map(picture);

/** A finger is not exact. If the tap could also mean something else, offer that. */
function offerOther(other, instead) {
  if (!other || (choice?.edges?.length ?? 1) > 1 || !choice) return;
  const button = el('other-choice');
  button.textContent = other.face === undefined ? 'Edge instead' : 'Face instead';
  button.hidden = false;
  button.onclick = () => {
    choose(other.face === undefined ? { part: other.part, edges: [other.edge] } : other);
    offerOther(instead, other);
  };
}

/** Measuring: the first two taps choose, the third starts again. */
async function measureTap(hit) {
  const mine = tool;
  if (!hit) return;
  if (tool.picks.length === 2) tool.picks = [];
  tool.picks.push(tool.values.what === 'parts' ? { part: hit.part } : hit);
  const { picks } = tool;
  scene.showChoices(picks.map(({ part, face, edge }) => {
    if (face !== undefined) return { part, face };
    return edge === undefined ? { parts: [part] } : { part, edges: [edge] };
  }));
  Object.assign(tool, { result: 'Now tap the second thing.', line: null });
  if (picks.length === 2) {
    const [a, b] = picks;
    try {
      const found = await link.ask('measure', { a, b });
      if (tool !== mine || tool.picks !== picks) return;
      tool.result = inWords(found, a, b, picture(a.part), picture(b.part));
      if (found.distance > 0.01) tool.line = [found.from, found.to];
    } catch (error) {
      tool.result = error.message;
    }
  }
  if (tool !== mine) return;
  panel.showResult(tool);
  showGuides();
}

/** "Put against": first the side of the part that should touch. */
function sideTap(hit) {
  if (!hit) return;
  if (hit.part !== tool.part) return fail('Tap the part that you want to move.');
  startAgainst(hit.part, picture(hit.part).faces.find((f) => f.id === hit.face));
}

function startAgainst(part, face, point = null) {
  const next = againstTool(part, scene.parts.get(part).name, face, picture(part), ridersOf(scene.parts, [part]), point);
  if (!next) return flash('Use a flat side, a round hole or a post.');
  openTool(next);
  flash('Now tap where it goes.', true);
}

/** What an open "Attach" is about, in colour. */
function showAttached() {
  scene.showChoices([{ parts: [...tool.items, tool.values.to].filter((id) => id !== null) }]);
}

/** Putting a real part on something: the tap says where. */
function placeTap(spot) {
  if (tool.along?.includes(spot?.part)) return flash('That sits on the part you are moving. Tap something else, or move the other part instead.');
  if (spot) spot.whole = Boolean(scene.parts.get(spot.part)?.of);
  // It sits on something already, and you tap next to everything: then it is fine there
  if (counts() && tool.goal && tool.host !== null && spot?.part === null) return settle();
  if (!spot || !tool.useSpot(spot, snap)) return;
  tool.used = true;
  flash(null);
  scene.showTouched(null);
  panel.show(tool);
  showArrows();
  tool.fit = true;
  tryTool();
}

/** Join, cut or overlap: this tap says with what. */
async function partTap(hit) {
  if (!hit || hit.part === tool.part) return;
  flash(null);
  await change('commit', { step: tool.withPart(hit.part) }, fail);
}

/** Holes: another tap on the same face is another hole. Returns false if the tap meant something else. */
function holeTap(spot, pointerType) {
  const found = scene.spotAt(spot, pointerType);
  if (found?.face.id !== tool.face || found.picture !== picture(tool.part)) return false;
  tool.used = true;
  tool.useTap(found.hit.point, 14 * scene.mmPerPixel(found.hit.point));
  panel.show(tool);
  showArrows();
  showSizes();
  tryTool();
  return true;
}

/** more: the tap adds to what is chosen (Shift on a keyboard). */
/** given: the part that was tapped in the list, not on the picture: { part }. */
async function tap(spot, pointerType, more = false, given = null) {
  if (strength.active) return strength.tap(spot, pointerType);
  const under = () => given ?? scene.hit(spot, pointerType, true);
  if (stuff.open) return stuffTap(scene.hit(spot, pointerType, true), more);
  if (tool?.saves) {
    const hit = under();
    if (!hit) return;
    tool.toggle(hit.part);
    scene.showChoices([{ parts: tool.ids }]);
    panel.show(tool);
    setReady(!tool.wrong);
    return;
  }
  if (tool?.wantsPart) {
    const hit = under();
    if (!hit) return settle();
    tool.take(hit.part);
    tool.used = true;
    flash(null);
    showAttached();
    panel.show(tool);
    return tryTool();
  }
  if (tool?.useSpot) return placeTap(scene.spotAt(spot, pointerType));
  if (tool?.wantsSide) return sideTap(scene.hit(spot, pointerType, true));
  if (tool?.useTap && holeTap(spot, pointerType)) return;
  if (tool?.picks) return measureTap(scene.hit(spot, pointerType, tool.values.what === 'parts'));
  if (tool?.withPart) return partTap(under());
  if (given) return chooseFromList(given.part, more);
  // While placing a mirror, a tap on a flat face puts the mirror there.
  if (tool?.useFace) {
    const { part, face: id } = scene.hit(spot, pointerType, true) ?? {};
    const face = picture(part)?.faces.find((f) => f.id === id);
    if (face?.kind !== 'flat') return;
    tool.useFace(face);
    panel.show(tool);
    showGuides();
    tryTool();
    return;
  }
  if (more && choice?.parts) pick = 'parts';
  if (more && choice?.face !== undefined && !tool?.step()) { // a face, then Shift on another part: both parts
    const next = scene.hits(spot, pointerType, true).best;
    if (next && next.part !== choice.part) { choose({ parts: [choice.part, next.part] }); pick = 'parts'; return showPanel(); }
  }
  let { best: hit, other } = scene.hits(spot, pointerType, pick === 'parts');
  // More edges of the same part join the ones already chosen.
  if (choice?.edges && hit?.edge !== undefined && hit.part === choice.part) {
    const { edges } = choice;
    const at = edges.indexOf(hit.edge);
    if (at < 0) edges.push(hit.edge);
    else if (edges.length > 1) edges.splice(at, 1);
    else return choose(null);
    scene.showChoice(choice);
    tryTool();
    showPanel();
    return;
  }
  if (!hit && finder.waiting) { // tapping next to everything: never mind
    finder.forget();
    flash(null);
  }
  if (tool?.step()) {
    const same = isChosen(hit);
    if (!await settle()) return;
    if (same) return; // that tap only meant: ready
    ({ best: hit, other } = scene.hits(spot, pointerType, pick === 'parts')); // the shape has changed
  }
  if (!hit) return choose(null);
  if (pick === 'parts') {
    const { parts = [] } = choice ?? {};
    const mates = wholes(scene.parts, [hit.part]);
    const next = parts.includes(hit.part) ? parts.filter((p) => !mates.includes(p)) : [...parts, hit.part];
    choose(next.length ? { parts: next } : null);
    pick = 'parts';
    return showPanel();
  }
  if (scene.isWhole(hit.part)) {
    const at = scene.spotAt(spot, pointerType);
    choose(isChosen(hit) ? null : { parts: [hit.part] });
    tapped = at;
    return;
  }
  if (hit.edge !== undefined) choose({ part: hit.part, edges: [hit.edge] });
  else if (hit.face === choice?.face && hit.part === choice.part) return choose({ parts: [hit.part] }); // twice: all of it
  else choose(hit, scene.spotAt(spot, pointerType)?.hit.point);
  offerOther(other, hit);
}

/** Is the thing under the finger what is chosen already? */
const isChosen = (hit) => Boolean(hit && (choice?.parts?.includes(hit.part)
  || (choice?.part === hit.part && hit.face !== undefined && hit.face === choice.face)));

function listenForTaps() {
  const view = el('view');
  let down = null;
  const fingers = new Set();
  view.addEventListener('pointerdown', (e) => {
    fingers.add(e.pointerId);
    down = fingers.size === 1 && !drawingOn ? { x: e.offsetX, y: e.offsetY } : null;
    showTouched(down, e.pointerType);
  });
  // Show what a tap would choose, already while the finger is down or the mouse is over it.
  const showTouched = (spot, pointerType) => {
    const parts = pick === 'parts' || Boolean(tool?.withPart || tool?.wantsPart) || tool?.values.what === 'parts';
    const hit = spot && !working && !drawingOn ? scene.hit(spot, pointerType, parts || Boolean(tool?.saves) || Boolean(tool?.useFace || tool?.wantsSide)) : null;
    scene.showTouched(hit, (parts || tool?.saves || scene.isWhole(hit?.part)) && !strength.active && !tool?.useSpot);
  };
  let hover = null;
  view.addEventListener('pointermove', (e) => {
    if (down && Math.hypot(e.offsetX - down.x, e.offsetY - down.y) > TAP) scene.showTouched(null);
    if (e.pointerType !== 'mouse' || e.buttons) return;
    if (!hover) requestAnimationFrame(() => { showTouched(hover, 'mouse'); hover = null; });
    hover = { x: e.offsetX, y: e.offsetY };
  });
  view.addEventListener('pointerleave', () => { hover = null; scene.showTouched(null); });
  const up = (e) => {
    fingers.delete(e.pointerId);
    const from = down;
    down = null;
    scene.showTouched(null);
    if (e.type !== 'pointerup' || !from || drawingOn || working || e.button > 0) return;
    if (Math.hypot(e.offsetX - from.x, e.offsetY - from.y) > TAP) return;
    tap(from, e.pointerType, e.shiftKey);
  };
  view.addEventListener('pointerup', up);
  view.addEventListener('pointercancel', up);
  // An arrow keeps the up event for itself, so clean up here too.
  window.addEventListener('pointerup', (e) => fingers.delete(e.pointerId), true);
}

// ---- Drawing ---------------------------------------------------------------------------

const pad = new SketchPad(scene, { snap: () => snap, onChange: showDrawing });

/**
 * plan: what the drawing is for: 'any', 'spin', 'path' or 'blend'.
 * layers: the shapes of a blend that are drawn already.
 */
/** size: how much of the place you see, written for centimetres if it is a new part. */
function startDrawing(frame, part, size, plan = 'any', layers = []) {
  openTool(null);
  scene.showChoice(null);
  drawingOn = { frame, part, size, plan, layers };
  const tool = plan === 'path' ? 'path' : 'rectangle';
  el('draw-tool').replaceChildren();
  const shapes = SHAPES.filter(([kind]) => plan !== 'blend' || kind !== 'path');
  setupChoice('draw-tool', shapes, tool, (kind) => pad.setTool(kind));
  pad.start(frame, size, layers);
  pad.setTool(tool);
  showPanel();
  document.querySelector('.panel').scrollTop = 0;
}

const PLAN_NOTES = {
  spin: () => 'Draw half of the side view, next to the blue line. ',
  blend: ({ layers }) => ['Draw the first shape. ', 'Now draw the second shape. The blue one is the first. ', 'Draw the third shape. '][layers.length],
};

let notWhileDrawing = []; // buttons that make no sense for this drawing

/** newShape is false while only the numbers change, so typing isn't interrupted. */
function showDrawing(from, newShape) {
  const { shapes, outline, path, tool: kind, problem } = from;
  const { plan, layers } = drawingOn;
  const isPath = kind === 'path';
  el('draw-note').textContent = (isPath ? '' : PLAN_NOTES[plan]?.(drawingOn) ?? '') + DRAW_NOTES[kind];
  const blendProblem = plan === 'blend' && (shapes.length > 1 || shapes[0]?.repeat) ? 'A blend needs just one shape here, not repeated.' : null;
  el('draw-error').textContent = problem ?? blendProblem ?? '';
  el('draw-error').hidden = !(problem ?? blendProblem);
  el('draw-undo').disabled = isPath ? !path.length : !shapes.length && !outline.length;
  // Only the next steps that make sense for this drawing, the most likely one in orange.
  const next = {
    'draw-path': isPath,
    'draw-done': !isPath && plan === 'any',
    'draw-spin': !isPath && (plan === 'any' || plan === 'spin' || plan === 'path'),
    'draw-blend': !isPath && (plan === 'any' || (plan === 'blend' && layers.length === 0)),
    'draw-finish': plan === 'blend' && layers.length > 0,
    'draw-more': plan === 'blend' && layers.length === 1,
  };
  const single = shapes.length === 1 && !shapes[0].repeat;
  notWhileDrawing = [...Object.keys(next).filter((id) => !next[id]), ...(outline.length < 3 ? ['draw-close'] : [])];
  bar.show('draw', notWhileDrawing);
  for (const id of Object.keys(next)) {
    const ready = { 'draw-path': path.length > 1, 'draw-done': shapes.length > 0, 'draw-spin': shapes.length > 0 }[id] ?? single;
    el(id).disabled = !ready || Boolean(problem);
    el(id).classList.toggle('primary', id === Object.keys(next).find((key) => next[key]));
  }
  if (newShape) showDrawInputs();
  if (newShape || from.draft) showSizes();
}

const showDrawInputs = () => {
  const inputs = pad.tool === 'path' ? pointInputs : pad.outline.length ? outlineInputs : shapeInputs;
  el('draw-inputs').replaceChildren(...inputs(pad, () => snap));
};

/** A size on the drawing was typed: the panel must show it too. */
function changeDrawing(values) {
  pad.adjust(values);
  showDrawInputs();
}

function stopDrawing() {
  pad.stop();
  el('draw-inputs').replaceChildren();
  handles.show([]);
  drawingOn = null;
  showPanel();
}

// ---- Panel ---------------------------------------------------------------------------------

function say(message) {
  el('hint').textContent = message ?? (scene.parts.size ? HINTS[pick] : HINTS.empty);
  el('hint').dataset.state = message ? 'bad' : '';
}

let flashing = 0;

/** A short message on the picture. stay: until the next one. */
function flash(message, stay = false) {
  clearTimeout(flashing);
  el('flash').textContent = message ?? '';
  el('flash').hidden = !message;
  if (message && !stay) flashing = setTimeout(() => { el('flash').hidden = true; }, Math.max(2600, 60 * message.length)); // long ones need time to read
}

const mm = (v) => String(Math.round(v * 100) / 100);

function describeChoice() {
  const face = chosenFace();
  if (face) {
    if (face.kind === 'flat') return ['Face', `${mm(face.size[0])} × ${mm(face.size[1])} mm`];
    if (face.kind === 'round') return [face.hole ? 'Hole' : 'Post', `⌀ ${mm(face.diameter)} mm`];
    return ['Curved face', 'Can’t be pushed'];
  }
  if (choice?.edges) {
    const total = picture(choice.part).edges.filter((e) => choice.edges.includes(e.id)).reduce((sum, e) => sum + e.length, 0);
    return [choice.edges.length > 1 ? `${choice.edges.length} edges` : 'Edge', `${mm(total)} mm`];
  }
  if (!scene.parts.size) return ['Model', 'Empty'];
  const { min, max } = scene.bounds(choice?.parts);
  const count = choice?.parts?.length ?? scene.parts.size;
  const name = chosenActuator()?.name ?? (choice?.parts?.length === 1 ? scene.parts.get(choice.parts[0]).name : `${count} ${count > 1 ? 'parts' : 'part'}`);
  return [name, `${max.map((v, i) => mm(v - min[i])).join(' × ')} mm`];
}

function showWeight(pictures) {
  const [first, ...others] = pictures.filter((p) => !p.real).map((p) => materialOf(p).name);
  const grams = (p) => (p.real ? weightOf(partOf(p.real)) : (p.volume ?? 0) * 1e-6 * materialOf(p).density);
  el('mass').textContent = weightText(pictures.reduce((sum, p) => sum + grams(p), 0));
  el('mass-name').textContent = !first || pictures.some((p) => p.real || p.magnet) || others.some((name) => name !== first) ? 'Weight' : `In ${first.replace(/ \(.*/, '')}`;
}

/** The numbers on the picture, for what the open tool makes of it. Only if that is one part, so it is clear which one is meant. */
function showNumbers(pictures) {
  if (!plain() || pictures.length !== 1 || strength.active) return;
  const [{ min, max }] = pictures;
  if (choice?.part === undefined) el('chosen-size').textContent = `${max.map((v, i) => mm(v - min[i])).join(' × ')} mm`;
  if (!choice) el('chosen-name').textContent = tool.title;
  showWeight(pictures);
}

function showPanel() {
  showGuides();
  showSizes();
  const [name, size] = describeChoice();
  el('chosen-name').textContent = name;
  el('chosen-size').textContent = size;
  showWeight((choice?.parts ?? (choice ? [choice.part] : allParts())).map(picture).filter(Boolean));

  el('hint').hidden = busy();
  el('tool-end').hidden = !busy() || plain();
  const drawing = drawingOn !== null;
  el('drawing').hidden = !drawing;
  const testing = strength.active;
  firstSteps.hide(drawing || testing || realPanel.open || stuff.open || Boolean(tool?.useSpot || tool?.useTap || tool?.withPart || tool?.wantsPart || tool?.wantsSide));
  el('history').hidden = drawing || testing;
  el('usual').hidden = drawing || testing || realPanel.open || stuff.open;
  const real = busy() ? null : realOnes();
  const built = busy() ? null : chosenActuator();
  const named = Boolean(built) || (!busy() && choice?.parts?.length === 1);
  el('part-info').hidden = !named;
  if (named && document.activeElement !== el('part-name')) el('part-name').value = name;
  realPanel.showInfo(built && specOf(built.act) ? built.act : !built && real?.length === 1 ? picture(real[0]).real : null);
  realPanel.showShopping(allParts().map((id) => ({ ...picture(id), material: scene.parts.get(id).material, name: scene.parts.get(id).name })));
  el('shopping').hidden ||= busy();
  el('strength').hidden = el('strength-numbers').hidden = !testing;
  el('numbers').hidden = testing;
  showBar();
  el('last-step').hidden = !lastStep || Boolean(tool?.step());
  el('last-name').textContent = lastStep?.name ?? '';
  el('change-last').hidden = !finished.has(lastStep?.id);
  el('show-all').hidden = (scene.focus === null && !scene.hidden.size) || drawing || testing;
  el('see-through').hidden = drawing || testing;
  partList.show(choice?.parts ?? (choice ? [choice.part] : []));
  if (!el('hint').dataset.state) say(null);
}

/** spot: where the part goes that is picked. only: see RealPanel. */
function openLibrary(spot, only) {
  goesTo = spot;
  realPanel.show(true, only);
  showPanel();
  document.querySelector('.panel').scrollTop = 0;
}

const realIds = () => [...scene.parts.values()].map((p) => p.picture.real).filter(Boolean);

/** Which buttons fit what is chosen, see bar.js. */
function showBar() {
  if (strength.active || realPanel.open || stuff.open) return bar.show(null);
  if (drawingOn) return bar.show('draw', notWhileDrawing);
  if (tool?.saves) return bar.show('tool');
  if (busy() && !plain()) return bar.show(tool.passive ? 'look' : tool.withPart || tool.wantsSide ? 'tap' : 'tool');
  const face = chosenFace();
  const round = roundAtRim() ?? (face?.kind === 'round' ? face : null);
  el('fill').querySelector('span').textContent = round?.hole ? 'Remove hole' : 'Remove post';
  const alone = scene.parts.size < 2;
  bar.also = openingHere() ? [] : ['close-it'];
  if (face) return bar.show({ flat: 'flat', round: 'round' }[face.kind] ?? 'curved', [...(face.kind === 'flat' && Math.abs(face.normal[2]) > 0.99 ? ['slope'] : []), ...(alone ? ['against'] : [])]);
  if (choice?.edges) return bar.show('edge', round ? [] : ['resize', 'fill']);
  if (!choice) {
    const cards = realIds().map(partOf);
    const loose = scene.parts.size > 1 && [...scene.parts.values()].some((p) => p.picture.real && !p.of && partOf(p.picture.real).motor);
    return bar.show(isOpen() ? 'open' : 'none', [...(loose || isOpen() ? [] : ['save-actuator']), ...(scene.parts.size ? [] : ['measure', 'test-strength']),
      ...(cards.some((c) => c.moves || c.coil) ? [] : ['to-machine']), ...(electronicsFor(realIds()) ? [] : ['add-electronics'])]);
  }
  const { parts } = choice;
  const held = parts.some((id) => scene.parts.get(id).holds?.some((other) => !parts.includes(other)));
  bar.also = held ? [] : ['detach'];
  const of = chosenActuator();
  if (of) {
    const spec = specOf(of.act);
    const numbers = Boolean(spec?.kit);
    el('open-actuator').querySelector('span').textContent = numbers ? 'Open it' : 'Change it';
    return bar.show('group', [...(numbers ? [] : ['remake']), ...(alone || parts.length === scene.parts.size ? ['focus', 'several', 'make-room', 'put-on', 'attach'] : []), ...(spec ? [] : ['put-on', 'make-room']), ...(tapped ? [] : ['real-here']), ...(outputOf(parts) === null ? ['fits'] : [])]);
  }
  if (parts.length > 1) return bar.show('parts', [...(realOnes() ? ['join', 'cut', 'overlap'] : ['make-room']), ...(parts.some((id) => scene.isWhole(id)) ? ['make-magnet'] : [])]);
  const without = alone ? ['cut', 'join', 'overlap', 'against', 'several', 'focus', 'make-room', 'put-on', 'attach'] : scene.focus === null ? [] : ['focus'];
  const { real } = picture(parts[0]);
  const { swap, flip } = real ? otherKinds(partOf(real)) : {};
  if (swap) el('swap-iron').querySelector('span').textContent = swap.name;
  if (real) return bar.show('real', [...without, ...(swap ? [] : ['swap-iron']), ...(flip ? [] : ['flip-poles']), ...(sizedKind(real) ? [] : ['real-size']), ...(fitsOn(partOf(real)).length ? [] : ['fits']), ...(partOf(real).motor ? [] : ['change-motor'])]);
  return bar.show('part', [...without, ...(picture(parts[0]).magnet?.kind === 'magnet' ? [] : ['flip-poles'])]);
}

/** Something round that a saved actuator turns, for "What fits": the id of that part, or null. */
function outputOf(parts) {
  const turning = parts.filter((id) => picture(id).real).map((id) => [id, partOf(picture(id).real)]).filter(([, card]) => card.shaft || card.moves);
  const end = specOf(scene.parts.get(parts[0]).of.act)?.card.moves?.at;
  if (!end) return null;
  const { place } = scene.parts.get(parts[0]).of;
  const goal = spotOf(place, end);
  const far = ([id]) => { const { min, max } = picture(id); return Math.hypot(...goal.map((v, i) => Math.max(min[i] - v, 0, v - max[i]))); };
  const [best] = turning.filter(([, card]) => fitsOn(card).length).sort((a, b) => far(a) - far(b));
  return best && far(best) < 3 ? best[0] : null;
}

let tapped = null;    // where a real part or an actuator was tapped, for "Part here"
let goesTo = null; // where the next real part goes: a spot like that of scene.spotAt(), or null

const realPanel = new RealPanel({
  onPick(id) {
    const spot = goesTo;
    realPanel.show(false);
    choose(null);
    putPart(id, spot);
  },
  onMake() {
    realPanel.show(false);
    choose(null);
    openTool(motorTool({ free: place(40), taken: takenNames() }));
  },
  onKit(values) {
    const { real } = picture(choice?.parts?.[0]) ?? {}; // a motor that is chosen is the one you mean
    realPanel.show(false);
    choose(null);
    openKit({ ...(real && kitMotor(partOf(real)) && { motor: real }), ...values });
  },
  onChange(id) {
    if (numbersOf(id)) {
      realPanel.show(false);
      choose(null);
      return remake(id);
    }
    if (specOf(id)?.parts) {
      const [one] = allParts().filter((p) => scene.parts.get(p).of?.act === id);
      realPanel.show(false);
      if (one !== undefined) return openActuator(scene.parts.get(one).of);
      choose(null); // not in the model yet: put one there, open
      const at = { at: [place(Math.max(...sizeOf(partOf(id)))), 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
      return change('commit', { step: { type: 'real', real: id, place: at }, id: ++stepId }).then((done) => { if (done) openActuator(scene.parts.get(choice.parts[0]).of); });
    }
    const parts = allParts().filter((p) => picture(p).real === id && !scene.parts.get(p).of);
    realPanel.show(false);
    if (parts.length) { choose({ parts: [parts[0]] }); return changeMotor(parts[0]); }
    choose(null);
    const next = motorTool({ id, free: place(40), taken: takenNames() });
    openTool(Object.assign(next, { makes: true }));
  },
  say: flash,
  onKnow: know,
  onForget: forgetPart,
  onClose: showPanel,
});

// ---- The list of parts ------------------------------------------------------------------------

const partList = new PartList(el('part-list'), scene, {
  onChoose: (id, more) => { if (!working) tap(null, 'mouse', more, { part: id }); },
  onLookAt: (ids) => scene.glideTo('corner', scene.bounds(ids)),
  onHide: async (ids, hide) => { if (await settle()) hideParts(ids, hide); },
  nameOf: (of) => specOf(of.act)?.name ?? 'Actuator',
});

async function chooseFromList(id, more) {
  if (tool?.step() && !await settle()) return;
  const had = choice?.parts ?? (choice ? [choice.part] : []);
  const mates = wholes(scene.parts, [id]);
  if (!scene.shows(id)) scene.hide(mates, false); // you want to see what you choose
  const next = !more ? [id] : had.includes(id) ? had.filter((p) => !mates.includes(p)) : [...had, id];
  choose(next.length ? { parts: next } : null);
  showPanel();
}

function hideParts(ids, hide) {
  scene.hide(ids, hide);
  if (hide && (choice?.parts ?? [choice?.part]).some((id) => ids.includes(id))) choose(null);
  showPanel();
}

// ---- Materials ------------------------------------------------------------------------------------

/** The library of materials. While it is open, a tap on another part means: and now that one. */
const stuff = new MaterialPicker(el('stuff'), {
  onPick: (material) => { const ids = stuffFor(); if (ids.length) change('commit', { step: { type: 'material', parts: ids, material } }); },
  onClose: closeStuff,
});

/** Your own parts that are chosen, or all of them if nothing is. */
const ownOnes = (ids) => ids.filter((id) => !scene.isReal(id));
const stuffFor = () => ownOnes(choice?.parts ?? allParts());

function openStuff() {
  if (!ownOnes(allParts()).length) return flash('There is no part of your own yet. Parts from the library have their own material.');
  const ids = choice?.parts ?? (choice ? [choice.part] : []);
  if (ids.length && !ownOnes(ids).length) return flash('A part from the library has the material it is sold in.');
  stuff.open = true;
  scene.trueColors = true;
  choose(ids.length ? { parts: ids } : null);
  showPanel();
  document.querySelector('.panel').scrollTop = 0;
}

function closeStuff() {
  stuff.hide();
  scene.trueColors = false;
  choose(choice);
  showPanel();
}

function showStuff() {
  const ids = stuffFor();
  if (!ids.length) return stuff.open && ownOnes(allParts()).length ? choose(null) : closeStuff();
  const used = ids.map((id) => scene.parts.get(id).material ?? USUAL);
  const all = !choice?.parts;
  const name = chosenActuator()?.name ?? scene.parts.get(ids[0]).name;
  stuff.show({
    title: all && ids.length > 1 ? 'Material of all your parts' : ids.length > 1 && !chosenActuator() ? `Material of ${ids.length} parts` : `Material of “${name}”`,
    note: allParts().length > 1 ? 'Tap another part to change that one, or next to them for all. Shift adds one.' : '',
    now: used[0], mixed: used.some((m) => JSON.stringify(m) !== JSON.stringify(used[0])),
    volume: ids.reduce((sum, id) => sum + picture(id).volume, 0),
  });
}

function stuffTap(hit, more) {
  if (!hit) return choose(null);
  if (scene.isReal(hit.part) && !scene.parts.get(hit.part).of) return flash('A part from the library has the material it is sold in.');
  const had = choice?.parts ?? [];
  choose({ parts: more ? (had.includes(hit.part) && had.length > 1 ? had.filter((id) => id !== hit.part) : [...had, hit.part]) : [hit.part] });
}

const takenNames = () => keptSpecs().map((s) => s.name);

/** "Change it": the numbers and the body of a motor or servo that is there. */
function changeMotor(part) {
  const id = picture(part).real;
  openTool(motorTool({ id, parts: [part, ...allParts().filter((p) => p !== part && picture(p).real === id && !scene.parts.get(p).of)], taken: takenNames() }));
}

/** The next thing to do with a part of the library: say where it goes. */
function putPart(id, spot) {
  const card = partOf(id); // null for a kind that comes in sizes
  const free = { point: [place(card ? Math.max(...sizeOf(card)) : 60), 0, 0], normal: [0, 0, 1] };
  const next = placeTool({ id, free });
  const there = spot && next.useSpot(spot, snap);
  openTool(next);
  // On a shaft there is only one place, so there is nothing to ask. It can still be changed.
  // The motor stays chosen: the next thing you do is nearly always with both.
  if (there && !spot.face && !sizedKind(id) && !SIZED_CHOICES[id]) finishTool().then((done) => { if (done && !working && picture(spot.part)) choose({ parts: [spot.part] }); });
}

/** Room for a new part next to what is there. */
const place = (size) => (scene.parts.size ? Math.ceil(scene.bounds().max[0]) + 10 + size / 2 : 0);
/** The same for shapes of your own: closer if they are tiny, further away if they are huge. */
const placeOwn = (size) => (scene.parts.size ? Math.round((upTo(scene.bounds().max[0]) + sized(10) + size / 2) * 1000) / 1000 : 0);

/** A tool for something new. If you take another range before you touched it, it starts again in that one. */
function again(make) {
  openTool(make());
  tool.again = make;
}

/** Your own parts that are chosen: they have a range of their own. */
const chosenIds = () => (choice?.parts ?? (choice ? [choice.part] : [])).filter((id) => scene.parts.has(id) && !scene.isReal(id));

/** The range of what you work on now: its steps, the floor, and the words in the panel. */
function showRange() {
  const ids = chosenIds();
  const key = ranges.of(ids);
  workIn(key);
  snap = ranges.steps[key];
  for (const input of el('range').querySelectorAll('input')) input.checked = input.value === key;
  el('range-note').textContent = ids.length ? `For ${ids.length > 1 ? 'these parts' : `“${scene.parts.get(ids[0]).name}”`}. Choose nothing to set it for new things.` : 'How large new things start. You can still type any size.';
  if (el('snap').dataset.range !== key) {
    el('snap').dataset.range = key;
    el('snap').replaceChildren();
    setupChoice('snap', RANGES[key].steps, snap, (step) => { snap = ranges.steps[key] = step; });
  }
  scene.redraw();
}

function changeRange(key) {
  const ids = chosenIds();
  ranges.set(key, ids);
  if (!ids.length) localStorage.setItem('fabricator-range', key);
  showRange();
  if (tool?.again && !tool.used) again(tool.again);
  if (!scene.parts.size && !tool) scene.look('corner');
  save();
}

/** Buttons first finish what is open, so nothing gets lost. */
const button = (id, action) => el(id).addEventListener('click', async () => {
  finder.forget();
  const onBar = Boolean(tool?.step()) && !el(id).hidden && Boolean(el(id).closest('#bar'));
  if (!await settle()) return;
  // What it was for can be gone now: a rounded edge is no edge any more
  if (onBar && el(id).hidden && !bar.always(id)) return flash('Now tap what you want to do that with.');
  action();
});

/** Open the tab of the panel where this is. */
let tabs = null;
const reveal = (id) => { const tab = el(id).closest('[role="tabpanel"]'); if (tab) tabs.open(tab.id); };

const finder = new ToolFinder({
  reveal,
  say: flash,
  has(need) {
    const face = chosenFace();
    if (need === 'face') return face?.kind === 'flat';
    if (need === 'wall') return face?.kind === 'flat' && Math.abs(face.normal[2]) <= 0.99;
    if (need === 'hole') return Boolean(roundAtRim() ?? (face?.kind === 'round'));
    if (need === 'edge') return Boolean(choice?.edges);
    if (need === 'opening') return Boolean(openingHere());
    if (need === 'real') return Boolean(realOnes());
    if (need === 'motor') return Boolean(realOnes()?.length === 1 && partOf(picture(choice.parts[0]).real).motor);
    if (need === 'magnet') return Boolean(choice?.parts?.length === 1 && (scene.isReal(choice.parts[0]) ? partOf(picture(choice.parts[0]).real).magnet : picture(choice.parts[0]).magnet?.kind === 'magnet'));
    return (choice?.parts?.length ?? 0) >= (need === 'parts' ? 2 : 1);
  },
  async prepare(need) {
    await settle();
    const whole = need.startsWith('part');
    if (!whole || !choice?.parts) choose(null);
    pick = whole ? 'parts' : 'faces';
    // With only one part there is nothing to ask.
    if (need === 'part' && scene.parts.size === 1) choose({ parts: allParts() });
  },
});

function setupButtons() {
  el('done').addEventListener('click', finishTool);
  el('cancel').addEventListener('click', cancelTool);
  for (const same of document.querySelectorAll('[data-press]')) same.addEventListener('click', () => el(same.dataset.press).click());
  el('part-name').addEventListener('change', async ({ target }) => {
    const [part] = choice?.parts ?? [];
    if (part === undefined || target.value.trim() === scene.parts.get(part).name) return;
    if (!await change('commit', { step: { type: 'rename', part, name: target.value } })) showPanel();
  });
  el('part-name').addEventListener('keydown', (e) => {
    e.stopPropagation(); // the page has its own meaning for Enter
    if (e.key === 'Enter' || e.key === 'Escape') e.target.blur();
  });
  el('change-last').addEventListener('click', changeLast);
  button('focus', () => {
    scene.focusOn([...choice.parts]);
    scene.glideTo('corner');
    showPanel();
  });
  button('hide', () => hideParts([...choice.parts], true));
  el('see-through').addEventListener('click', () => {
    scene.setSeeThrough(!scene.seeThrough);
    el('see-through').setAttribute('aria-pressed', String(scene.seeThrough));
    flash(scene.seeThrough ? 'Your own parts are like glass now. Tap what is inside.' : null);
  });
  button('whole-part', () => { if (choice?.part !== undefined) choose({ parts: [choice.part] }); });
  button('several', () => {
    pick = 'parts';
    flash('Tap more parts. Tap one again to leave it out.');
    say(null);
  });
  el('show-all').addEventListener('click', () => {
    scene.showAll();
    showPanel();
  });

  button('add-box', () => { choose(null); again(() => tools.boxTool(placeOwn)); });
  button('add-cylinder', () => { choose(null); again(() => tools.cylinderTool(placeOwn)); });
  button('add-drawing', () => { choose(null); startDrawing(GROUND, null, sized(60)); });
  // Upright, seen from the front, so that a wheel lies flat on the ground.
  button('add-spin', () => { choose(null); startDrawing(flatFrame([placeOwn(sized(60)), 0, 0], [0, -1, 0]), null, sized(70), 'spin'); });
  // Upright too, straight above what is there: a pipe often starts on a base.
  button('add-path', () => {
    const { min, max } = scene.bounds();
    const middle = scene.parts.size ? [0, 1].map((i) => (min[i] + max[i]) / 2) : [0, 0];
    choose(null);
    startDrawing(flatFrame([...middle, 0], [0, -1, 0]), null, sized(90), 'path');
  });
  button('add-real', () => {
    choose(null);
    openLibrary(null);
  });
  button('to-machine', async () => {
    await save();
    location.href = './machine.html';
  });
  button('add-electronics', async () => {
    const needed = electronicsFor(realIds());
    if (!needed) return flash(realIds().some((id) => partOf(id).motor) ? 'Nothing is missing.' : 'First add a motor or a servo.');
    const { list, left } = placeElectronics(scene.parts, needed);
    const names = [...new Set(left.map((id) => partOf(id).name))].join(', ');
    const tight = () => { flash(`No free flat place for: ${names}. Make a plate bigger, or add them with “Real part”.`); };
    if (!list.length) return tight();
    const room = { space: 0.2, screws: 'through', wires: true };
    if (await change('commit', { step: { type: 'electronics', list, room } }, fail) && left.length) tight();
  });
  button('real-here', () => {
    const face = chosenFace();
    if (tapped && choice?.parts) return openLibrary({ ...tapped, whole: Boolean(chosenActuator()) });
    if (!face) return;
    const point = touched ?? face.centre;
    openLibrary({ hit: { point, normal: face.normal }, face, picture: picture(choice.part), part: choice.part, eye: scene.camera.eyeFor(scene.controls.target).toArray() });
  });
  // The part that is picked goes on the shaft, on the end that you look at.
  button('fits', () => {
    const part = chosenActuator() ? outputOf(choice.parts) : choice.parts[0];
    const { real, place: at } = picture(part);
    const card = partOf(real);
    const eye = scene.camera.eyeFor(scene.controls.target).toArray();
    // Next to a gear: on the right of the screen, where there is usually room
    const of = chosenActuator();
    const end = of && specOf(of.act)?.card.moves; // of an actuator: on the end that comes out
    const beside = end ? add(spotOf(of.place, end.at), wayOf(of.place, end.axis), 1000)
      : card.gear || card.ring ? add(at.at, scene.rightOf(at.z), 1000) : eye;
    openLibrary({ hit: { point: beside, normal: [0, 0, 1] }, face: null, picture: picture(part), part, eye }, { title: `Fits on: ${card.name}`, ids: fitsOn(card) });
  });
  button('against', () => {
    const face = chosenFace();
    if (face) return startAgainst(choice.part, face, touched);
    openTool({ title: 'Put against', note: 'Tap the side, hole or post of this part that should touch.', part: choice.parts[0], wantsSide: true, values: {}, fields: [], step: () => null });
    flash(tool.note, true);
  });
  button('put-on', () => {
    const [part] = choice.parts;
    openTool(placeTool({ id: chosenActuator()?.act ?? picture(part).real, part, along: ridersOf(scene.parts, choice.parts) }));
  });
  button('change-motor', () => { if (picture(choice.parts[0])?.real) changeMotor(choice.parts[0]); });
  button('real-size', () => {
    const [part] = choice.parts;
    openTool(sizeTool(part, picture(part).real, picture(part).place));
  });
  for (const [id, kind] of [['swap-iron', 'swap'], ['flip-poles', 'flip']]) button(id, () => {
    const [part] = choice.parts;
    const { real, place, magnet } = picture(part);
    // Poles that look past a coil first turn to it; after that the button swaps them
    const coil = magnet && wayToCoil(picture(part), coilsHere());
    const past = coil && Math.abs(dot(coil, magnet.way)) < 0.9;
    if (magnet) return change('commit', { step: { type: 'magnet', parts: [part], magnet: { ...magnet, way: past ? coil : magnet.way.map((v) => -v) }, called: 'Turn the poles' } });
    const { name, id: next } = otherKinds(partOf(real))[kind];
    change('commit', { step: { type: 'place', part, place, real: next, called: name } });
  });
  button('make-room', () => openTool(roomTool([...choice.parts], chosenActuator() ? [chosenActuator().act] : choice.parts.map((id) => picture(id).real))));
  button('remake', () => { const of = chosenActuator(); if (of) remake(of.act); });
  button('open-actuator', () => { if (chosenActuator()) openActuator(chosenActuator()); });
  button('save-actuator', () => {
    const open = allParts().filter((id) => scene.parts.get(id).was);
    const start = choice?.parts ?? (choice ? [choice.part] : open.length ? [open[0]] : allParts());
    const ids = belongsTo(scene.parts, start, scene.focus);
    choose(null);
    openTool(saveTool({ ids, parts: scene.parts, look: (some) => link.ask('look', { parts: some, joins: loadSettings().joins }), taken: [...takenNames(), ...[...scene.parts.values()].map((p) => p.of?.name)], tell: () => { if (tool?.saves) panel.show(tool); } }));
    scene.showChoices([{ parts: ids }]);
  });
  button('add-blend', () => { choose(null); startDrawing(GROUND, null, sized(60), 'blend'); });
  button('slope', () => { if (chosenFace()) openTool(tools.slopeTool(choice.part, choice.face)); });
  button('measure', () => { choose(null); openTool(measureTool()); });
  button('test-strength', () => {
    if (!scene.parts.size) return say('Add a part first.');
    const own = (ids) => ids.filter((id) => !scene.isReal(id));
    if (!own(allParts()).length) return say('The strength test is for your own parts, not for real ones.');
    const parts = own(choice?.parts ?? (choice ? [choice.part] : allParts()));
    choose(null);
    strength.open(parts.length === 1 ? parts[0] : null);
    showPanel();
  });
  button('hollow', () => { if (chosenFace()) openTool(tools.shellTool(choice.part, choice.face)); });
  button('close-it', () => {
    const opening = openingHere();
    if (opening) openTool(lidTool(choice.part, opening, allParts().filter((id) => id !== choice.part).map(picture)));
  });
  button('inset', () => { if (chosenFace()) openTool(tools.insetTool(choice.part, choice.face, chosenFace())); });
  button('fill', () => {
    const face = roundAtRim() ?? chosenFace();
    if (face?.kind === 'round') change('commit', { step: live.apply({ type: 'fill', part: choice.part, face: face.id }) });
  });
  button('hole', () => {
    const face = chosenFace();
    if (face?.kind === 'flat') openTool(holesTool(choice.part, face, picture(choice.part), touched, () => snap, 7 * scene.mmPerPixel(face.centre)));
  });
  button('round-edges', () => {
    const { outline } = chosenFace() ?? {};
    if (outline?.length) choose({ part: choice.part, edges: [...outline] });
  });
  /** More edges for the same rounding: its size stays. */
  const moreEdges = (edges) => {
    const { part } = choice;
    const values = tool?.step() ? { ...tool.values } : null;
    choose({ part, edges });
    if (values) { changeTool(values, null); panel.show(tool); showArrows(); showSizes(); }
  };
  el('alike').addEventListener('click', () => { if (!working) moreEdges(alikeEdges(picture(choice.part), choice.edges.at(-1))); });
  el('every-edge').addEventListener('click', () => { if (!working) moreEdges(picture(choice.part).edges.map((e) => e.id)); });
  button('draw-here', () => {
    const face = chosenFace();
    if (face) startDrawing(flatFrame(face.centre, face.normal), choice.part, Math.max(...face.size));
  });
  button('resize', () => {
    const face = roundAtRim();
    if (face) choose({ part: choice.part, face: face.id });
  });
  const parts = () => [...choice.parts];
  const box = () => scene.bounds(choice.parts);
  /** What sits on the chosen parts comes along. copies: a copy of a servo needs its own pocket. */
  const together = (made, copies = false) => {
    // A copy of a wheel is of no use without a motor.
    const carriers = copies ? choice.parts.flatMap((id) => carriersOf(scene.parts, id, (p) => picture(p).real)).filter((id, i, all) => all.indexOf(id) === i && !choice.parts.includes(id)) : [];
    const along = [...carriers, ...ridersOf(scene.parts, [...choice.parts, ...carriers])];
    return withRiders(made, along, copies && [...choice.parts, ...along].some((id) => scene.parts.get(id).room), carriers.length > 0);
  };
  button('copy', () => openTool(together(tools.moveTool(parts(), box(), true, otherBoxes(parts())), true)));
  button('repeat', () => {
    // A circle goes around the middle of what they sit on: coils on a plate, magnets on a disc
    const host = bottomOf(scene.parts, choice.parts[0]);
    const under = host === null || choice.parts.includes(host) ? null : scene.bounds([host]);
    const magnets = choice.parts.some((id) => (picture(id).real ? partOf(picture(id).real).magnet : picture(id).magnet?.kind === 'magnet') && !scene.parts.get(id).of);
    openTool(together(tools.patternTool(parts(), box(), { magnets, ...(under && { around: under.min.map((v, i) => (v + under.max[i]) / 2) }) }), true));
  });
  button('split', () => openTool(tools.splitTool(parts(), box())));
  button('change-size', () => {
    const [one] = choice?.parts ?? [];
    if (one === undefined) return;
    if (scene.isWhole(one)) flash('A part from the library keeps its size.');
    else openTool(resizeTool(one, picture(one), mirrorNow));
  });
  button('make-magnet', () => {
    const ids = choice?.parts ?? [];
    if (!ids.length) return;
    if (ids.some((id) => scene.isWhole(id))) flash('Only your own shapes can become magnets. The library has round magnets: “Real part”, “Magnets and coils”.');
    else openTool(magnetTool([...ids], ids.map(picture), coilsHere()));
  });
  button('material', () => openStuff());
  button('attach', () => {
    if (!choice) return;
    openTool(attachTool(scene.parts, [...choice.parts]));
    showAttached();
    if (!tool.step()) flash(tool.note, true);
  });
  button('detach', () => change('commit', { step: { type: 'attach', parts: parts(), to: null } }));
  button('rotate', () => openTool(together(tools.rotateTool(parts(), box()))));
  button('mirror', () => {
    const host = bottomOf(scene.parts, choice.parts[0]);
    openTool(together(tools.mirrorTool(parts(), box(), host === null || choice.parts.includes(host) ? null : { name: scene.parts.get(host).name, box: scene.bounds([host]) }), true));
  });
  button('delete', () => change('commit', { step: { type: 'delete', parts: parts() } }));
  for (const type of ['join', 'cut', 'overlap']) {
    button(type, () => {
      if (choice.parts.length > 1) change('commit', { step: { type, parts: parts() } });
      else {
        openTool(tools.combineTool(type, choice.parts[0]));
        flash(tool.note, true);
      }
    });
  }

  const back = (what) => () => { openTool(null); change(what); };
  el('undo').addEventListener('click', async () => {
    if (!tool?.step()) return back('undo')();
    // An open tool with a change: undo means "forget that change". Done first and then undone, so that redo can bring it back.
    const before = choice;
    if (!counts() || changing || !await finishTool()) return cancelTool();
    if (await change('undo') && stillThere(before)) choose(before);
  });
  el('redo').addEventListener('click', () => { if (!counts()) back('redo')(); });

  el('draw-undo').addEventListener('click', () => pad.removeLast());
  el('draw-close').addEventListener('click', () => pad.closeOutline());
  el('draw-cancel').addEventListener('click', () => { stopDrawing(); choose(null); });
  const drawn = (makeTool, what = () => pad.shapes) => () => {
    const { frame, part } = drawingOn;
    const shapes = what();
    stopDrawing();
    choose(null);
    openTool(makeTool(frame, part, shapes));
  };
  el('draw-done').addEventListener('click', drawn(tools.extrudeTool));
  el('draw-spin').addEventListener('click', drawn(tools.revolveTool));
  el('draw-path').addEventListener('click', drawn(tools.pathTool, () => pad.path));
  el('draw-finish').addEventListener('click', drawn(tools.loftTool, () => [...drawingOn.layers, ...pad.shapes]));
  const nextLayer = () => {
    const { frame, part, size, layers } = drawingOn;
    const all = [...layers, ...pad.shapes];
    stopDrawing();
    startDrawing(frame, part, size, 'blend', all);
  };
  el('draw-blend').addEventListener('click', nextLayer);
  el('draw-more').addEventListener('click', nextLayer);

  el('view-corner').addEventListener('click', () => scene.glideTo('corner'));
  new ViewCube(scene, (side) => scene.glideTo(side));

  const exportAs = (kind) => async () => {
    try {
      saveFile(await link.ask(kind, { parts: choice?.parts }), `model.${kind}`);
      say(null);
    } catch (error) {
      say(error.message);
    }
  };
  button('stl', exportAs('stl'));
  button('step', exportAs('step'));
  el('open').addEventListener('change', async ({ target }) => {
    const [file] = target.files;
    target.value = ''; // so the same file can be chosen again
    if (file && await change('open', { file })) scene.look('corner');
  });
  button('clear', () => { if (scene.parts.size) change('commit', { step: { type: 'delete', parts: allParts() } }); });

  live = new LiveMirror({
    snap: () => snap,
    box: () => scene.bounds(choice?.parts ?? (choice ? [choice.part] : undefined)),
    onChange: () => {
      if (changing) changing.mirror = live.plane;
      showGuides();
      tryTool();
    },
    copyOver: async (mirror) => {
      if (!await settle()) return;
      const chosen = choice?.parts ?? (choice ? [choice.part] : allParts());
      change('commit', { step: { type: 'symmetric', parts: chosen, mirror } });
    },
  });
  setupChoice('range', Object.entries(RANGES).map(([key, { name }]) => [key, name]), ranges.general, changeRange);
  showRange();

  const pivot = () => {
    if (localStorage.getItem('fabricator-around') !== 'all') {
      const ids = (choice?.parts ?? (choice ? [choice.part] : [])).filter((id) => scene.parts.has(id));
      if (ids.length) return middleOf(scene.bounds(ids));
      const fresh = tool && scene.previewBox(); // a new part that isn't chosen yet
      if (fresh) return fresh.getCenter(fresh.min.clone()).toArray();
    }
    return scene.parts.size ? middleOf(scene.bounds()) : null;
  };
  scene.pivot = pivot;
  scene.drawnOn = () => drawingOn?.frame ?? null;
  setupChoice('around', [['chosen', 'Selection'], ['all', 'Everything']], localStorage.getItem('fabricator-around') ?? 'chosen', (what) => localStorage.setItem('fabricator-around', what));
  const flat = localStorage.getItem('fabricator-flat') ?? 'straight';
  setupChoice('flat', [['straight', 'Front, top …'], ['always', 'Always']], flat, (when) => { localStorage.setItem('fabricator-flat', when); scene.setAlwaysFlat(when === 'always'); });
  scene.alwaysFlat = flat === 'always';
  const mouse = (which) => {
    localStorage.setItem('fabricator-mouse', which);
    const { ROTATE, PAN, DOLLY } = MOUSE;
    scene.controls.mouseButtons = { left: { LEFT: ROTATE, MIDDLE: DOLLY, RIGHT: PAN }, middle: { LEFT: null, MIDDLE: ROTATE, RIGHT: PAN }, right: { LEFT: null, MIDDLE: PAN, RIGHT: ROTATE } }[which];
    el('mouse-note').textContent = { left: 'The right button shifts the picture. Shift and drag: a box that chooses parts.', middle: 'Like Blender and Plasticity. The right button shifts the picture, the left one draws a box that chooses parts.', right: 'Like Onshape and many others. The middle button shifts the picture, the left one draws a box that chooses parts.' }[which];
  };
  const turns = ['middle', 'right'].find((b) => b === localStorage.getItem('fabricator-mouse')) ?? 'left';
  setupChoice('mouse', [['left', 'Left'], ['middle', 'Middle'], ['right', 'Right']], turns, mouse);
  mouse(turns);
  el('mouse-section').hidden = !matchMedia('(any-pointer: fine)').matches;
  new BoxSelect(scene, {
    may: (e) => !drawingOn && !working && !busy() && !strength.active && !stuff.open && (e.shiftKey || scene.controls.mouseButtons.LEFT === null),
    onChoose: async (ids, more) => {
      if (!await settle()) return;
      const all = [...new Set([...(more ? choice?.parts ?? [] : []), ...ids])];
      choose(all.length ? { parts: all } : null);
      showPanel();
    },
  });
  const was = localStorage.getItem('fabricator-tab');
  tabs = setupTabs(el('usual-tabs'), (id) => localStorage.setItem('fabricator-tab', id));
  if (el(was)) tabs.open(was);
  setupChoice('ask', [['0', 'No'], ['1', 'Yes']], atOnce ? '0' : '1', (ask) => {
    localStorage.setItem('fabricator-ask', ask);
    atOnce = ask === '0';
    showPanel();
  });
  // Leaving the page is "something else" too
  document.addEventListener('click', async (e) => {
    const link = e.target.closest?.('a[href]');
    if (!link || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || !counts()) return;
    e.preventDefault();
    await settle();
    await save();
    location.href = link.href;
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && counts() && tool.used) settle(); });

  new Keys({
    now: () => ({ drawing: Boolean(drawingOn), tool: Boolean(tool), testing: strength.active, stuff: stuff.open && closeStuff, library: realPanel.open || stuff.open, face: chosenFace()?.kind === 'flat', edges: Boolean(choice?.edges), part: choice?.part, parts: Boolean(choice?.parts) }),
    finder,
    finish: finishTool,
    fit: () => scene.glideTo('corner', choice ? scene.bounds(choice.parts ?? [choice.part]) : undefined),
    escape,
    wholePart: (part) => choose({ parts: [part] }),
    closeTest: () => strength.close(),
    reveal,
  });
}

async function start() {
  strength = new StrengthTest(scene, {
    onClose: showPanel,
    // What you tried there is what the part is made of from now on
    onMaterial: (part, material) => change('commit', { step: { type: 'material', parts: [part], material } }).then((done) => done && flash(`${scene.parts.get(part).name} is made of ${cardOf(material).name} now.`)),
  });
  setupButtons();
  const saved = await loadModel().catch(() => null); // private windows may refuse
  await know(await loadActuators().catch(() => []));
  let opened = false;
  if (saved) {
    try {
      const found = await link.ask('load', { text: saved });
      ranges.load(found.ranges ?? { general: 'cm' }); // from before there were ranges
      receive(found);
      opened = true;
      await knowOthers().catch(console.error);
    } catch (error) {
      console.error(error);
    }
  }
  if (!opened) receive(await link.ask('commit', { step: { type: 'box', width: sized(40), depth: sized(40), height: sized(20) } }));
  choose(null);
  if (!opened) firstSteps.begin();
  listenForTaps();
  scene.controls.addEventListener('end', () => firstSteps.did('look'));
  el('project').textContent = openProject().name;
  if (!takeView(scene, openProject().name)) scene.look('corner');
  addEventListener('pagehide', () => keepView(scene, openProject().name));
  say(null);
  el('loading').remove();
  whenAnother(() => location.reload());
  if (!saved || !opened || !(await loadRecord().catch(() => null))) save(); // the Machine page needs it too
}

start().then(keepOffline).catch((error) => {
  console.error(error);
  el('loading').textContent = `Could not start: ${error.message ?? error}`;
});

// Only for trying things out from outside, with model.html?test
if (location.search === '?test') window.model = { scene, handles, get choice() { return choice; }, get tool() { return tool; } };
