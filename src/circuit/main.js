// main.js — the Circuit page: build a circuit, and it runs while you build.

import '../style.css';
import { undoKey } from '../ui/frame.js';
import './circuit.css';
import { FirstSteps } from '../ui/firstSteps.js';
import { putIcons } from '../ui/icons.js';
import { keepOffline } from '../ui/keepOffline.js';
import { fillChoice, setupChoice } from '../ui/choice.js';
import { saveFile } from '../ui/saveFile.js';
import { numberField } from '../ui/numberField.js';
import { sliderField, valueField } from '../ui/valueField.js';
import { CircuitView } from './circuitView.js';
import { EXAMPLES, openExample } from './examples.js';
import { freeName, pinsOf, splitPin } from './nets.js';
import { BATTERIES, GROUPS, PARTS, searchParts } from './parts.js';
import { setupPicoPanel } from './pico/panel.js';
import { PicoRunner } from './pico/runner.js';
import { arranger } from './arranger.js';
import { setupDiagram } from './diagramPage.js';
import { setupBoard } from './boardPage.js';
import { loadSettings, saveSettings } from '../machine/store.js';
import { tidy } from './tidy.js';
import { LINES, Scope } from './scope.js';
import { Simulation } from './simulation.js';
import { History, forget, takeAway, freshName, keep, keptCircuits, lastCircuit, openKept, plain, readCircuit } from './store.js';
import { sizeOf, toSvg } from './symbols.js';
import { write } from './values.js';

const el = (id) => document.getElementById(id);
const SPEEDS = [[1, 'Real'], [0.1, '10× slower'], [0.01, '100×'], [0.001, '1000×']];

putIcons();
const kept = lastCircuit();
const first = kept ?? openExample('light');
let circuit = first;
/** As a text, the way it comes back from the device, so two can be compared. */
const asKept = (c) => JSON.stringify(plain(readCircuit(plain(c))));
let known = kept && asKept(kept); // what is on this device, as far as this tab knows
// The steps are about the LED and resistor of this first example
const firstSteps = new FirstSteps('circuit', [
  { when: 'led', text: 'This circuit is running: the dots are the current. Tap the red LED to see how much it gets.' },
  { when: 'broke', text: 'Tap the resistor, press “Type”, and make it 10 Ω. Watch the LED.' },
  { when: 'undo', text: 'Too much current: it broke. Press the undo arrow at the top right.' },
  { when: 'diagram', text: 'Tap “Diagram” at the top: the same circuit, the way professionals draw it.' },
  { when: 'board', text: 'And “Board”: a circuit board that a factory can make.' },
], 'Now your own: go back to “Build”. Choose an example, or press “New” further down.');
if (!kept) firstSteps.begin();
let chosen = null;       // { part }, { wire } or null
let powered = true;
let paused = false;      // only the graph
let waiting = null;      // { pin, x, y }: a wire that ended in an empty place asks for a part
let group = GROUPS[1];
let edit = null;         // the change that is going on in a field, so typing is one undo step
let calm = 0;
const history = new History();
const sim = new Simulation();
const scope = new Scope(el('graph'));
sim.onStep = (time) => { if (!paused && scope.probes.length) scope.add(time, (pin) => sim.voltageAt(pin)); };

// ---- Changing the circuit --------------------------------------------------------------------

/** Do something to the circuit, as one step that can be undone. */
function change(what, action) {
  edit = null;
  const before = plain(circuit);
  action();
  history.add(before, what);
  refresh();
}

/** After every change: new nets, new equations, new drawing. */
function refresh() {
  sim.build(circuit);
  view.show(circuit, sim.nets);
  const pins = new Set(circuit.parts.flatMap(pinsOf));
  for (const pin of [...scope.probes]) if (!pins.has(pin)) scope.toggle(pin);
  if (chosen?.part && !circuit.parts.includes(chosen.part)) chosen = null;
  if (chosen?.wire && !circuit.wires.includes(chosen.wire)) chosen = null;
  view.chosen = chosen;
  view.mark();
  showHistory();
  showPanel();
  later();
}

