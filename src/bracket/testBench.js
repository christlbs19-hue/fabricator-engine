// testBench.js — the stress test on the bracket page: controls, live numbers and colours.
//
// Two speeds: a new SHAPE goes to the background worker (rough answer first, then fine).
// A new FORCE, material or direction only multiplies what we already have, so it is live.

import { MATERIALS } from '../parts/materials.js';
import { FORCE_RANGE, EXAGGERATE_RANGE, TEST_START } from '../parts/brackets.js';
import { judge } from '../stress/verdict.js';
import { COLORS, OVER } from '../stress/stressView.js';
import { setupSlider } from '../ui/slider.js';
import { setupChoice } from '../ui/choice.js';

const el = (id) => document.getElementById(id);
const MPA = 1e6;
const show = (mpa) => (mpa < 10 ? mpa.toFixed(1) : mpa.toFixed(0));
const COLOR_NOTES = {
  limit: 'The lightest blue is the material’s limit. Red is above it.',
  fit: 'The lightest blue is the highest stress right now. Good for finding weak spots.',
};

export function setupTestBench(scene, size, onMaterial) {
  const test = { ...TEST_START };
  const { stress } = scene;
  const worker = new Worker(new URL('../stress/stressWorker.js', import.meta.url), { type: 'module' });
  let asked = 0;
  let answer = null; // the newest result, and whether it is the fine one
  let showMap = true;

  function update() {
    if (!answer) return;
    const material = MATERIALS[test.material];
    const { force, direction } = test;
    const result = judge(answer.results[direction], force, material, answer.size.length);
    const fullColor = test.colors === 'limit' ? material.limit : Math.max(result.stress, 1);
    const { drawnSmaller } = stress.update({
      direction, force, stiffness: material.stiffness, exaggerate: test.exaggerate, fullColor, bending: result.bending,
    });
    scene.draw();

    // While only the rough answer is there, say so.
    const about = answer.fine ? '' : '≈ ';
    el('peak').textContent = `${about}${show(result.stress / MPA)} MPa`;
    // Rounded down: 0.97 must not look like a safe 1.0.
    el('factor').textContent = result.factor > 99 ? 'Over 99' : `${about}${(Math.floor(result.factor * 10) / 10).toFixed(1)}`;
    el('factor').dataset.state = result.factor < 1 ? 'bad' : result.factor < 2 ? 'careful' : '';
    el('bending').textContent = `${about}${(result.bending * 1000).toFixed(result.bending < 0.01 ? 2 : 0)} mm`;
    if (el('verdict').textContent !== result.text) el('verdict').textContent = result.text;
    el('verdict').dataset.state = result.state;
    el('smaller').hidden = !drawnSmaller;

    el('half').textContent = show(fullColor / 2 / MPA);
    el('full').textContent = `${show(fullColor / MPA)} MPa`;
    const here = stress.touchedStress(force);
    el('touched').textContent = here === null ? 'Tap the bracket to read the stress there'
      : `Here: ${show(here / MPA)} MPa, ${Math.round((here / material.limit) * 100)}% of the limit`;
  }

  // Once per frame is enough, however fast the finger moves.
  let waiting = false;
  const change = (what) => {
    Object.assign(test, what);
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      update();
    });
  };

  const fail = (text) => {
    el('verdict').textContent = `The stress calculation stopped: ${text}`;
    el('verdict').dataset.state = 'bad';
  };
  const sizes = new Map(); // the size that belongs to each question
  worker.onerror = (event) => fail(event.message || 'could not load');
  worker.onmessage = ({ data }) => {
    if (data.error) return fail(data.error);
    // A rough answer for a slightly older size is still welcome: the map keeps moving.
    answer = { ...data, size: sizes.get(data.id) };
    for (const id of sizes.keys()) if (id < data.id) sizes.delete(id);
    stress.setShape(answer, answer.size);
    if (showMap) scene.showStress(true);
    update();
  };

  setupChoice('direction', [['down', 'Down'], ['sideways', 'Sideways'], ['pull', 'Pull']], test.direction,
    (direction) => change({ direction }));
  setupSlider('force', FORCE_RANGE, { unit: 'N' }, test.force, (force) => change({ force }));
  setupChoice('material', Object.entries(MATERIALS).map(([id, { name }]) => [id, name]), test.material, (material) => {
    size.material = MATERIALS[material];
    onMaterial();
    change({ material });
  });
  setupSlider('exaggerate', EXAGGERATE_RANGE, { unit: '×' }, test.exaggerate, (exaggerate) => change({ exaggerate }));
  setupChoice('show', [['map', 'Stress map'], ['shape', 'Plain part']], 'map', (what) => {
    showMap = what === 'map';
    el('legend').hidden = !showMap;
    scene.showStress(showMap && answer !== null);
  });
  const explain = () => { el('colors-note').textContent = COLOR_NOTES[test.colors]; };
  setupChoice('colors', [['limit', 'Up to the limit'], ['fit', 'Fit to stress']], test.colors, (colors) => {
    change({ colors });
    explain();
  });
  explain();
  scene.listenForTaps((ray) => {
    if (!showMap || !answer) return;
    stress.touch(ray);
    change({});
  });
  el('ramp').style.background = `linear-gradient(to right, ${COLORS.join(', ')})`;
  el('over').style.background = OVER;

  return {
    shapeChanged() {
      const { length, width, thickness, holeDiameter, cornerRadius, holeInset } = size;
      const question = { length, width, thickness, holeDiameter, cornerRadius, holeInset };
      sizes.set(++asked, question);
      worker.postMessage({ id: asked, size: question });
    },
  };
}
