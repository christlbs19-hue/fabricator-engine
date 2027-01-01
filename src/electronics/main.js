// main.js (electronics page) — your Python program → virtual Pico → servo boards → physics.

import '../style.css';
import { loadMujoco } from '../physics/loadMujoco.js';
import { setupHoldButtons } from '../ui/holdButtons.js';
import { Recent, writeSteady } from '../ui/steady.js';
import { putIcons } from '../ui/icons.js';
import { keepOffline } from '../ui/keepOffline.js';
import { WiredRobot } from './wiredRobot.js';
import { ElectronicsScene } from './electronicsScene.js';
import { PicoLink } from './picoLink.js';
import { BUTTON_PINS } from './wiring.js';
import { setupEditor } from './editor.js';
import { setupPowerPanel } from './powerPanel.js';
import { setupTabs } from '../ui/tabs.js';
import { libraries, programs, loadCode, saveCode } from './programs.js';

putIcons();
const speeds = new Recent();
const tilts = new Recent();

const PHYSICS_CHUNK = 0.001; // s
const MAX_CATCH_UP = 0.05;   // s
const READOUT_EVERY = 0.1;   // s
const MAX_MESSAGES = 300;    // lines kept on screen
const el = (id) => document.getElementById(id);

// [colour of the dot, text]
const STATUS = {
  ready: ['', 'Ready: press Run'],
  starting: ['careful', 'Starting the Pico…'],
  running: ['good', 'Running'],
  finished: ['', 'Program finished. The motors keep their last position.'],
  stopped: ['', 'Stopped. The motors keep their last position.'],
  error: ['bad', 'Your program has a mistake: see Messages'],
  stuck: ['bad', 'Stuck: a loop never ends. Press Stop and look at your loops.'],
  restarting: ['careful', 'The Pico lost power and is restarting…'],
  noPower: ['bad', 'The Pico has no power'],
};

function setupMessages() {
  const box = el('messages');
  const add = (lines, className) => {
    const atBottom = box.scrollTop + box.clientHeight > box.scrollHeight - 30;
    for (const line of lines) {
      const row = document.createElement('div');
      row.textContent = line || ' ';
      if (className) row.className = className;
      box.append(row);
    }
    while (box.childElementCount > MAX_MESSAGES) box.firstChild.remove();
    if (atBottom) box.scrollTop = box.scrollHeight; // don't pull you away from older lines
  };
  return { add, clear: () => box.replaceChildren() };
}

/** Choosing, editing and restoring programs. Works before the physics has loaded. */
function setupPrograms() {
  let current = programs[0];
  let replaced = null; // what "Restore original" took away
  const editor = setupEditor((code) => saveCode(current, code));
  const show = () => { editor.set(loadCode(current)); el('restore').textContent = replaced?.id === current.id && loadCode(current) === current.original ? 'Bring my changes back' : 'Restore original'; };
  el('program').append(...programs.map(({ id, title }) => new Option(title, id)));
  el('program').addEventListener('change', (event) => {
    current = programs.find(({ id }) => id === event.target.value);
    show();
  });
  el('restore').addEventListener('click', () => {
    // A second press brings your own version back, so it needn't ask
    const mine = editor.value;
    if (mine !== current.original) replaced = { id: current.id, mine };
    else if (replaced?.id !== current.id) return;
    saveCode(current, mine === current.original ? replaced.mine : current.original);
    show();
  });
  el('program').value = current.id; // some browsers remember the old choice after a reload
  show();
  el('library').textContent = libraries['robot.py'];
  return editor;
}