/** Save a moment later, so a drag doesn't write a hundred times. */
let saving = 0;
function later() {
  clearTimeout(saving);
  saving = setTimeout(store, 400);
}
function store() {
  clearTimeout(saving);
  circuit.graph = [...scope.probes];
  const now = asKept(circuit);
  if (now === known) return; // or an old tab would write over a program that you changed on the Machine page
  known = now;
  el('saved-note').textContent = keep(circuit) ? 'Saved on this device by itself.' : 'This browser doesn’t let me save here. Use “Save as file”.';
}

/** The Machine page can change this circuit too, in another tab. If nothing is unsaved here, show what is new. */
function lookAgain() {
  circuit.graph = [...scope.probes];
  if (asKept(circuit) !== known) return;
  try {
    const there = openKept(circuit.name);
    if (asKept(there) !== known) open(there, 'It was changed on the Machine page.');
  } catch { /* deleted there: here it still is */ }
}

/** Show another circuit. Its parts are new, so everything starts from zero. */
function open(next, message) {
  if (next !== first) firstSteps.finish(); // they were about the first example
  circuit = next;
  chosen = null;
  waiting = null;
  history.clear();
  picos.stopAll();
  sim.reset();
  peaks.clear();
  diagram.reset();
  scope.probes = [];
  scope.clear();
  for (const pin of next.graph ?? []) scope.toggle(pin);
  view.cards.forEach((c) => c.remove());
  view.cards.clear();
  view.arm(null);
  el('name').value = circuit.name;
  power(true);
  refresh();
  view.fit();
  showGraph();
  if (message) flash(message);
  known = null;
  store();
}

/** Undo and redo: give the parts back their old values, but keep the ones that still exist running. */
function restore(step, word) {
  if (!step) return;
  const running = new Map(circuit.parts.map((p) => [p.id, p]));
  circuit.parts = step.circuit.parts.map((old) => {
    const now = running.get(old.id);
    if (!now || now.type !== old.type) return old;
    const same = JSON.stringify(now.values) === JSON.stringify(old.values);
    Object.assign(now.values, old.values);
    Object.assign(now, { x: old.x, y: old.y, turn: old.turn });
    if (!same) sim.devices.delete(now.id);
    return now;
  });
  circuit.wires = step.circuit.wires;
  flash(`${word}: ${step.what}`);
  if (word === 'Undone') firstSteps.did('undo');
  refresh();
}

function showHistory() {
  el('undo').disabled = !history.past.length;
  el('redo').disabled = !history.future.length;
  el('undo').setAttribute('aria-label', history.past.length ? `Undo: ${history.past.at(-1).what}` : 'Undo');
  el('redo').setAttribute('aria-label', history.future.length ? `Redo: ${history.future.at(-1).what}` : 'Redo');
}

/** Put a new part in the circuit; if a wire is waiting for it, connect that. */
function addPart(type) {
  const kind = PARTS[type];
  let part;
  const from = waiting;
  waiting = null;
  if (from) flash('');
  change(`Add ${kind.name.toLowerCase()}`, () => {
    // Next to the part you were busy with, if that is in view
    const last = chosen?.part;
    const beside = last && [last.x + 90, last.y];
    const at = from ? [from.x, from.y] : beside && view.inView(...beside) ? beside : undefined;
    const [x, y] = view.freePlace(type, at);
    part = { id: freeName(circuit.parts, kind.letter), type, x, y, turn: 0, values: { ...kind.values } };
    circuit.parts.push(part);
    if (from) {
      // The pin of the new part that is nearest to where the wire came from
      const { at: [fx, fy] } = view.pinPlace(from.pin);
      const own = Object.entries(kind.symbol.pins).sort((a, b) => Math.hypot(x + a[1][0] - fx, y + a[1][1] - fy) - Math.hypot(x + b[1][0] - fx, y + b[1][1] - fy));
      circuit.wires.push({ a: from.pin, b: `${part.id}.${own[0][0]}` });
    }
    chosen = { part };
  });
  if (circuit.parts.length < 4 && !circuit.wires.length) flash('Tap a pin of one part, then a pin of another, to connect them.');
}

