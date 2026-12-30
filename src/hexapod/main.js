// main.js (hexapod page) — runs the loop: physics → readouts → drawing.
// It works like the leg's main.js; the comments there explain the timing.

import '../style.css';
import { HEXAPOD } from '../parts/hexapod.js';
import { loadMujoco } from '../physics/loadMujoco.js';
import { HexapodSim } from '../physics/hexapodSim.js';
import { HexapodScene } from './hexapodScene.js';
import { setupControls } from './hexapodControls.js';
import { showReadouts } from './hexapodReadouts.js';
import { LegStress } from '../stress/legStress.js';
import { LegStressView } from './legStressView.js';
import { setupLegPanel } from './legPanel.js';
import { putIcons } from '../ui/icons.js';
import { keepOffline } from '../ui/keepOffline.js';

putIcons();

const PHYSICS_CHUNK = 0.001; // s
const MAX_CATCH_UP = 0.05;   // s
const READOUT_EVERY = 0.1;   // s

async function start() {
  const mujoco = await loadMujoco();
  const sim = new HexapodSim(mujoco, HEXAPOD);
  const scene = new HexapodScene(document.getElementById('view'), mujoco, sim);
  const stress = new LegStress(sim);
  const legs = setupLegPanel(sim, stress, new LegStressView(scene, stress));
  const app = { paused: false, onReset: () => stress.forgetWorst() };
  setupControls(sim, app);
  document.getElementById('loading').remove();

  let last = performance.now();
  let owed = 0;
  let sinceReadout = 0;
  let frames = 0;

  function frame(now) {
    const realTime = (now - last) / 1000;
    const elapsed = Math.min(realTime, MAX_CATCH_UP);
    last = now;
    if (!app.paused) {
      owed += elapsed;
      const steps = Math.floor(owed / PHYSICS_CHUNK);
      sim.advance(steps * PHYSICS_CHUNK);
      owed -= steps * PHYSICS_CHUNK;
    }

    const state = sim.readState();
    sinceReadout += realTime;
    frames++;
    if (sinceReadout >= READOUT_EVERY) {
      showReadouts(state, legs.showNumbers());
      document.getElementById('fps').textContent = Math.round(frames / sinceReadout);
      sinceReadout = 0;
      frames = 0;
    }
    legs.draw();
    scene.draw(state);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

start().then(keepOffline).catch((error) => {
  console.error(error);
  document.getElementById('loading').textContent = `Could not start: ${error.message ?? error}`;
});