async function start() {
  const tabs = setupTabs(document.querySelector('.tabs'));
  const editor = setupPrograms();
  const messages = setupMessages();
  const mujoco = await loadMujoco();
  const robot = new WiredRobot(mujoco);
  const scene = new ElectronicsScene(el('view'), mujoco, robot);
  let led = 0;
  // The program stored on the Pico. Like a real one, it runs again after a power loss,
  // even if it had already finished. Stop, Reset or a mistake clears it.
  let wanted = null;
  let hadPower = true;
  let current = 'ready';

  const showStatus = () => {
    const { fuseBlown, flat } = robot.power;
    let [color, text] = STATUS[current];
    if (flat) [color, text] = ['bad', 'The battery is empty. Raise Charge under Power.'];
    else if (fuseBlown) [color, text] = ['bad', 'The fuse blew: too much current for too long. Replace it under Power.'];
    if (el('status').textContent === text) return; // don't repeat it to screen readers
    el('status').textContent = text;
    el('status').dataset.state = color;
  };
  const setStatus = (name, error) => {
    current = name;
    if (name === 'error') wanted = null;
    el('stop').disabled = wanted === null || name === 'finished';
    showStatus();
    if (error) {
      messages.add(error.text.split('\n'), 'error');
      tabs.open('tab-code');
      if (error.line) editor.showLine(error.line);
    }
  };
  const pico = new PicoLink(libraries, {
    print: (lines) => messages.add(lines),
    status: setStatus,
    changes: (list) => {
      robot.sendPulses(list);
      if (list.length) led = list.at(-1).led;
    },
  });

  /** No power means no Pico. When the power is back it starts your program again. */
  function checkPower() {
    const { picoOn, picoDiedAt } = robot.power;
    if (picoOn === hadPower) return;
    hadPower = picoOn;
    if (!picoOn) {
      pico.powerOff();
      led = 0;
      messages.add([`⚡ Only ${picoDiedAt.toFixed(1)} V left for the Pico: it switched off`], 'event');
      setStatus(wanted === null ? 'noPower' : 'restarting');
    } else if (wanted !== null) {
      messages.add(['Pico restarted: your program begins again'], 'event');
      pico.run(wanted, robot.time);
    } else {
      setStatus('ready');
    }
  }

  const powerPanel = setupPowerPanel(robot, {
    onReplaceFuse: () => robot.power.replaceFuse(),
  });

  el('run').addEventListener('click', () => {
    messages.clear();
    robot.forgetPulses();
    led = 0;
    wanted = editor.value;
    if (robot.power.picoOn) pico.run(wanted, robot.time);
    else setStatus('restarting');
  });
  el('stop').addEventListener('click', () => {
    wanted = null;
    pico.stop();
    robot.forgetPulses();
    led = 0;
    setStatus('stopped');
  });
  el('reset').addEventListener('click', () => {
    wanted = null;
    pico.powerOff();
    robot.reset();
    hadPower = robot.power.picoOn;
    led = 0;
    setStatus('ready');
  });
  const held = setupHoldButtons(Object.keys(BUTTON_PINS), () => {});

  setStatus('ready');
  el('run').disabled = false;
  el('loading').remove();

  // The rest is the same loop as on the other pages.
  let last = performance.now();
  let owed = 0;
  let sinceReadout = 0;
  let frames = 0;

  function frame(now) {
    const realTime = (now - last) / 1000;
    last = now;
    owed += Math.min(realTime, MAX_CATCH_UP);
    const steps = Math.floor(owed / PHYSICS_CHUNK);
    robot.advance(steps * PHYSICS_CHUNK);
    owed -= steps * PHYSICS_CHUNK;

    const pins = {};
    for (const [name, pin] of Object.entries(BUTTON_PINS)) pins[pin] = held.has(name) ? 1 : 0;
    checkPower();
    pico.tick(robot.time, { pins, ...robot.readSensors() });

    const state = { ...robot.readState(), led };
    sinceReadout += realTime;
    frames++;
    if (sinceReadout >= READOUT_EVERY) {
      const count = (list) => list.filter(Boolean).length;
      el('led').textContent = led ? 'On' : 'Off';
      el('motors-on').textContent = `${count(state.motorsOn)} of 18`;
      el('limited').textContent = count(state.motorsAtLimit);
      writeSteady('real-speed', speeds.add(state.speed).average(), 2, ' m/s');
      writeSteady('tilt', tilts.add(state.tiltDeg).average(), 1, '°');
      el('fps').textContent = Math.round(frames / sinceReadout);
      powerPanel.showNumbers(state);
      showStatus();
      sinceReadout = 0;
      frames = 0;
    }
    powerPanel.draw(steps * PHYSICS_CHUNK);
    scene.draw(state);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

start().then(keepOffline).catch((error) => {
  console.error(error);
  el('loading').textContent = `Could not start: ${error.message ?? error}`;
  el('status').textContent = 'Could not start';
});
