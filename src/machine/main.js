// main.js (machine page) — your own machine with real physics: loads it, runs it, draws it.

import '../style.css';
import './machine.css';
import { keepMaterial, loadRecord, loadModel, saveRecord } from '../model/storage.js';
import { loadMujoco } from '../physics/loadMujoco.js';
import { belongs, keepPicture, openProject, whenAnother } from '../projects/projects.js';
import { setupHoldButtons } from '../ui/holdButtons.js';
import { putIcons, svgOf } from '../ui/icons.js';
import { keepOffline } from '../ui/keepOffline.js';
import { writeSteady } from '../ui/steady.js';
import { setupTabs } from '../ui/tabs.js';
import { BenchPanel } from './benchPanel.js';
import { JointPanel } from './jointPanel.js';
import { LoadPanel, share as shown } from './loadPanel.js';
import { MachineScene } from './machineScene.js';
import { MachineSim } from './machineSim.js';
import { MagnetPanel, slowness } from './magnetPanel.js';
import { MotorPanel } from './motorPanel.js';
import { ProgramPanel } from './programPanel.js';
import { recordOf } from './record.js';
import { loadSettings, saveSettings as keepSettings } from './store.js';
import { steer, wheelsOf } from './wheels.js';
import { WorldPanel } from './worldPanel.js';

const CHUNK = 0.001;       // s: the shortest piece of time we calculate
const MOST_BEHIND = 0.05;  // s: more than this per picture and the machine runs slower than real time
const NUMBERS_EVERY = 0.1; // s
const CALCULATE = [13, 30]; // ms per picture for a machine with a circuit: more, and the picture stutters. The second if drawing is slow anyway

const el = (id) => document.getElementById(id);
const settings = loadSettings();
/** Not when another tab opened another machine meanwhile: these settings are for the old one. */
const saveSettings = () => { if (belongs()) keepSettings(settings); };
let mujoco = null;
let scene = null;
let sim = null;
let wheels = null;
let names = new Map(); // part id → a name that no other part has
let playing = true;
let motors = null;
let magnets = null;
let bench = null;
let measuring = false; // the machine stands still while a copy of it is tried out
let joints = null;
let world = null;
let program = null;
let load = null;
let tabs = null;

// ---- Loading and building -----------------------------------------------------------------

/** What the Model page saved. An old model has no record yet: then the CAD engine makes it once. */
async function currentRecord() {
  const record = await loadRecord().catch(() => null);
  if (record) return record;
  const text = await loadModel().catch(() => null);
  if (!text) return null;
  el('loading').textContent = 'Reading your model for the first time…';
  const { ModelLink } = await import('../model/modelLink.js');
  const link = new ModelLink();
  const { parts } = await link.ask('load', { text });
  link.worker.terminate();
  const made = recordOf(parts.map(({ id, name, of, holds, material, picture }) => ({ ...picture, id, name, of, holds, material })));
  await saveRecord(made).catch(() => {});
  return made;
}

/** "Wheel 65 mm" twice becomes "Wheel 65 mm 1" and "Wheel 65 mm 2". */
function namesOf({ parts }) {
  const count = Map.groupBy(parts, (p) => p.name);
  return new Map(parts.map((p) => [p.id, count.get(p.name).length > 1 ? `${p.name}, ${count.get(p.name).indexOf(p) + 1}` : p.name]));
}

function build(record) {
  const same = sim && record === sim.record;
  program.drive.close();
  sim?.delete();
  sim = new MachineSim(mujoco, record, settings);
  names = namesOf(record);
  bumped.clear();
  sim.setSlope(settings.slope);
  sim.setGrip(settings.grip);
  scene.setMachine(sim);
  if (!same) scene.look();
  motors.show(sim.drives);
  magnets.show(sim, names);
  bench.show(sim, names);
  joints.show(sim.assembled, settings.joins, names);
  scene.showJoint(joints.chosen);
  wheels = wheelsOf(sim);
  world.show(sim, names, wheels);
  program.show(sim, names, wheels);
  load.show(sim, names);
  el('speed-box').hidden = sim.assembled.stand !== 'free';
  el('no-motors').hidden = sim.drives.length > 0 || Boolean(sim.magnets?.coils.length);
  tell();
  sim.advance(0.002);
  scene.dirty = true;
}

