// main.js (modelling page) — connects taps, tools, the 3D picture and the CAD worker.
//
// The way of working follows Chili3D and Plasticity: choose something, drag its arrow,
// see the result right away, and press Done (or simply tap the next thing).

import '../style.css';
import { MATERIALS } from '../parts/materials.js';
import { partOf } from '../library/catalogue.js';
import { weightOf } from '../library/facts.js';
import { ModelScene } from './modelScene.js';
import { ModelLink } from './modelLink.js';
import { Handles } from './handles.js';
import { SketchPad } from './sketchPad.js';
import { ToolPanel } from './toolPanel.js';
import { LiveMirror } from './liveMirror.js';
import { belongs, keepPicture, openProject, whenAnother } from '../projects/projects.js';
import { saveModel, loadModel, loadRecord, saveRecord } from './storage.js';
import { recordOf } from '../machine/record.js';
import { add, flatFrame } from './vec.js';
import { DRAW_NOTES, outlineInputs, pointInputs, SHAPES, shapeInputs } from './drawPanel.js';
import { drawingSizes } from './dimensions.js';
import { SizeLabels } from './sizeLabels.js';
import { ToolFinder } from './toolFinder.js';
import { StrengthTest } from './strengthTest.js';
import { inWords, measureTool } from './measureTool.js';
import { RealPanel } from './realPanel.js';
import { placeTool, roomTool, sizeTool } from './realTools.js';
import * as tools from './tools.js';
import { setupChoice } from '../ui/choice.js';
import { saveFile } from '../ui/saveFile.js';
import { FirstSteps } from '../ui/firstSteps.js';
import { putIcons } from '../ui/icons.js';
import { keepOffline } from '../ui/keepOffline.js';

const el = (id) => document.getElementById(id);
const GROUND = flatFrame([0, 0, 0], [0, 0, 1]);
const TAP = 8; // px a finger may slide and still be a tap
const HINTS = {
  faces: 'Tap a face to push or pull it, or an edge to round it.',
  parts: 'Tap one or more parts.',
  empty: 'Nothing here yet. Add a box, a cylinder or a drawing.',
};

putIcons();
const scene = new ModelScene(el('view'));
const link = new ModelLink();
let snap = 1;            // mm
let pick = 'faces';      // or 'parts'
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
  { when: 'look', text: 'Drag with one finger next to the box to look around it. Two fingers zoom and move.' },
  { when: 'face', text: 'Tap the top of the box.' },
  { when: 'push', text: 'Drag the arrow up, then press Done. The box grows.' },
  { when: 'edge', text: 'Now tap an edge, drag its arrow, and press Done. It gets round.' },
  { when: 'undo', text: 'Press the undo arrow at the top right. Nothing you do here is final.' },
], 'That is how everything works here: tap something, then change it. “What do you want to make?” finds every tool.');
let lastStep = null;        // { name, id } of the step that Undo would take back

const picture = (id) => scene.parts.get(id)?.picture;
const chosenFace = () => picture(choice?.part)?.faces.find((f) => f.id === choice.face);
/** The hole or post whose rim is chosen. */
const roundAtRim = () => (choice?.edges?.length === 1
  ? picture(choice.part).faces.find((f) => f.rims?.includes(choice.edges[0])) : undefined);
const allParts = () => [...scene.parts.keys()];
/** The chosen parts, if all of them are real ones from the library. Else null. */
const realOnes = () => (choice?.parts?.every((id) => scene.isReal(id)) ? choice.parts : null);
/** The live mirror. A step that is changed keeps the mirror it was made with. */
const mirrorNow = () => (changing ? changing.mirror : live.plane);
const round = (mm) => Math.round(Math.round(mm / snap) * snap * 1000) / 1000;

// ---- Tools ------------------------------------------------------------------------

const panel = new ToolPanel({ onChange: (key, value) => changeTool({ [key]: value }, key), snap: () => snap });
const handles = new Handles(scene);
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
  const one = choice?.parts?.length === 1 && !tool ? choice.parts[0] : null;
  if (strength.active) labels.show([]);
  else if (drawingOn) labels.show(pad.newest ? drawingSizes(drawingOn.frame, () => pad.newest ?? { kind: 'outline', points: [[0, 0]] }) : []);
  else if (one !== null && scene.isReal(one)) labels.show([]); // you can't change its size
  else if (one !== null) {
    labels.show(tools.partSizes(one, picture(one), mirrorNow, (next) => {
      if (next) openTool(next);
      else say('This part has no flat side there. Tap its round wall under “Faces and edges” to change the diameter.');
    }), allParts().filter((id) => id !== one).map(picture));
  } else labels.show(tool?.sizes?.() ?? []);
}