function connect(a, b) {
  if (a === b) return;
  if (circuit.wires.some((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a))) { flash('These are connected already.'); return; }
  change('Connect', () => circuit.wires.push({ a, b }));
}

function removeChosen() {
  if (chosen?.part) {
    const { part } = chosen;
    change(`Delete ${part.id}`, () => {
      circuit.parts = circuit.parts.filter((p) => p !== part);
      circuit.wires = circuit.wires.filter((w) => ![w.a, w.b].some((pin) => splitPin(pin)[0] === part.id));
    });
  } else if (chosen?.wire) {
    const { wire } = chosen;
    change('Delete wire', () => { circuit.wires = circuit.wires.filter((w) => w !== wire); });
  }
}

/** A field changed. Everything typed in one go is one step for undo. */
function setValue(part, field, value) {
  const name = `${part.id}.${field.key}`;
  if (edit !== name) {
    history.add(plain(circuit), `Change ${part.id}`);
    edit = name;
    showHistory();
  }
  part.values[field.key] = value;
  // Kinds and colours are chosen when a part is made; numbers and switches are read all the time.
  sim.changed(part, field.kind === 'choice' && !['on', 'to', 'watts', 'most'].includes(field.key));
  view.show(circuit, sim.nets);
  later();
}

// ---- The view --------------------------------------------------------------------------------

const view = new CircuitView(el('view'), {
  connect,
  drop(pin, x, y) {
    waiting = { pin, x, y };
    choose(null);
    el('search').value = '';
    showPanel();
    el('add').scrollIntoView({ block: 'nearest' });
    flash('Choose a part. It gets connected to this wire.', true);
  },
  choose,
  moved() { const now = plain(circuit); history.add(moveStart ?? now, 'Move'); moveStart = null; showHistory(); later(); },
  press(part, down) { part.values.on = down; sim.changed(part); view.show(circuit, sim.nets); },
  tapPart(part) {
    // A switch works like a switch: tap it.
    if (part.type === 'switch') { edit = null; setValue(part, { key: 'on', kind: 'choice' }, !part.values.on); }
    if (part.type === 'changeover') { edit = null; setValue(part, { key: 'to', kind: 'choice' }, part.values.to === 'A' ? 'B' : 'A'); }
    choose({ part });
  },
  arm(pin) { flash(pin ? `${pinName(pin)}: now tap the pin to connect it to.` : '', Boolean(pin)); },
});
let moveStart = null;
el('view').addEventListener('pointerdown', () => { moveStart = plain(circuit); }, true);

const pinName = (pin) => { const [id, name] = splitPin(pin); return `${id}, pin ${name.replace('~', 'not ')}`; };

function choose(what) {
  if (what?.part?.type === 'led') firstSteps.did('led');
  chosen = what;
  edit = null;
  if (what) waiting = null;
  view.chosen = what;
  view.mark();
  showPanel();
  if (what) document.querySelector('.panel').scrollTop = 0;
}

let flashing = 0;
function flash(message, stay = false) {
  clearTimeout(flashing);
  el('flash').textContent = message ?? '';
  el('flash').hidden = !message;
  if (message && !stay) flashing = setTimeout(() => { el('flash').hidden = true; }, 2600);
}

function power(on) {
  powered = on;
  el('power').setAttribute('aria-pressed', on);
  el('power').querySelector('span').textContent = on ? 'On' : 'Off';
}

// ---- The panel -------------------------------------------------------------------------------

