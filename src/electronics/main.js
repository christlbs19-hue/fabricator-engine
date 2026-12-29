// main.js (electronics page) — your Python program → virtual Pico → servo boards → physics.

import '../style.css';
import { loadMujoco } from '../physics/loadMujoco.js';
import { setupHoldButtons } from '../ui/holdButtons.js';
import { keepOffline } from '../ui/keepOffline.js';
import { WiredRobot } from './wiredRobot.js';
import { ElectronicsScene } from './electronicsScene.js';
import { PicoLink } from './picoLink.js';
import { BUTTON_PINS } from './wiring.js';
import { setupEditor } from './editor.js';
import { libraries, programs, loadCode, saveCode } from './programs.js';

const PHYSICS_CHUNK = 0.001; // s
const MAX_CATCH_UP = 0.05;   // s
const READOUT_EVERY = 0.1;   // s
const MAX_MESSAGES = 300;    // lines kept on screen
const el = (id) => document.getElementById(id);

const STATUS = {
  ready: 'Ready: press Run',
  starting: 'Starting the Pico…',
  running: 'Running',
  finished: 'Program finished. The motors keep their last position.',
  stopped: 'Stopped. The motors keep their last position.',
  error: 'Your program has a mistake: see Messages',
  stuck: 'Stuck: a loop never waits. Press Stop, then add “await asyncio.sleep_ms(20)” inside it.',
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
  const editor = setupEditor((code) => saveCode(current, code));
  const show = () => editor.set(loadCode(current));
  el('program').append(...programs.map(({ id, title }) => new Option(title, id)));
  el('program').addEventListener('change', (event) => {
    current = programs.find(({ id }) => id === event.target.value);
    show();
  });
  el('restore').addEventListener('click', () => {
    if (editor.value === current.original) return;
    if (!confirm('Throw away your changes to this program?')) return;
    saveCode(current, current.original);
    show();
  });
  el('program').value = current.id; // some browsers remember the old choice after a reload
  show();
  el('library').textContent = libraries['robot.py'];
  return editor;
}

async function start() {
  const editor = setupPrograms();
  const messages = setupMessages();
  const mujoco = await loadMujoco();
  const robot = new WiredRobot(mujoco);
  const scene = new ElectronicsScene(el('view'), mujoco, robot);
  let led = 0;

  const setStatus = (name, error) => {
    el('status').textContent = STATUS[name];
    el('status').dataset.state = name;
    el('stop').disabled = !pico.worker;
    if (error) {
      messages.add(error.text.split('\n'), 'error');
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

  el('run').addEventListener('click', () => {
    messages.clear();
    robot.forgetPulses();
    led = 0;
    pico.run(editor.value, robot.time);
  });
  el('stop').addEventListener('click', () => {
    pico.stop();
    robot.forgetPulses();
    led = 0;
    setStatus('stopped');
  });
  el('reset').addEventListener('click', () => {
    pico.powerOff();
    robot.reset();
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
    pico.tick(robot.time, pins);

    const state = { ...robot.readState(), led };
    sinceReadout += realTime;
    frames++;
    if (sinceReadout >= READOUT_EVERY) {
      const count = (list) => list.filter(Boolean).length;
      el('led').textContent = led ? 'On' : 'Off';
      el('motors-on').textContent = `${count(state.motorsOn)} of 18`;
      el('limited').textContent = count(state.motorsAtLimit);
      el('real-speed').textContent = `${(Math.round(state.speed * 100) / 100 + 0).toFixed(2)} m/s`;
      el('tilt').textContent = `${state.tiltDeg.toFixed(1)}°`;
      el('fps').textContent = Math.round(frames / sinceReadout);
      sinceReadout = 0;
      frames = 0;
    }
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