function fail(message, fits) {
  panel.fail(message, fits);
  labels.fail(message);
}

function openTool(next) {
  if (next !== changing?.tool) changing = null;
  tool = next;
  scene.ignored = tool?.useSpot ? tool.part : null;
  panel.show(tool);
  fail(null);
  scene.highlight.visible = !tool?.hidesChoice;
  if (tool) document.querySelector('.panel').scrollTop = 0;
  showArrows();
  tryTool();
  showPanel();
}

function showArrows() {
  handles.show((tool?.arrows?.() ?? []).map((arrow) => ({
    ...arrow,
    onDrag: (mm) => {
      const values = arrow.onDrag(round(mm));
      const rebuild = 'mode' in values && values.mode !== tool.values.mode;
      changeTool(values, rebuild ? 'mode' : null);
      panel.refresh(tool);
    },
  })));
}

/** key: which input changed, or null if an arrow did. */
function changeTool(values, key) {
  Object.assign(tool.values, values);
  tool.changed?.(key);
  // Some choices change which numbers belong to the tool.
  if (tool.choices?.some((c) => c.key === key)) {
    panel.show(tool);
    showArrows();
    showSizes();
  }
  if (choice?.face !== undefined && tool.distance !== undefined) moveHighlight();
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
  const upright = plan === 'spin' && [-150, 150].map((v) => add(frame.origin, frame.y, v));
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
  panel.setReady(step !== null || Boolean(tool?.passive));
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
    panel.setReady(true);
    if (tool.fit) scene.keepInView(result.pictures);
    tool.fit = false; // only once: later it would pull the picture away from your finger
    fail(null);
  } catch (error) {
    if (tool !== mine) return;
    scene.clearPreview();
    panel.setReady(false);
    fail(error.message, error.fits);
  }
}

/** Does what the open tool shows. Returns false if that wasn't possible. */
async function finishTool() {
  if (working) return false;
  const step = live.apply(tool?.step(), mirrorNow());
  if (!step) {
    if (tool?.passive) choose(null);
    else openTool(null);
    return true;
  }
  const { part, face } = tool;
  const id = ++stepId;
  finished.set(id, { tool, choice, mirror: mirrorNow() });
  const onEdges = Boolean(choice?.edges);
  if (!await change('commit', { step, id }, fail)) return false;
  firstSteps.did(onEdges ? 'edge' : 'push');
  if (face && pick === 'parts' && picture(part)) choose({ parts: [part] }); // on with the next size
  return true;
}

let stepId = 0;

/**
 * Open the last step again with its numbers. WHY this is safe: undo brings back the very same
 * shapes, so everything the tool remembers about them is still true.
 */