function showPanel() {
  const part = chosen?.part;
  const wire = chosen?.wire;
  el('chosen').hidden = !chosen;
  el('add-title').textContent = waiting ? `What should ${pinName(waiting.pin)} connect to?` : 'Add a part';
  el('add-cancel').hidden = !waiting;
  if (part) {
    const kind = PARTS[part.type];
    el('chosen-title').textContent = `${kind.name} ${part.type === 'ground' ? '' : part.id}`;
    el('chosen-about').textContent = kind.about;
    el('chosen-fields').replaceChildren(...kind.fields.map((field) => fieldFor(part, field)));
    if (part.type === 'button') el('chosen-fields').append(holdButton(part));
    el('chosen-graph').replaceChildren(...graphButtons(interesting(part).map((name) => `${part.id}.${name}`)));
  } else if (wire) {
    el('chosen-title').textContent = 'Wire';
    el('chosen-about').textContent = `From ${pinName(wire.a)} to ${pinName(wire.b)}.`;
    el('chosen-fields').replaceChildren();
    el('chosen-graph').replaceChildren(...graphButtons([wire.a]));
  }
  picoPanel.choose(part?.type === 'pico' ? part : null);
  el('turn').hidden = el('copy').hidden = !part;
  showParts();
  showFacts();
}

/** The pins worth showing. A Pico has 30: then only the connected ones. */
function interesting(part) {
  const { pins } = PARTS[part.type];
  return pins.length < 20 ? pins : pins.filter((pin) => sim.nets.list[sim.nets.of.get(`${part.id}.${pin}`)].pins.length > 1);
}

function fieldFor(part, field) {
  const onChange = (value) => setValue(part, field, value);
  const value = part.values[field.key];
  if (field.kind === 'slider') return sliderField({ ...field, value, onChange }).element;
  if (field.kind === 'number') return numberField({ ...field, value, onChange }).element;
  if (field.kind === 'value') return valueField({ ...field, value, step: field.sold ? 'sold' : field.step, onChange }).element;
  const box = document.createElement('div');
  if (field.options.length > 5 || field.options.some(([, name]) => name.length > 12)) {
    box.innerHTML = '<label class="picker"><span></span><select></select></label>';
    box.querySelector('span').textContent = field.label;
    const select = box.querySelector('select');
    select.append(...field.options.map(([v, name]) => new Option(name, v, false, v === value)));
    select.addEventListener('change', () => { edit = null; onChange(select.value); });
    return box.firstChild;
  }
  box.className = 'choice';
  box.setAttribute('role', 'radiogroup');
  box.setAttribute('aria-label', field.label);
  fillChoice(box, `choice-${field.key}`, field.options, value, (v) => { edit = null; onChange(v); });
  return box;
}

/** The same as pressing it on the drawing, for who can't hold a small thing. */
function holdButton(part) {
  const b = Object.assign(document.createElement('button'), { textContent: 'Hold to press' });
  const set = (on) => { part.values.on = on; b.classList.toggle('held', on); sim.changed(part); view.show(circuit, sim.nets); };
  b.style.touchAction = 'none';
  b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); set(true); });
  b.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') set(true); });
  for (const type of ['pointerup', 'pointercancel', 'keyup', 'blur']) b.addEventListener(type, () => set(false));
  b.addEventListener('contextmenu', (e) => e.preventDefault());
  return b;
}

/** Buttons that put the voltage of a pin in the graph. */
function graphButtons(pins) {
  const names = pins.filter((pin) => sim.nets.of.get(pin) !== sim.nets.zero);
  if (!names.length) return [];
  const row = Object.assign(document.createElement('div'), { className: 'chips' });
  row.append(...names.map((pin) => {
    const on = scope.probes.indexOf(pin);
    const b = Object.assign(document.createElement('button'), { textContent: chosen?.wire ? 'This wire' : splitPin(pin)[1].replace('~', 'not ') });
    b.setAttribute('aria-pressed', on >= 0);
    if (on >= 0) b.style.setProperty('--line-color', LINES[on]);
    b.addEventListener('click', () => { scope.toggle(pin); showGraph(); showPanel(); later(); });
    return b;
  }));
  const title = Object.assign(document.createElement('p'), { className: 'note', textContent: 'Show the voltage in the graph:' });
  return [title, row];
}