/** What nothing connects with the largest part of the machine, not even a joint: lists of part ids. */
function looseGroups() {
  const { tree } = sim.assembled;
  const above = new Map(tree.map((t) => [t.piece, t.parent]));
  const root = (piece) => { let p = piece; while (above.get(p)) p = above.get(p); return p; };
  const sets = [...Map.groupBy(tree, (t) => root(t.piece)).values()].map((list) => [...new Set(list.map((t) => t.piece.part.id))]);
  return sets.sort((a, b) => b.length - a.length).slice(1);
}

/** The line on top of the panel, and what you should know about this machine. */
function tell() {
  const { joints: moving, stand, stuck } = sim.assembled;
  const state = el('state');
  const count = (n, one, more) => `${n} ${n === 1 ? one : more}`;
  const stands = { free: 'It stands free.', table: 'It is screwed to the table.' }[stand];
  const coils = sim.magnets?.coils.length ?? 0;
  const driven = [sim.drives.length || !coils ? count(sim.drives.length, 'motor', 'motors') : '', coils ? count(coils, 'coil', 'coils') : ''].filter(Boolean).join(', ');
  state.textContent = moving.length ? `${count(moving.length, 'joint', 'joints')}, ${driven}. ${stands}` : `Nothing in it can move. ${stands}`;
  state.dataset.state = stuck.length ? 'careful' : moving.length ? 'good' : '';
  const loose = looseGroups();
  const deep = sim.assembled.contacts.filter((c) => c.deep);
  const said = [
    ...stuck.map((j) => (j.own ? `${names.get(j.a.part.id)} can’t move: both its halves are fixed to the same parts.` : `${names.get(j.a.part.id)} can’t move against ${names.get(j.b.part.id)}: something else holds both.`)),
    ...sim.drives.filter((d) => ![...sim.assembled.contacts].some((c) => c.kind === 'fixed' && (c.a === d.joint.b || c.b === d.joint.b)) && !d.motor.linear && d.kind !== 'solenoid').map((d) => `Nothing is on the shaft of ${motors.nameOf(d)}.`),
    ...loose.slice(0, 4).map((parts) => `${parts.slice(0, 3).map((p) => names.get(p)).join(', ')}${parts.length > 3 ? ' and more' : ''} ${parts.length > 1 ? 'are' : 'is'} not joined to the rest.`),
    ...(loose.length > 4 ? [`${loose.length - 4} more are not joined either.`] : []),
    ...deep.slice(0, 3).map((c) => `${names.get(c.a.part.id)} and ${names.get(c.b.part.id)} are ${c.deep.toFixed(1)} mm inside each other.`),
    ...[...bumped].filter(([, times]) => times >= JAMS).map(([text]) => `${text}. If you didn’t want that, make room there on the Model page.`),
    ...sim.built.notes,
  ];
  el('notes').hidden = !said.length;
  el('notes').replaceChildren(...said.map((text) => Object.assign(document.createElement('li'), { textContent: text })));
}

// Parts that jam each other: { names: how many times in a row }. WHY say it: a motor that is blocked
// looks like one that is too weak, or like a mistake in the program.
const bumped = new Map();
const JAMS = 3; // looks in a row, each NUMBERS_EVERY
function lookForBumps() {
  const now = new Set();
  for (const { a, b, force } of sim.bumps()) {
    if (force < Math.max(1, 0.05 * sim.weight)) continue;
    const text = `${names.get(a.part.id)} bumps into ${names.get(b.part.id)}`;
    now.add(text);
    bumped.set(text, (bumped.get(text) ?? 0) + 1);
    if (bumped.get(text) === JAMS) { flash(`${text}.`); tell(); }
  }
  for (const [text, times] of bumped) if (times < JAMS && !now.has(text)) bumped.delete(text);
}

/** Who drives now: the circuit, or you with the sliders. */
function mode(driven) {
  el('pad').hidden = !wheels || driven;
  el('volts-box').hidden = !driven;
  el('driven-note').hidden = !driven;
  motors.lock(driven);
  magnets.lock(driven);
  motors.follow();
  pace = 1;
}

/** Back to the start: the machine, and the program with it. */
function reset() {
  sim.reset();
  bumped.clear();
  tell();
  load.again();
  program.restart();
  motors.follow();
}

/** Something about the machine changed: build it anew. */
function again() {
  saveSettings();
  build(sim.record);
}

let quiet = 0;
function flash(text) {
  clearTimeout(quiet);
  el('flash').hidden = !text;
  el('flash').textContent = text ?? '';
  if (text) quiet = setTimeout(() => { el('flash').hidden = true; }, 2600);
}

