// main.js (bracket page) — sliders → exact shape → mass, picture and STL file.

import '../style.css';
import { BRACKET, BRACKET_RANGES } from '../parts/brackets.js';
import { loadCad } from '../cad/loadCad.js';
import { buildBracket, bracketMass, bracketMesh, bracketSTL } from '../cad/bracket.js';
import { BracketScene } from './bracketScene.js';
import { keepOffline } from '../ui/keepOffline.js';

const MM = 1000; // the screen shows mm, the code uses metres
const el = (id) => document.getElementById(id);

function setupSlider(name, size, onChange) {
  const input = el(name);
  const range = BRACKET_RANGES[name];
  const toMM = (metres) => Number((metres * MM).toFixed(3)); // hides rounding dust like 4.000000001
  const show = () => (el(`${name}-value`).textContent = `${input.value} mm`);
  Object.assign(input, { min: toMM(range.min), max: toMM(range.max), step: toMM(range.step) });
  input.value = toMM(size[name]);
  input.disabled = false;
  show();
  input.addEventListener('input', () => {
    size[name] = Number(input.value) / MM;
    show();
    onChange();
  });
}

function saveFile(blob, filename) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000); // give the download time to start
}

async function start() {
  const cad = await loadCad();
  const scene = new BracketScene(el('view'));
  const size = { ...BRACKET }; // our own copy, so the catalogue never changes
  let shape = null;

  function rebuild() {
    const began = performance.now();
    const next = buildBracket(cad, size);
    // The CAD engine has its own memory, which JavaScript doesn't clean up promptly.
    shape?.delete();
    shape = next;
    scene.showPart(bracketMesh(shape));
    el('mass').textContent = `${(bracketMass(cad, shape, size.material) * 1000).toFixed(1)} g`;
    el('build-time').textContent = `${Math.round(performance.now() - began)} ms`;
  }

  // WHY wait for the next frame: a finger can move a slider several times per
  // frame. Building once per frame, with the newest value, avoids a backlog.
  let waiting = false;
  function requestRebuild() {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      rebuild();
    });
  }

  for (const name of Object.keys(BRACKET_RANGES)) setupSlider(name, size, requestRebuild);
  rebuild();

  el('download').addEventListener('click', () => {
    rebuild(); // in case a slider moved a moment ago
    const mm = (metres) => Number((metres * MM).toFixed(1));
    saveFile(bracketSTL(shape),
      `bracket-${mm(size.length)}x${mm(size.width)}x${mm(size.thickness)}mm-hole${mm(size.holeDiameter)}.stl`);
  });
  el('download').disabled = false;
  el('loading').remove();
}

start().then(keepOffline).catch((error) => {
  console.error(error);
  el('loading').textContent = `Could not start: ${error.message ?? error}`;
});