/** The measured numbers of what is chosen. */
function showFacts() {
  const facts = [];
  const part = chosen?.part;
  const problem = part && sim.problem(part);
  el('chosen-problem').hidden = !problem;
  if (problem) {
    if (el('chosen-problem').textContent !== problem.text) el('chosen-problem').textContent = problem.text;
    el('chosen-problem').dataset.state = problem.state;
  }
  el('replace').hidden = !part?.broken;
  if (part) {
    const m = sim.reading(part);
    const { pins } = PARTS[part.type];
    if (m && pins.length === 2) {
      facts.push(['Voltage across it', write(m.volts(pins[0], pins[1]), 'V')], ['Current through it', write(tiny(m.amps(pins[0])), 'A')]);
      if (m.watts > 1e-5 && !['battery', 'supply', 'signal'].includes(part.type)) facts.push(['Power, as heat or light', write(m.watts, 'W', 2)]);
      if (part.type === 'battery') {
        const amps = -m.amps('+');
        const hours = batteryHours(part, amps);
        if (hours) facts.push(['Lasts about', hours]);
      }
    } else if (m && part.type !== 'ground') {
      for (const pin of interesting(part)) facts.push([pin.replace('~', 'not '), `${write(tidyVolts(m.volts(pin)), 'V')} · ${write(tiny(m.amps(pin)), 'A', 2)}`]);
    }
    if (m?.device && !part.broken) facts.unshift(...PARTS[part.type].facts?.(m) ?? []);
  } else if (chosen?.wire) {
    const amps = sim.wireCurrents().get(chosen.wire) ?? 0;
    facts.push(['Voltage', write(tidyVolts(sim.voltageAt(chosen.wire.a)), 'V')], ['Current', write(Math.abs(tiny(amps)), 'A')]);
  }
  const list = el('chosen-facts');
  // Only the numbers change most of the time; then leave the elements alone
  if (list.childElementCount !== facts.length) list.replaceChildren(...facts.map(() => { const d = document.createElement('div'); d.append(document.createElement('dt'), document.createElement('dd')); return d; }));
  facts.forEach(([name, value], i) => {
    const [dt, dd] = list.children[i].children;
    if (dt.textContent !== name) dt.textContent = name;
    if (dd.textContent !== value) dd.textContent = value;
  });
}
const tiny = (amps) => (Math.abs(amps) < 1e-7 ? 0 : amps);
const tidyVolts = (v) => (Math.abs(v) < 5e-4 ? 0 : v);

function batteryHours(part, amps) {
  const { mah } = BATTERIES[part.values.kind];
  if (!mah || amps < 1e-5) return '';
  const hours = mah / 1000 / amps;
  return hours < 1 ? `${Math.max(1, Math.round(hours * 60))} minutes` : hours < 48 ? `${Math.round(hours)} hours` : hours < 24 * 700 ? `${Math.round(hours / 24)} days` : 'years';
}

function showGroups() {
  el('groups').replaceChildren(...['Examples', ...GROUPS].map((name) => {
    const b = Object.assign(document.createElement('button'), { textContent: name });
    b.setAttribute('aria-pressed', name === group && !el('search').value);
    b.addEventListener('click', () => { group = name; el('search').value = ''; showParts(); });
    return b;
  }));
}

const icon = (type) => {
  const { symbol } = PARTS[type];
  const s = sizeOf(symbol);
  const room = 4;
  return `<svg class="symbol${symbol.tall ? ' chip' : ''}" viewBox="${s.left - room} ${s.top - room} ${s.right - s.left + 2 * room} ${s.bottom - s.top + 2 * room}" aria-hidden="true">${toSvg({ draw: symbol.draw.filter(([kind, , , , , look]) => kind !== 'text' || (look === 'title' && !symbol.tall)) })}</svg>`;
};