function setPlaying(yes) {
  playing = yes;
  el('play').innerHTML = svgOf(yes ? 'pause' : 'play');
  el('play').setAttribute('aria-label', yes ? 'Pause' : 'Go on');
}

// ---- The buttons ----------------------------------------------------------------------------

function setup() {
  motors = new MotorPanel(el('motors'), { onUse: () => setPlaying(true) });
  magnets = new MagnetPanel({ settings, save: saveSettings, scene, onUse: () => setPlaying(true), free: () => {
    settings.stand = 'free';
    again();
    flash('It stands free now, so that it can crawl.');
  } });
  bench = new BenchPanel({
    settings, save: saveSettings, mujoco: () => mujoco, pause: (yes) => { measuring = yes; },
    used: () => { magnets.show(sim, names); setPlaying(true); },
  });
  joints = new JointPanel({
    onChoose: (joint) => scene.showJoint(joint),
    onChange: (id, setting) => {
      if (setting) settings.joins[id] = setting;
      else delete settings.joins[id];
      again();
    },
    onBelt: (id, on) => {
      if (on) delete settings.noBelts[id];
      else settings.noBelts[id] = true;
      again();
    },
  });
  program = new ProgramPanel({ settings, save: saveSettings, say: flash, mode, play: () => setPlaying(true) });
  world = new WorldPanel(settings, (what) => {
    if (what !== 'floor') return again();
    saveSettings();
    sim.setSlope(settings.slope);
    sim.setGrip(settings.grip);
    scene.dirty = true;
  }, (part, material) => {
    part.material = material;
    delete settings.materials[part.id]; // from before parts had their own
    again();
    if (belongs()) keepMaterial(part.id, material).catch((error) => flash(`Not saved on this device: ${error.message}`));
  });
  load = new LoadPanel({ scene, say: flash, settings, save: saveSettings });
  tabs = setupTabs(document.querySelector('.tabs'), (name) => {
    if (sim && name !== 'tab-joints') { joints.choose(null); joints.filter(null); }
    load.open(name);
  });
  el('give-program').addEventListener('click', () => { tabs.open('tab-program'); program.make(); });
  el('play').addEventListener('click', () => setPlaying(!playing));
  el('reset').addEventListener('click', () => { reset(); scene.look(); setPlaying(true); });
  el('view-corner').addEventListener('click', () => scene.look());
  const ways = { forward: [1, 0], back: [-1, 0], left: [0, 1], right: [0, -1] };
  setupHoldButtons(Object.keys(ways), (held) => {
    if (!wheels) return;
    const sum = [...held].reduce((s, name) => [s[0] + ways[name][0], s[1] + ways[name][1]], [0, 0]);
    if (held.size) setPlaying(true);
    steer(wheels, ...sum);
    motors.follow();
  });
  scene.listen({
    canPull: () => true,
    onPull: () => setPlaying(true),
    onTap: (piece, thing, hit) => {
      if (thing) return;
      if (load.colored) {
        load.tapped(piece?.part);
        const share = piece && scene.shareAt(hit);
        if (piece) flash(share === null ? names.get(piece.part.id) : `${names.get(piece.part.id)}: ${shown(share)} of its limit here`);
        return;
      }
      joints.filter(piece);
      joints.choose(null);
      if (!piece) return;
      scene.showJoint({ a: piece, b: null });
      flash(names.get(piece.part.id));
    },
  });
  // Coming back from the Model page: is there a newer machine?
  const look = async () => {
    if (document.visibilityState !== 'visible') return;
    if (!belongs()) return; // the page loads again, see whenAnother
    settings.circuit = loadSettings().circuit; // it may have a new name
    const record = await loadRecord().catch(() => null);
    if (record && record.saved !== sim?.record.saved) build(record);
    else if (sim) program.lookAgain();
  };
  document.addEventListener('visibilitychange', look);
  window.addEventListener('pageshow', (e) => { if (e.persisted) look(); });
  whenAnother(() => location.reload());
}

// ---- Running ----------------------------------------------------------------------------------

const speed = { x: null, y: null, value: 0 };