async function changeLast() {
  if (working || (tool?.step() && !await finishTool())) return;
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
    receive(await link.ask(what, extra));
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

function receive({ parts, select, undo, redo }) {
  scene.setParts(parts);
  if (select?.parts && !select.parts.includes(scene.focus)) scene.focusOn(null); // or new parts would be invisible
  lastStep = undo || null;
  for (const [id, step] of [['undo', undo], ['redo', redo]]) {
    el(id).disabled = !step;
    el(id).title = `${id === 'undo' ? 'Undo' : 'Redo'}${step ? `: ${step.name}` : ''}`;
    el(id).setAttribute('aria-label', el(id).title);
  }
  const wholeParts = select?.parts !== undefined;
  // Of a real part nothing else can be chosen than the whole.
  const whole = wholeParts && (pick === 'parts' || select.parts.every((id) => scene.isReal(id)));
  choose(select && (!wholeParts || whole) ? select : null);
}

let picturing = 0; // a small picture for the start page, when you pause for a moment
async function save() {
  try {
    const text = await link.ask('save');
    if (!belongs()) return; // another tab opened another machine: this page loads again
    await saveModel(text);
    await saveRecord(recordOf([...scene.parts].map(([id, { name, picture: p }]) => ({ ...p, id, name }))));
    clearTimeout(picturing);
    picturing = setTimeout(() => keepPicture(scene.drawNow()), 1500);
  } catch (error) {
    say(`Not saved on this device: ${error.message}`);
  }
}

// ---- Choosing -----------------------------------------------------------------------

function choose(next) {
  el('other-choice').hidden = true;
  choice = next;
  scene.showChoice(choice);
  const face = chosenFace();
  if (face) firstSteps.did('face');
  if (face && face.kind !== 'other') openTool(tools.pushTool(choice.part, face, picture(choice.part), mirrorNow));
  else if (choice?.edges) openTool(tools.edgeTool(choice.part, choice.edges, picture(choice.part)));
  else openTool(null);
  finder.chosen();
}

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
  tool.picks.push(pick === 'parts' ? { part: hit.part } : hit);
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

/** Putting a real part on something: the tap says where. */
function placeTap(spot) {
  if (!spot || !tool.useSpot(spot, snap)) return;
  scene.showTouched(null);
  panel.show(tool);
  showArrows();
  tool.fit = true;
  tryTool();
}

async function tap(spot, pointerType) {
  if (strength.active) return strength.tap(spot, pointerType);
  if (tool?.useSpot) return placeTap(scene.spotAt(spot, pointerType));
  if (tool?.picks) return measureTap(scene.hit(spot, pointerType, pick === 'parts'));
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
    if (!await finishTool()) return;
    ({ best: hit, other } = scene.hits(spot, pointerType, pick === 'parts')); // the shape has changed
  }
  if (pick === 'parts' || scene.isReal(hit?.part)) {
    const parts = choice?.parts ?? [];
    if (!hit) choose(null);
    else if (parts.includes(hit.part)) choose(parts.length > 1 ? { parts: parts.filter((p) => p !== hit.part) } : null);
    else choose({ parts: [...parts, hit.part] });
  } else if (!hit) choose(null);
  else if (hit.edge !== undefined) choose({ part: hit.part, edges: [hit.edge] });
  else choose(hit.part === choice?.part && hit.face === choice?.face ? null : hit);
  if (pick === 'faces' && !scene.isReal(hit?.part)) offerOther(other, hit);
}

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
    const facesOnly = pick === 'parts' || Boolean(tool?.useFace);
    const hit = spot && !working && !drawingOn ? scene.hit(spot, pointerType, facesOnly) : null;
    scene.showTouched(hit, (pick === 'parts' || scene.isReal(hit?.part)) && !strength.active && !tool?.useSpot);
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
    tap(from, e.pointerType);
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

