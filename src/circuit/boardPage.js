// boardPage.js — the Board view: a real circuit board, made from the circuit.
//
// The first board is made by itself. Then you can move and turn parts; after every change the
// tracks are drawn again and everything is measured.

import { saveFile } from '../ui/saveFile.js';
import { fillChoice } from '../ui/choice.js';
import { FOOTPRINTS } from './footprints.js';
import { STEP, bodyOf, check, listParts, trim } from './board.js';
import { boardSvg, partName } from './boardSvg.js';
import { factoryFiles } from './gerber.js';
import { kicadBoard } from './kicadBoard.js';
import { showLists } from './diagramPage.js';
import { toCsv } from './partsList.js';
import { Paper } from './paper.js';
import { powerNets } from './schematic.js';
import { zip } from './zip.js';

const el = (id) => document.getElementById(id);

/** What a board depends on. If this is the same, an old board still fits the circuit. */
export const boardKey = ({ parts, nets }) => JSON.stringify([parts.map((p) => [p.id, p.type, p.foot, p.nets]), nets.list.map((n) => n.pins.length)]);

/** page: { circuit(), fileName(), flash(text, stay), amps(nets), changed() } */
export function setupBoard(page) {
  let board = null;
  let result = null;
  let list = null;
  let look = 'finished';
  let chosen = null;
  let owner = null; // the circuit this board belongs to
  let variant = 0;
  let past = [];
  let future = [];
  let worker = null;
  let job = 0;
  let waiting = null; // the job that is going on
  const paper = new Paper(el('board'), {
    grab(x, y, scale) {
      const place = placeAt(x, y, scale);
      if (!place || waiting?.whole) return null;
      const start = { x: place.x, y: place.y };
      const before = copy();
      choose(place.id);
      return {
        move(dx, dy) {
          place.x = Number((start.x + Math.round(dx / STEP) * STEP).toFixed(4));
          place.y = Number((start.y + Math.round(dy / STEP) * STEP).toFixed(4));
          draw(true);
        },
        end(done) {
          if (!done) Object.assign(place, start);
          if (place.x === start.x && place.y === start.y) { draw(); return; }
          remember(before);
          settle();
        },
      };
    },
    tap(x, y, scale) { choose(placeAt(x, y, scale)?.id ?? null); },
  });

  /** The part under the finger; small parts are a bit larger than they look. */
  function placeAt(x, y, scale) {
    if (!board) return null;
    const found = board.places.map((p) => {
      const [l, t, r, b] = bodyOf(p);
      const far = Math.hypot(Math.max(l - x, 0, x - r), Math.max(t - y, 0, y - b)) * scale;
      return { p, far, size: (r - l) * (b - t) };
    }).filter(({ far }) => far < 14).sort((a, b) => a.far - b.far || a.size - b.size);
    return found[0]?.p ?? null;
  }

  const copy = () => structuredClone({ ...board, places: board.places.map(({ id, x, y, turn }) => ({ id, x, y, turn })) });
  function remember(before) { past.push(before); if (past.length > 60) past.shift(); future = []; }
  function restore(from, to) {
    const step = from.pop();
    if (!step) return;
    to.push(copy());
    place(step);
    result = check(board, list);
    draw();
    keep();
  }
  /** Take over the places (and tracks) of a kept board. */
  function place(kept) {
    const where = new Map(kept.places.map((p) => [p.id, p]));
    board = { ...kept, title: page.circuit().name, places: list.parts.map((p) => ({ ...p, ...where.get(p.id) })) };
  }
  const keep = () => { page.circuit().board = { ...copy(), key: boardKey(list) }; page.changed(); };

  /** After moving: let the edge follow, then draw the tracks again. */
  function settle() {
    const old = board;
    board = { ...trim(board), title: old.title, tracks: [], vias: [] };
    // Keep the picture still under the finger although the corner of the board has moved
    const [dx, dy] = [board.places[0].x - old.places[0].x, board.places[0].y - old.places[0].y];
    paper.left -= dx * paper.scale;
    paper.top -= dy * paper.scale;
    ask({ board }, false);
    draw();
  }

  function ask(what, whole) {
    worker?.terminate(); // an older question isn't interesting any more
    worker = new Worker(new URL('./boardWorker.js', import.meta.url), { type: 'module' });
    const id = ++job;
    waiting = { id, whole };
    status();
    const stop = (text) => { waiting = null; worker?.terminate(); worker = null; el('board-state').textContent = text; el('board-state').dataset.state = 'bad'; };
    worker.onerror = () => stop('The board couldn’t be made. Try again.');
    worker.onmessage = ({ data }) => {
      if (data.id !== job) return;
      if (data.progress) { waiting.text = `${data.progress.step}…${data.progress.part ? ` ${Math.round(data.progress.part * 100)}%` : ''}`; status(); return; }
      if (data.error) { stop(`The board couldn’t be made: ${data.error}`); return; }
      waiting = null;
      worker.terminate();
      worker = null;
      board = { ...data.board, title: page.circuit().name };
      result = data.result;
      draw();
      if (whole) paper.fit();
      keep();
    };
    worker.postMessage({ id, circuit: page.plain(), amps: page.amps(list.nets), screws: el('screws').checked, ...what });
  }

  function make() {
    choose(null);
    if (board) remember(copy());
    ask({ variant: variant++ }, true);
  }

  function show() {
    const circuit = page.circuit();
    list = listParts(circuit);
    showLists(circuit);
    const empty = !list.parts.length;
    el('board-tools').classList.toggle('empty', empty);
    if (empty) { board = null; paper.show('<p></p>', 100, 100); el('board-size').textContent = ''; el('board-state').textContent = 'Nothing to put on a board yet. Add parts under “Build”.'; el('board-state').dataset.state = ''; return; }
    const kept = circuit.board;
    if (waiting && owner === circuit) return;
    if (board && kept && kept.key === boardKey(list) && owner === circuit) { draw(); return; }
    past = []; future = []; variant = 0; chosen = null; owner = circuit;
    choose(null);
    if (kept && kept.key === boardKey(list)) {
      place(kept);
      el('screws').checked = board.screws.length > 0;
      result = check(board, list);
      draw();
      paper.fit();
      return;
    }
    // The same parts, but other wires: they stay where you put them
    const same = kept && list.parts.every((p) => kept.places.some((k) => k.id === p.id)) && kept.places.length === list.parts.length;
    if (same) { place(kept); ask({ board: { ...board, tracks: [], vias: [] } }, false); draw(); paper.fit(); return; }
    board = null;
    ask({ variant: variant++ }, true);
  }

  function hits() {
    const bad = new Set();
    board.places.forEach((p, i) => board.places.slice(0, i).forEach((o) => {
      const [a, b] = [bodyOf(p), bodyOf(o)];
      if (Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0.01 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.01) { bad.add(p.id); bad.add(o.id); }
    }));
    return bad;
  }

  function draw(dragging = false) {
    if (!board) return;
    const shown = dragging || waiting ? { ...board, tracks: [], vias: [] } : board;
    paper.show(boardSvg(shown, { look, chosen, hits: hits() }), board.width, board.height);
    status();
  }

  function choose(id) {
    chosen = id;
    const p = board?.places.find((q) => q.id === id);
    el('board-chosen').hidden = !p;
    if (p) { el('board-chosen-name').textContent = partName(p); el('board-chosen-note').textContent = `${FOOTPRINTS[p.foot].name}. Drag it to move it.`; }
    if (board) draw();
  }

  /** One line that says if this board can be made. */
  function status() {
    const out = el('board-state');
    el('board-undo').disabled = !past.length || Boolean(waiting);
    el('board-redo').disabled = !future.length || Boolean(waiting);
    for (const id of ['save-factory', 'save-kicad-pcb']) el(id).disabled = !board || Boolean(waiting);
    if (waiting) { out.dataset.state = ''; out.textContent = waiting.text ?? 'Drawing tracks…'; return; }
    if (!board || !result) return;
    el('board-size').textContent = `${Math.round(board.width * 10) / 10} × ${Math.round(board.height * 10) / 10} mm, 2 sides, ${board.places.length} parts`;
    const { problems, open } = result;
    out.dataset.state = open.length || problems.length ? 'bad' : 'good';
    out.textContent = !open.length && !problems.length ? '✓ Everything is connected, and all distances are fine for a factory.'
      : [open.length && `${open.length} connection${open.length === 1 ? '' : 's'} found no way (${open.slice(0, 3).map((o) => o.join(' to ')).join(', ')}). Give the parts more room, or try “Another layout”.`,
        problems.length && `${problems[0]}${problems.length > 1 ? `, and ${problems.length - 1} more` : ''}.`].filter(Boolean).join(' ');
  }

  fillChoice(el('board-look'), 'board-look', [['finished', 'Finished'], ['copper', 'Copper']], look, (v) => { look = v; el('copper-note').hidden = v !== 'copper'; draw(); });
  el('board-again').addEventListener('click', make);
  el('screws').addEventListener('change', make);
  el('board-undo').addEventListener('click', () => restore(past, future));
  el('board-redo').addEventListener('click', () => restore(future, past));
  el('fit-board').addEventListener('click', () => paper.fit());
  el('board-turn').addEventListener('click', () => {
    const p = board.places.find((q) => q.id === chosen);
    if (!p) return;
    remember(copy());
    // Turn around the middle, not around the first hole
    const middle = () => { const [l, t, r, b] = bodyOf(p); return [(l + r) / 2, (t + b) / 2]; };
    const [x, y] = middle();
    p.turn = (p.turn + 1) % 4;
    const [nx, ny] = middle();
    p.x = Number((p.x + Math.round((x - nx) / STEP) * STEP).toFixed(4));
    p.y = Number((p.y + Math.round((y - ny) / STEP) * STEP).toFixed(4));
    settle();
  });
  const save = (id, name, make2) => el(id).addEventListener('click', () => {
    if (!board) return;
    saveFile(new Blob([make2()]), `${page.fileName()}${name}`);
    if (result.open.length || result.problems.length) page.flash('Saved, but this board still has the problems listed here.');
  });
  save('save-factory', '-factory.zip', () => zip({ ...factoryFiles(board, page.fileName()), [`${page.fileName()}-parts.csv`]: toCsv(page.circuit()), 'READ ME.txt': readMe(board) }));
  save('save-kicad-pcb', '.kicad_pcb', () => kicadBoard(board, list, powerNets(page.circuit(), list.nets), page.circuit().name));
  return { show, get board() { return board; }, get result() { return result; }, get busy() { return Boolean(waiting); } };
}

const readMe = (board) => `Files for a circuit board, made with Fabricator Engine.

Size: ${board.width} x ${board.height} mm. Layers: 2. Thickness: 1.6 mm. Copper: 35 um.
Smallest distance between copper: 0.2 mm. Thinnest track: 0.4 mm. Smallest hole: 0.4 mm.

  .gtl / .gbl   copper on top / at the bottom
  .gts / .gbs   where the green lacquer stays open, top / bottom
  .gto          print on top
  .gko          the edge of the board
  .drl          holes

At most factories you upload this whole .zip. Look at their preview before you order:
the outline, the holes and the text must look like the picture in Fabricator Engine.
Check the legs of your own parts too: the same part can be sold in different shapes.
`;