function showParts() {
  showGroups();
  const text = el('search').value.trim();
  if (group === 'Examples' && !text) {
    el('part-list').replaceChildren(...Object.entries(EXAMPLES).map(([key, e]) => {
      const b = document.createElement('button');
      b.className = 'example';
      b.innerHTML = '<b></b><span class="note"></span>';
      b.querySelector('b').textContent = e.name;
      b.querySelector('span').textContent = e.about;
      b.addEventListener('click', () => {
        store();
        const next = openExample(key);
        next.name = freshName(next.name);
        open(next, e.name);
      });
      return b;
    }));
    return;
  }
  const types = text ? searchParts(text) : Object.keys(PARTS).filter((t) => PARTS[t].group === group);
  el('part-list').replaceChildren(...types.map((type) => {
    const b = document.createElement('button');
    b.dataset.type = type;
    b.innerHTML = `${icon(type)}<span></span>`;
    b.lastChild.textContent = PARTS[type].name;
    b.addEventListener('click', () => addPart(type));
    return b;
  }));
  if (!types.length) el('part-list').append(Object.assign(document.createElement('p'), { className: 'note', textContent: 'Nothing found. Try another word, like “light” or “switch”.' }));
}

function showGraph() {
  el('graph').hidden = !scope.probes.length;
  el('graph-lines').replaceChildren(...scope.probes.map((pin, i) => {
    const b = Object.assign(document.createElement('button'), { textContent: `${pinName(pin).replace(', pin', '')} ×` });
    b.setAttribute('aria-label', `Remove ${pinName(pin)} from the graph`);
    b.setAttribute('aria-pressed', 'true');
    b.style.setProperty('--line-color', LINES[i]);
    b.addEventListener('click', () => { scope.toggle(pin); showGraph(); if (chosen) showPanel(); later(); });
    return b;
  }));
  if (!scope.probes.length) el('graph-lines').append(Object.assign(document.createElement('p'), { className: 'note', textContent: 'Tap a part or a wire, and choose what to show here.' }));
}

const SPEED_NOTES = { 1: 'As fast as in real life.', 0.1: 'Good for quick blinking and servos.', 0.01: 'Good for sound.', 0.001: 'Good for fast switching.' };
function setSpeed(speed) {
  sim.setSpeed(speed);
  scope.setWindow(4 * speed);
  el('speed-note').textContent = SPEED_NOTES[speed];
}

/** Opening another circuit: the ones on this device. */
function showKept() {
  const list = keptCircuits().filter((c) => c.name !== circuit.name);
  el('open-list').replaceChildren(...list.map(({ name, count }) => {
    const row = Object.assign(document.createElement('div'), { className: 'line' });
    const go = Object.assign(document.createElement('button'), { className: 'grow' });
    go.textContent = `${name} · ${count} parts`;
    go.addEventListener('click', () => { store(); try { open(openKept(name)); el('open-list').hidden = true; } catch (error) { flash(error.message); } });
    const bin = Object.assign(document.createElement('button'), { textContent: 'Delete' });
    bin.setAttribute('aria-label', `Delete ${name}`);
    bin.addEventListener('click', () => {
      const back = takeAway(name);
      const undo = Object.assign(document.createElement('button'), { textContent: 'Bring it back' });
      undo.addEventListener('click', () => { if (back() === false) flash('This device has no room to bring it back.'); showKept(); });
      row.replaceChildren(Object.assign(document.createElement('p'), { className: 'note grow', textContent: `“${name}” is deleted.` }), undo);
    });
    row.append(go, bin);
    return row;
  }), ...(list.length ? [] : [Object.assign(document.createElement('p'), { className: 'note', textContent: 'No other circuits on this device yet. The examples are under “Add a part”.' })]));
}

// ---- Programs of the Picos ---------------------------------------------------------------------

const picos = new PicoRunner((id) => picoPanel.update(id));
const picoPanel = setupPicoPanel({
  runner: picos,
  power: () => { if (!powered) power(true); },
  change(part, code, whole) {
    if (whole) edit = null; // choosing another program is a step of its own
    setValue(part, { key: 'code', kind: 'code' }, code);
    if (whole) edit = null;
  },
});

// ---- Build, Diagram, Board ---------------------------------------------------------------------