/** newShape is false while only the numbers change, so typing isn't interrupted. */
function showDrawing(from, newShape) {
  const { shapes, outline, path, tool: kind, problem } = from;
  const { plan, layers } = drawingOn;
  const isPath = kind === 'path';
  el('draw-note').textContent = (isPath ? '' : PLAN_NOTES[plan]?.(drawingOn) ?? '') + DRAW_NOTES[kind];
  const blendProblem = plan === 'blend' && (shapes.length > 1 || shapes[0]?.repeat) ? 'A blend needs just one shape here, not repeated.' : null;
  el('draw-error').textContent = problem ?? blendProblem ?? '';
  el('draw-error').hidden = !(problem ?? blendProblem);
  el('draw-close').hidden = outline.length < 3;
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
  for (const [id, shown] of Object.entries(next)) {
    el(id).hidden = !shown;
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
  if (message && !stay) flashing = setTimeout(() => { el('flash').hidden = true; }, 2600);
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
  const name = choice?.parts?.length === 1 ? scene.parts.get(choice.parts[0]).name : `${count} ${count > 1 ? 'parts' : 'part'}`;
  return [name, `${max.map((v, i) => mm(v - min[i])).join(' × ')} mm`];
}

function showPanel() {
  showGuides();
  showSizes();
  const [name, size] = describeChoice();
  el('chosen-name').textContent = name;
  el('chosen-size').textContent = size;
  const ids = choice?.parts ?? (choice ? [choice.part] : allParts());
  const grams = (id) => (scene.isReal(id) ? weightOf(partOf(picture(id).real)) : (picture(id)?.volume ?? 0) * 1e-6 * MATERIALS.pla.density);
  el('mass').textContent = `${ids.reduce((sum, id) => sum + grams(id), 0).toFixed(1)} g`;
  el('mass-name').textContent = ids.some((id) => scene.isReal(id)) ? 'Weight' : 'In PLA';

  document.body.classList.toggle('tooling', Boolean(tool) && !tool.passive);
  el('hint').hidden = Boolean(tool);
  const drawing = drawingOn !== null;
  const several = (choice?.parts?.length ?? 0) > 1;
  el('drawing').hidden = !drawing;
  const testing = strength.active;
  firstSteps.hide(drawing || testing || realPanel.open || Boolean(tool?.useSpot));
  el('views').hidden = drawing;
  el('history').hidden = drawing || testing;
  el('usual').hidden = drawing || testing || realPanel.open;
  const real = tool ? null : realOnes();
  realPanel.showInfo(real?.length === 1 ? picture(real[0]).real : null);
  el('put-on').hidden = real?.length !== 1;
  realPanel.showShopping(allParts().map(picture));
  el('shopping').hidden ||= Boolean(tool);
  el('strength').hidden = el('strength-numbers').hidden = !testing;
  el('numbers').hidden = testing;
  el('part-actions').hidden = !choice?.parts || Boolean(tool);
  el('join').hidden = el('cut').hidden = el('overlap').hidden = !several;
  el('cut-note').hidden = !several;
  el('draw-here').hidden = el('hollow').hidden = el('inset').hidden = chosenFace()?.kind !== 'flat' || Boolean(tool?.hidesChoice);
  const face = chosenFace();
  el('slope').hidden = el('draw-here').hidden || Math.abs(face.normal[2]) > 0.99;
  el('measure').hidden = el('test-strength').hidden = Boolean(tool);
  el('resize').hidden = !roundAtRim();
  const round = roundAtRim() ?? (face?.kind === 'round' ? face : null);
  el('fill').hidden = !round;
  el('fill').querySelector('span').textContent = round?.hole ? 'Remove this hole' : 'Remove this post';
  el('add').hidden = Boolean(tool);
  el('last-step').hidden = !lastStep || Boolean(tool?.step());
  el('last-name').textContent = lastStep?.name ?? '';
  el('change-last').hidden = !finished.has(lastStep?.id);
  el('focus').hidden = choice?.parts?.length !== 1 || scene.parts.size < 2 || scene.focus !== null;
  el('show-all').hidden = scene.focus === null || drawing || testing;
  if (!el('hint').dataset.state) say(null);
}

const realPanel = new RealPanel({
  onPick(id) {
    realPanel.show(false);
    choose(null);
    openTool(placeTool({ id, free: { point: [place(30) + 15, 0, 0], normal: [0, 0, 1] } }));
  },
  onClose: showPanel,
});

/** Room for a new part next to what is there. */
const place = (size) => (scene.parts.size ? Math.ceil(scene.bounds().max[0]) + 10 + size / 2 : 0);

/** Buttons first finish what is open, so nothing gets lost. */
const button = (id, action) => el(id).addEventListener('click', async () => {
  finder.forget();
  if (working || (tool?.step() && !await finishTool())) return;
  action();
});

const finder = new ToolFinder({
  say: flash,
  has(need) {
    const face = chosenFace();
    if (need === 'face') return face?.kind === 'flat';
    if (need === 'wall') return face?.kind === 'flat' && Math.abs(face.normal[2]) <= 0.99;
    if (need === 'hole') return Boolean(roundAtRim() ?? (face?.kind === 'round'));
    if (need === 'edge') return Boolean(choice?.edges);
    if (need === 'real') return Boolean(realOnes());
    return (choice?.parts?.length ?? 0) >= (need === 'parts' ? 2 : 1);
  },
  async prepare(need) {
    if (tool?.step()) await finishTool();
    const whole = need.startsWith('part');
    setPick(whole ? 'parts' : 'faces');
    // With only one part there is nothing to ask.
    if (need === 'part' && scene.parts.size === 1) choose({ parts: allParts() });
  },
});

function setPick(what) {
  if (pick === what) return;
  pick = what;
  for (const input of el('pick').querySelectorAll('input')) input.checked = input.value === what;
  choose(null);
}

function setupButtons() {
  el('done').addEventListener('click', finishTool);
  el('cancel').addEventListener('click', async () => {
    finder.forget();
    flash(null);
    link.dropPreviews();
    scene.clearPreview();
    const again = changing !== null; // cancelling a change brings the old step back
    choose(null);
    if (again) change('redo');
  });
  el('change-last').addEventListener('click', changeLast);
  button('focus', () => {
    const [part] = choice.parts;
    scene.focusOn(part);
    scene.look('corner');
    showPanel();
  });
  el('show-all').addEventListener('click', () => {
    scene.focusOn(null);
    showPanel();
  });

  button('add-box', () => { choose(null); openTool(tools.boxTool(place)); });
  button('add-cylinder', () => { choose(null); openTool(tools.cylinderTool(place)); });
  button('add-drawing', () => { choose(null); startDrawing(GROUND, null, 60); });
  // Upright, seen from the front, so that a wheel lies flat on the ground.
  button('add-spin', () => { choose(null); startDrawing(flatFrame([place(60), 0, 0], [0, -1, 0]), null, 70, 'spin'); });
  // Upright too, straight above what is there: a pipe often starts on a base.
  button('add-path', () => {
    const { min, max } = scene.bounds();
    const middle = scene.parts.size ? [0, 1].map((i) => (min[i] + max[i]) / 2) : [0, 0];
    choose(null);
    startDrawing(flatFrame([...middle, 0], [0, -1, 0]), null, 90, 'path');
  });
  button('add-real', () => {
    choose(null);
    realPanel.show(true);
    showPanel();
    document.querySelector('.panel').scrollTop = 0;
  });
  button('put-on', () => openTool(placeTool({ id: picture(choice.parts[0]).real, part: choice.parts[0] })));
  button('real-size', () => {
    const [part] = choice.parts;
    openTool(sizeTool(part, picture(part).real, picture(part).place));
  });
  button('make-room', () => openTool(roomTool([...choice.parts], choice.parts.map((id) => picture(id).real))));
  button('add-blend', () => { choose(null); startDrawing(GROUND, null, 60, 'blend'); });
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
  button('inset', () => { if (chosenFace()) openTool(tools.insetTool(choice.part, choice.face, chosenFace())); });
  button('fill', () => {
    const face = roundAtRim() ?? chosenFace();
    if (face?.kind === 'round') change('commit', { step: live.apply({ type: 'fill', part: choice.part, face: face.id }) });
  });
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
  button('move', () => openTool(tools.moveTool(parts(), box(), false)));
  button('copy', () => openTool(tools.moveTool(parts(), box(), true)));
  button('repeat', () => openTool(tools.patternTool(parts(), box())));
  button('split', () => openTool(tools.splitTool(parts(), box())));
  button('rotate', () => openTool(tools.rotateTool(parts())));
  button('mirror', () => openTool(tools.mirrorTool(parts(), box())));
  for (const type of ['join', 'cut', 'overlap', 'delete']) button(type, () => change('commit', { step: { type, parts: parts() } }));

  const back = (what) => () => { openTool(null); change(what); };
  el('undo').addEventListener('click', () => {
    // An open tool with a change: undo means "forget that change".
    if (tool?.step()) el('cancel').click();
    else back('undo')();
  });
  el('redo').addEventListener('click', back('redo'));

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

  for (const view of ['corner', 'top', 'front', 'right']) el(`view-${view}`).addEventListener('click', () => scene.look(view));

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

  setupChoice('pick', [['faces', 'Faces and edges'], ['parts', 'Whole parts']], pick, async (what) => {
    finder.forget();
    flash(null);
    if (tool?.step()) await finishTool();
    pick = what;
    choose(null);
  });
  live = new LiveMirror({
    snap: () => snap,
    box: () => scene.bounds(choice?.parts ?? (choice ? [choice.part] : undefined)),
    onChange: () => {
      if (changing) changing.mirror = live.plane;
      showGuides();
      tryTool();
    },
    copyOver: async (mirror) => {
      if (working || (tool?.step() && !await finishTool())) return;
      const chosen = choice?.parts ?? (choice ? [choice.part] : allParts());
      change('commit', { step: { type: 'symmetric', parts: chosen, mirror } });
    },
  });
  setupChoice('snap', [[0.1, '0.1 mm'], [1, '1 mm'], [5, '5 mm']], snap, (step) => { snap = step; });

  window.addEventListener('keydown', (e) => {
    const typing = e.target.matches?.('input[type="text"]');
    if (e.key === 'Enter' && tool && (typing || e.target === document.body)) finishTool();
    else if (strength.active) { if (e.key === 'Escape') strength.close(); }
    else if (e.key === 'Escape') el(drawingOn ? 'draw-cancel' : 'cancel').click();
    else if (typing || drawingOn) return;
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); el(e.shiftKey ? 'redo' : 'undo').click(); }
    else if (e.key === 'Delete' && choice?.parts) el('delete').click();
  });
}

async function start() {
  strength = new StrengthTest(scene, { onClose: showPanel });
  setupButtons();
  const saved = await loadModel().catch(() => null); // private windows may refuse
  let opened = false;
  if (saved) {
    try {
      receive(await link.ask('load', { text: saved }));
      opened = true;
    } catch (error) {
      console.error(error);
    }
  }
  if (!opened) receive(await link.ask('commit', { step: { type: 'box', width: 40, depth: 40, height: 20 } }));
  if (!opened) firstSteps.begin();
  listenForTaps();
  scene.controls.addEventListener('end', () => firstSteps.did('look'));
  scene.look('corner');
  say(null);
  el('loading').remove();
  el('project').textContent = openProject().name;
  whenAnother(() => location.reload());
  if (!saved || !opened || !(await loadRecord().catch(() => null))) save(); // the Machine page needs it too
}

start().then(keepOffline).catch((error) => {
  console.error(error);
  el('loading').textContent = `Could not start: ${error.message ?? error}`;
});
