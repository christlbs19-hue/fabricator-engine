// legPanel.js — choosing the leg tubes, and showing how hard they work.

import { MATERIALS } from '../parts/materials.js';
import { LEG_TUBES, LEG_TUBE_RANGES } from '../parts/hexapod.js';
import { ENOUGH } from '../stress/verdict.js';
import { paintLegend } from '../stress/colors.js';
import { setupSlider } from '../ui/slider.js';
import { Recent, writeSteady } from '../ui/steady.js';
import { setupChoice } from '../ui/choice.js';

const el = (id) => document.getElementById(id);
const MPA = 1e6;
const recent = new Recent(12); // a bit more than one full walking cycle
const number = (pa) => (pa < 10 * MPA ? (pa / MPA).toFixed(1) : (pa / MPA).toFixed(0));
const capital = (text) => text[0].toUpperCase() + text.slice(1);

export function setupLegPanel(sim, stress, view) {
  const tubes = { ...LEG_TUBES };
  let showMap = true;
  let scale = 'limit';
  const limit = () => MATERIALS[tubes.material].limit;

  function changeTubes(what) {
    Object.assign(tubes, what);
    const outer = tubes.diameter / 2;
    const massPerMetre = stress.setTube({ outer, wall: tubes.wall, density: MATERIALS[tubes.material].density });
    sim.setLegTubes({ radius: outer, massPerMetre });
    const total = stress.links.reduce((sum, link) => sum + link.length * massPerMetre, 0);
    const solid = tubes.wall >= outer ? ' At this wall thickness they are solid.' : '';
    el('tube-info').textContent = `All 12 tubes weigh ${Math.round(total * 1000)} g.${solid}`;
  }

  setupChoice('material', Object.entries(MATERIALS).map(([id, { name }]) => [id, name]), tubes.material,
    (material) => changeTubes({ material }));
  setupSlider('diameter', LEG_TUBE_RANGES.diameter, { unit: 'mm', scale: 1000 }, tubes.diameter,
    (diameter) => changeTubes({ diameter }));
  setupSlider('wall', LEG_TUBE_RANGES.wall, { unit: 'mm', scale: 1000, digits: 1 }, tubes.wall,
    (wall) => changeTubes({ wall }));
  setupChoice('show', [['map', 'Stress map'], ['plain', 'Plain tubes']], 'map', (what) => { showMap = what === 'map'; });
  setupChoice('colors', [['limit', 'Up to the limit'], ['fit', 'Up to the worst']], scale, (what) => { scale = what; });
  el('forget-worst').addEventListener('click', () => stress.forgetWorst());
  paintLegend(el('ramp'), el('over'));
  changeTubes({});

  // The "fit" scale grows with the worst stress so far, so the colours don't flicker.
  const fullColor = () => (scale === 'limit' ? limit() : Math.max(stress.worst.stress, 1e5));

  return {
    draw() {
      view.draw(showMap ? fullColor() : null);
    },
    /** A few times per second. Returns a warning, or null. */
    showNumbers() {
      const latest = stress.takeRecent();
      const { worst } = stress;
      if (latest.stress > 0) { // nothing new while paused
        const now = recent.add(latest.stress, latest.name).highest();
        const factor = limit() / now.value;
        writeSteady('leg-stress', now.value / MPA, now.value < 10 * MPA ? 1 : 0, ' MPa');
        if (factor > 99) el('leg-factor').textContent = 'Over 99';
        else writeSteady('leg-factor', factor, 1);
        el('leg-factor').dataset.state = factor < 1 ? 'bad' : factor < ENOUGH ? 'careful' : '';
        el('leg-name').textContent = capital(now.name);
      }
      el('leg-worst').textContent = worst.stress > 0 ? `${number(worst.stress)} MPa, ${worst.name}` : '–';
      el('half').textContent = number(fullColor() / 2);
      el('full').textContent = `${number(fullColor())} MPa`;
      if (worst.stress <= limit()) return null;
      return `Overloaded: the ${worst.name} ${MATERIALS[tubes.material].wouldFail}`;
    },
  };
}