let page = 'build';
const shared = {
  circuit: () => circuit, plain: () => plain(circuit), fileName, flash, changed: later,
  /** The largest current of each net so far, so that its track is wide enough. */
  amps: (nets) => { const most = new Map(); for (const [pin, a] of peaks) { const n = nets.of.get(pin); if (n !== undefined) most.set(n, Math.max(most.get(n) ?? 0, a)); } return most; },
};
const diagram = setupDiagram(shared);
const board = setupBoard(shared);
const peaks = new Map(); // pin → largest current
function notePeaks() {
  for (const part of circuit.parts) {
    const m = sim.reading(part);
    if (!m || part.type === 'ground') continue;
    for (const name of PARTS[part.type].pins) { const pin = `${part.id}.${name}`; const a = Math.abs(m.amps(name)); if (a > (peaks.get(pin) ?? 0)) peaks.set(pin, a); }
  }
}

function openPage(name) {
  firstSteps.did(name);
  page = name;
  flash('');
  document.querySelector('main').dataset.page = name;
  el('sheet').hidden = name !== 'diagram';
  el('board').hidden = name !== 'board';
  el('view').toggleAttribute('hidden', name !== 'build');
  el('alarm').hidden = true;
  document.querySelector('.panel').scrollTop = 0;
  if (name === 'diagram') diagram.show();
  if (name === 'board') board.show();
}

/** Arrange the parts neatly. Nothing else about the circuit changes. */
async function tidyUp() {
  if (!circuit.parts.length) return;
  try {
    const places = await tidy(circuit, await arranger());
    change('Tidy up', () => { for (const part of circuit.parts) Object.assign(part, places.get(part.id)); });
    view.fit();
  } catch (error) { flash(error.message); }
}

function setupButtons() {
  const click = (id, action) => el(id).addEventListener('click', action);
  click('undo', () => restore(history.back(plain(circuit)), 'Undone'));
  click('redo', () => restore(history.forward(plain(circuit)), 'Done again'));
  click('fit', () => view.fit());
  click('tidy', tidyUp);
  setupChoice('page-choice', [['build', 'Build'], ['diagram', 'Diagram'], ['board', 'Board']], page, openPage);
  click('power', () => { power(!powered); if (!powered) { picos.stopAll(); sim.reset(); refresh(); scope.clear(); } });
  click('chosen-close', () => choose(null));
  click('turn', () => { const { part } = chosen; change(`Turn ${part.id}`, () => { part.turn = (part.turn + 1) % 4; }); });
  click('copy', () => {
    const { part } = chosen;
    change(`Copy ${part.id}`, () => {
      const [x, y] = view.freePlace(part.type, [part.x + 40, part.y + 60]);
      const twin = { id: freeName(circuit.parts, PARTS[part.type].letter), type: part.type, x, y, turn: part.turn, values: { ...part.values } };
      circuit.parts.push(twin);
      chosen = { part: twin };
    });
  });
  click('delete', removeChosen);
  click('replace', () => {
    chosen.part.broken = null;
    sim.changed(chosen.part, true);
    refresh();
    flash('A new one is in. If nothing else changed, it will break again.');
  });
  click('add-cancel', () => { waiting = null; flash(''); showPanel(); });
  click('graph-pause', () => {
    paused = !paused;
    el('graph-pause').setAttribute('aria-pressed', paused);
    el('graph-pause').querySelector('span').textContent = paused ? 'Go on' : 'Pause';
  });
  click('restart', () => { picos.stopAll(); sim.reset(); scope.clear(); refresh(); power(true); flash('Started again: all capacitors are empty.'); });
  click('new', () => { store(); open({ name: freshName('My circuit'), parts: [], wires: [], graph: [] }, 'An empty circuit. Start with a battery.'); group = 'Power'; showParts(); });
  click('open', () => { el('open-list').hidden = !el('open-list').hidden; showKept(); });
  click('save-file', () => { store(); saveFile(new Blob([JSON.stringify(plain(circuit), null, 1)], { type: 'application/json' }), `${fileName()}.json`); });
  click('alarm', () => { const part = circuit.parts.find((p) => p.id === el('alarm').dataset.part); if (part) choose({ part }); });
  el('search').addEventListener('input', showParts);
  el('name').addEventListener('change', () => {
    const wanted = el('name').value.trim() || 'My circuit';
    if (wanted === circuit.name) return;
    const old = circuit.name;
    circuit.name = freshName(wanted);
    el('name').value = circuit.name;
    forget(old);
    store();
    // The machine that it drives has to find it again
    const machine = loadSettings();
    if (machine.circuit === old) saveSettings({ ...machine, circuit: circuit.name });
  });
  el('load-file').addEventListener('change', async (e) => {
    const [file] = e.target.files;
    e.target.value = '';
    if (!file) return;
    el('file-error').hidden = true;
    try {
      const next = readCircuit(await file.text());
      store();
      next.name = freshName(next.name);
      open(next, `Opened ${next.name}`);
    } catch (error) {
      el('file-error').textContent = error.message;
      el('file-error').hidden = false;
    }
  });
  setupChoice('speed', SPEEDS, 1, setSpeed);
  addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea, select') || page !== 'build') return;
    if (e.key === 'Delete' || e.key === 'Backspace') removeChosen();
    if (e.key === 'Escape') { view.arm(null); waiting = null; choose(null); }
    const back = undoKey(e);
    if (back) { e.preventDefault(); el(back).click(); }
    if (e.key === 'r' && chosen?.part && !e.ctrlKey) el('turn').click();
  });
  addEventListener('pagehide', store);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') lookAgain(); });
  addEventListener('pageshow', (e) => { if (e.persisted) lookAgain(); });
}
function fileName() { return circuit.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'circuit'; }

