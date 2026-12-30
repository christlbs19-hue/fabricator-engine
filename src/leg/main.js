// main.js — starts everything and runs the loop: physics → readouts → drawing.

import '../style.css';
import { LEG_ROBOT } from '../parts/parts.js';
import { loadMujoco } from '../physics/loadMujoco.js';
import { LegSim } from '../physics/legSim.js';
import { LegScene } from '../render/scene.js';
import { setupControls } from '../ui/controls.js';
import { showReadouts } from '../ui/readouts.js';
import { putIcons } from '../ui/icons.js';
import { keepOffline } from '../ui/keepOffline.js';

putIcons();

const PHYSICS_CHUNK = 0.001; // s, two MuJoCo steps of 0.5 ms
const MAX_CATCH_UP = 0.05;   // s, see below
const READOUT_EVERY = 0.1;   // s, numbers changing faster than this are unreadable

async function start() {
  const mujoco = await loadMujoco();
  const sim = new LegSim(mujoco, LEG_ROBOT);
  const scene = new LegScene(document.getElementById('view'), mujoco, sim);
  const app = { paused: false };
  const controls = setupControls(sim, app);
  document.getElementById('loading').remove();

  let last = performance.now();
  let owed = 0; // real time that the physics has not simulated yet
  let sinceReadout = READOUT_EVERY;

  function frame(now) {
    // WHY the cap: after a slow frame (or switching tabs) we skip time instead
    // of trying to simulate it all at once, which would freeze the page.
    const elapsed = Math.min((now - last) / 1000, MAX_CATCH_UP);
    last = now;

    // Screens differ (60 Hz, 120 Hz); physics always runs in equal tiny steps.
    if (!app.paused) {
      owed += elapsed;
      const steps = Math.floor(owed / PHYSICS_CHUNK);
      sim.advance(steps * PHYSICS_CHUNK);
      owed -= steps * PHYSICS_CHUNK;
    }

    const state = sim.readState();
    sinceReadout += elapsed;
    if (sinceReadout >= READOUT_EVERY) {
      sinceReadout = 0;
      showReadouts(state);
      controls.showTargets(state);
    }
    scene.draw(state);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

start().then(keepOffline).catch((error) => {
  console.error(error);
  document.getElementById('loading').textContent = `Could not start: ${error.message ?? error}`;
});
