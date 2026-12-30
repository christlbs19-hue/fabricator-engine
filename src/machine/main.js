// main.js (machine page) — your own machine with real physics: loads it, runs it, draws it.

import '../style.css';
import './machine.css';
import { loadRecord, loadModel, saveRecord } from '../model/storage.js';
import { loadMujoco } from '../physics/loadMujoco.js';
import { setupHoldButtons } from '../ui/holdButtons.js';
import { putIcons, svgOf } from '../ui/icons.js';
import { keepOffline } from '../ui/keepOffline.js';
import { writeSteady } from '../ui/steady.js';
import { setupTabs } from '../ui/tabs.js';
import { JointPanel } from './jointPanel.js';
import { MachineScene } from './machineScene.js';
import { MachineSim } from './machineSim.js';
import { MotorPanel } from './motorPanel.js';
import { recordOf } from './record.js';
import { loadSettings, saveSettings } from './store.js';
import { steer, wheelsOf } from './wheels.js';
import { WorldPanel } from './worldPanel.js';

const CHUNK = 0.001;       // s: the shortest piece of time we calculate
const MOST_BEHIND = 0.05;  // s: more than this per picture and the machine runs slower than real time
const NUMBERS_EVERY = 0.1; // s

const el = (id) => document.getElementById(id);
const settings = loadSettings();
let mujoco = null;
let scene = null;
let sim = null;
let wheels = null;
let names = new Map(); // part id → a name that no other part has
let playing = true;
let motors = null;
let joints = null;
let world = null;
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
  const made = recordOf(parts.map(({ id, name, picture }) => ({ ...picture, id, name })));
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
  sim?.delete();
  sim = new MachineSim(mujoco, record, settings);
  names = namesOf(record);
  sim.setSlope(settings.slope);
  sim.setGrip(settings.grip);
  scene.setMachine(sim);
  if (!same) scene.look();
  motors.show(sim.drives);
  joints.show(sim.assembled, settings.joins, names);
  scene.showJoint(joints.chosen);
  world.show(sim, names);
  wheels = wheelsOf(sim);
  el('pad').hidden = !wheels;
  el('speed-box').hidden = sim.assembled.stand !== 'free';
  el('no-motors').hidden = sim.drives.length > 0;
  tell();
  sim.advance(0.002);
  scene.dirty = true;
}

/** The line on top of the panel, and what you should know about this machine. */
function tell() {
  const { joints: moving, groups, stand, stuck } = sim.assembled;
  const state = el('state');
  const count = (n, one, more) => `${n} ${n === 1 ? one : more}`;
  const stands = { free: 'It stands free.', table: 'It is screwed to the table.' }[stand];
  state.textContent = moving.length ? `${count(moving.length, 'joint', 'joints')}, ${count(sim.drives.length, 'motor', 'motors')}. ${stands}` : `Nothing in it can move. ${stands}`;
  state.dataset.state = stuck.length ? 'careful' : moving.length ? 'good' : '';
  const loose = groups.length - 1 - moving.length + sim.assembled.loops.length;
  const deep = sim.assembled.contacts.filter((c) => c.deep);
  const said = [
    ...stuck.map((j) => (j.own ? `${names.get(j.a.part.id)} can’t move: both its halves are fixed to the same parts.` : `${names.get(j.a.part.id)} can’t move against ${names.get(j.b.part.id)}: something else holds both.`)),
    ...sim.drives.filter((d) => ![...sim.assembled.contacts].some((c) => c.kind === 'fixed' && (c.a === d.piece || c.b === d.piece)) && !d.motor.linear && d.kind !== 'solenoid').map((d) => `Nothing is on the shaft of ${motors.nameOf(d)}.`),
    ...(loose > 0 && groups.length > 1 ? [`${count(loose, 'part or group is', 'parts or groups are')} not joined to the rest.`] : []),
    ...deep.slice(0, 3).map((c) => `${names.get(c.a.part.id)} and ${names.get(c.b.part.id)} are ${c.deep.toFixed(1)} mm inside each other.`),
    ...sim.built.notes,
  ];
  el('notes').hidden = !said.length;
  el('notes').replaceChildren(...said.map((text) => Object.assign(document.createElement('li'), { textContent: text })));
}

/** Something about the machine changed: build it anew. */
function again() {
  saveSettings(settings);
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
  world = new WorldPanel(settings, (what) => {
    if (what !== 'floor') return again();
    saveSettings(settings);
    sim.setSlope(settings.slope);
    sim.setGrip(settings.grip);
    scene.dirty = true;
  });
  tabs = setupTabs(document.querySelector('.tabs'), (name) => { if (sim && name !== 'tab-joints') { joints.choose(null); joints.filter(null); } });
  el('play').addEventListener('click', () => setPlaying(!playing));
  el('reset').addEventListener('click', () => { sim.reset(); motors.follow(); scene.look(); setPlaying(true); });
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
    onTap: (piece, thing) => {
      if (thing) return;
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
    const record = await loadRecord().catch(() => null);
    if (record && record.saved !== sim?.record.saved) build(record);
  };
  document.addEventListener('visibilitychange', look);
  window.addEventListener('pageshow', (e) => { if (e.persisted) look(); });
}

// ---- Running ----------------------------------------------------------------------------------

const speed = { x: null, y: null, value: 0 };

function numbers(passed) {
  writeSteady('weight', (sim.weight / 9.81) * 1000, sim.weight < 1 ? 1 : 0, ' g');
  const at = scene.middle();
  if (speed.x !== null && passed > 0) speed.value += 0.35 * (Math.hypot(at.x - speed.x, at.y - speed.y) / passed / 1000 - speed.value);
  Object.assign(speed, { x: at.x, y: at.y });
  writeSteady('speed', speed.value, 2, ' m/s');
  writeSteady('amps', sim.drives.reduce((s, d) => s + Math.abs(d.amps), 0), 2, ' A');
  motors.live();
}

function run() {
  let last = performance.now();
  let owed = 0;
  let since = 0;
  let passed = 0;
  const frame = (now) => {
    requestAnimationFrame(frame);
    const gone = Math.min((now - last) / 1000, MOST_BEHIND);
    last = now;
    if (!sim) return;
    if (playing) {
      owed += gone;
      const steps = Math.floor(owed / CHUNK);
      owed -= steps * CHUNK;
      scene.finger?.();
      if (steps) sim.advance(steps * CHUNK);
      passed += steps * CHUNK;
      if (sim.lost) { sim.reset(); motors.follow(); flash('The sums went wrong, so it starts again.'); }
      since += gone;
      if (since > NUMBERS_EVERY) { numbers(passed); since = 0; passed = 0; }
    }
    if (playing || scene.dirty) scene.draw();
  };
  requestAnimationFrame(frame);
}

async function start() {
  putIcons();
  scene = new MachineScene(el('view'));
  setup();
  const [engine, record] = await Promise.all([loadMujoco(), currentRecord()]);
  mujoco = engine;
  if (!record?.parts.length) {
    el('loading').innerHTML = '<span>There is no machine yet. Make one on the <a href="./model.html">Model page</a>: your own parts, with real servos and motors on them.</span>';
    return;
  }
  build(record);
  run();
  el('loading').remove();
  if (new URLSearchParams(location.search).has('test')) window.machine = { get sim() { return sim; }, scene };
}

start().then(keepOffline).catch((error) => {
  console.error(error);
  el('loading').textContent = `Could not start: ${error.message ?? error}`;
});