// ---- Running ---------------------------------------------------------------------------------

/** The most serious problem, as a button on the drawing that brings you to the part. */
function showAlarm() {
  const found = circuit.parts.map((part) => ({ part, problem: sim.problem(part) })).filter((f) => f.problem);
  found.sort((a, b) => (b.problem.state === 'bad') - (a.problem.state === 'bad'));
  const hide = !found.length || (chosen?.part === found[0].part && found.length === 1);
  el('alarm').hidden = hide;
  if (hide) return;
  const [{ part, problem }] = found;
  el('alarm').dataset.part = part.id;
  el('alarm').dataset.state = problem.state;
  const text = `${part.id}: ${problem.text.split(/(?<=[.:]) /)[0]}${found.length > 1 ? ` (+${found.length - 1})` : ''}`;
  if (el('alarm').textContent !== text) el('alarm').textContent = text;
}

let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const seconds = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!powered || document.hidden || !seconds || page !== 'build') return;
  picos.tick(sim);
  sim.advance(seconds, { millis: 9 });
  if (sim.brokeNow?.length) { const [part] = sim.brokeNow; view.show(circuit, sim.nets); flash(`${part.id} broke!`); firstSteps.did('broke'); choose({ part }); }
  view.animate(sim, seconds);
  scope.draw();
  if (now - calm < 160) return; // numbers that change 60 times a second can't be read
  calm = now;
  if (chosen) showFacts();
  notePeaks();
  showAlarm();
  el('graph-speed').textContent = sim.solver?.unsure > 0.4
    ? 'I find no clear answer for this wiring, so the numbers may be wrong. Look for a supply or two outputs connected to the same place.'
    : sim.behind < 0.85 ? `This circuit is a lot of work: it runs at ${Math.max(1, Math.round(sim.behind * 100))}% of the speed.${sim.speed === 1 && sim.behind < 0.3 ? ' To see fast signals, choose a slower speed above.' : ''}` : '';
}

setupButtons();
setSpeed(1);
openPage('build');
open(circuit);
el('loading').remove();
requestAnimationFrame(frame);
keepOffline();

// For the tests in a real browser
if (new URLSearchParams(location.search).has('test')) window.circuitPage = { view, sim, board, get circuit() { return circuit; }, get chosen() { return chosen; } };