function numbers(passed) {
  writeSteady('weight', (sim.weight / 9.81) * 1000, sim.weight < 1 ? 1 : 0, ' g');
  const at = scene.middle();
  if (speed.x !== null && passed > 0) speed.value += 0.35 * (Math.hypot(at.x - speed.x, at.y - speed.y) / passed / 1000 - speed.value);
  Object.assign(speed, { x: at.x, y: at.y });
  writeSteady('speed', speed.value, 2, ' m/s');
  const supply = program.drive.machine?.supply;
  writeSteady('amps', supply ? supply.amps : sim.drives.reduce((s, d) => s + Math.abs(d.amps), 0) + (sim.magnets?.coils ?? []).reduce((s, c) => s + Math.abs(c.coil.amps), 0), 2, ' A');
  el('finger-box').hidden = !sim.pull?.goal;
  if (sim.pull?.goal) writeSteady('finger', sim.pull.force, sim.pull.force < 10 ? 1 : 0, ' N');
  if (supply) writeSteady('volts', supply.volts, 1, ' V');
  const real = pace / slow();
  el('pace-box').hidden = real > 0.85;
  writeSteady('pace', real * 100, real < 0.095 ? 1 : 0, '%');
  motors.live();
  magnets.live();
  program.live();
  if (passed > 0) lookForBumps();
}

let pace = 1; // how fast time goes in the machine: 1 is as fast as it should
/** Coils switch faster than you can see, so machines with them can run slowed down. */
const slow = () => (sim.magnets ? slowness(settings.slow, sim.magnets.tempo) : 1);

function run() {
  let last = performance.now();
  let owed = 0;
  let since = 0;
  let passed = 0;
  let busy = false;
  const after = (did, gone) => {
    passed += did;
    pace += 0.04 * (Math.min(1, (did * slow()) / gone) - pace);
    if (sim.lost) { reset(); flash('The sums went wrong, so it starts again.'); }
    since += gone;
    if (since > NUMBERS_EVERY) { numbers(passed); since = 0; passed = 0; }
    scene.dirty = true;
  };
  const frame = (now) => {
    requestAnimationFrame(frame);
    if (!sim) { last = now; return; }
    load.live(now);
    if (scene.dirty) scene.draw();
    bench.draw();
    if (busy) return; // the program still calculates
    const gone = Math.min((now - last) / 1000, MOST_BEHIND);
    last = now;
    if (!playing || measuring) { owed = 0; return; }
    owed += gone / slow();
    const chunk = sim.magnets ? CHUNK / 10 : CHUNK;
    const steps = Math.floor(owed / chunk);
    owed -= steps * chunk;
    if (!steps) return;
    scene.finger?.();
    if (!program.driven) {
      after(advance(steps * chunk), gone);
      return;
    }
    busy = true;
    const mine = sim;
    program.drive.advance(steps * chunk, Math.min(CALCULATE[1], Math.max(CALCULATE[0], 700 * gone)))
      .then((did) => { if (sim === mine) after(did, gone); })
      .catch((error) => { console.error(error); flash(`The circuit stopped: ${error.message}`); setPlaying(false); })
      .finally(() => { busy = false; });
  };
  requestAnimationFrame(frame);
}

/** As far as there is time for: a slow device then shows it slower still, instead of standing still. */
function advance(seconds) {
  if (!sim.magnets) { sim.advance(seconds); return seconds; }
  const until = performance.now() + CALCULATE[0];
  let did = 0;
  while (did < seconds - 1e-9 && performance.now() < until) { const part = Math.min(0.0005, seconds - did); sim.advance(part); did += part; }
  return did;
}

async function start() {
  putIcons();
  scene = new MachineScene(el('view'));
  setup();
  const [engine, record] = await Promise.all([loadMujoco(), currentRecord()]);
  mujoco = engine;
  if (!record?.parts.length) {
    el('loading').innerHTML = '<span>There is no machine yet.<br />Start with <a href="./index.html#machines">one that already works</a>, or make your own on the <a href="./model.html">Model page</a>.</span>';
    return;
  }
  build(record);
  run();
  el('loading').remove();
  el('project').textContent = openProject().name;
  el('tip').hidden = !settings.tip;
  el('tip-text').textContent = settings.tip ?? '';
  el('tip-done').addEventListener('click', () => { delete settings.tip; saveSettings(); el('tip').hidden = true; });
  setTimeout(() => { scene.draw(); keepPicture(el('view')); }, 700);
  if (new URLSearchParams(location.search).has('test')) window.machine = { get sim() { return sim; }, get pace() { return pace; }, scene, program, load };
}

start().then(keepOffline).catch((error) => {
  console.error(error);
  el('loading').textContent = `Could not start: ${error.message ?? error}`;
});
