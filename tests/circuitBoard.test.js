// circuitBoard.test.js — the diagram, the KiCad files, the boards and the files for the factory.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ELK from 'elkjs/lib/elk.bundled.js';
import { circuit } from './circuitHelp.js';
import { autoBoard, trackAgain } from '../src/circuit/autoBoard.js';
import { check, dice, holesOf, listParts } from '../src/circuit/board.js';
import { EXAMPLES, openExample } from '../src/circuit/examples.js';
import { factoryFiles } from '../src/circuit/gerber.js';
import { kicadBoard } from '../src/circuit/kicadBoard.js';
import { kicadSchematic } from '../src/circuit/kicadSchematic.js';
import { freeName, pinsOf } from '../src/circuit/nets.js';
import { advice, shoppingList, toCsv } from '../src/circuit/partsList.js';
import { PARTS } from '../src/circuit/parts.js';
import { drawSchematic, netsFromDrawing, powerNets, readsRight } from '../src/circuit/schematic.js';
import { schematicSvg } from '../src/circuit/schematicSvg.js';
import { tidy } from '../src/circuit/tidy.js';
import { zip } from '../src/circuit/zip.js';

const elk = new ELK();
const keys = Object.keys(EXAMPLES);

/** Any parts, any wires: finds mistakes that sensible circuits don't show. */
function randomCircuit(seed) {
  const r = dice(seed);
  const pick = (list) => list[Math.floor(r() * list.length)];
  const parts = [];
  for (let i = 2 + Math.floor(r() * 12); i > 0; i--) {
    const type = r() < 0.35 ? pick(['battery', 'supply', 'ground', 'resistor']) : pick(Object.keys(PARTS));
    parts.push({ id: freeName(parts, PARTS[type].letter), type, x: Math.round(r() * 30) * 20, y: Math.round(r() * 20) * 20, turn: Math.floor(r() * 4), values: { ...PARTS[type].values } });
  }
  const pins = parts.flatMap(pinsOf);
  const wires = Array.from({ length: Math.floor(pins.length * (0.4 + r() * 0.8)) }, () => ({ a: pick(pins), b: pick(pins) })).filter((w) => w.a !== w.b);
  return { name: `Random ${seed}`, parts, wires };
}

/** Brackets must match, or KiCad refuses the file. Ignores what is between quotes. */
const balanced = (text) => { let deep = 0; for (const c of text.replace(/"(\\.|[^"\\])*"/g, '')) { if (c === '(') deep++; if (c === ')' && --deep < 0) return false; } return deep === 0; };

test('the diagram connects exactly what the circuit connects', async () => {
  for (const c of [...keys.map(openExample), ...Array.from({ length: 60 }, (_, i) => randomCircuit(i + 1))]) {
    const sheet = await drawSchematic(c, elk);
    assert.ok(readsRight(sheet), c.name);
    assert.equal(sheet.parts.length, c.parts.filter((p) => p.type !== 'ground').length);
    assert.ok(balanced(kicadSchematic(sheet)), `${c.name}: KiCad file`);
  }
});

test('the check of the diagram notices a line in the wrong place', async () => {
  const sheet = await drawSchematic(openExample('timer'), elk);
  assert.ok(!readsRight({ ...sheet, lines: sheet.lines.slice(1) }));
  assert.ok(netsFromDrawing(sheet).length > 3);
});

test('names with special signs are safe in the picture', async () => {
  const c = openExample('light');
  c.name = '<script>&"';
  const svg = schematicSvg(await drawSchematic(c, elk));
  assert.ok(!svg.includes('<script'));
});

test('tidying keeps every part and puts none on top of another', async () => {
  for (const key of keys) {
    const c = openExample(key);
    const places = await tidy(c, elk);
    assert.equal(places.size, c.parts.length);
    const spots = [...places.values()].map((p) => `${p.x},${p.y}`);
    assert.equal(new Set(spots).size, spots.length, key);
  }
});

test('every example gets a board without open connections or mistakes', () => {
  for (const key of keys) {
    const c = openExample(key);
    const { board, list, result } = autoBoard(c);
    assert.deepEqual([result.open, result.problems], [[], []], key);
    assert.ok(balanced(kicadBoard(board, list, powerNets(c, list.nets), c.name)), key);
  }
});

test('the check of the board notices a missing track, one that is too close, and parts on top of each other', () => {
  const { board, list } = autoBoard(openExample('timer'));
  assert.ok(check({ ...board, tracks: [] }, list).open.length > 5);
  const [first] = board.tracks;
  const other = board.places.flatMap(holesOf).find((h) => h.net !== null && h.net !== first.net);
  const wrong = { ...first, line: [first.line[0], first.line[1], other.x, other.y] };
  assert.ok(check({ ...board, tracks: [...board.tracks, wrong] }, list).problems.some((p) => p.includes('too close')));
  const [a, b, ...rest] = board.places;
  assert.ok(check({ ...board, places: [a, { ...b, x: a.x, y: a.y }, ...rest] }, list).problems.some((p) => p.includes('overlap')));
});

test('new tracks after moving a part', () => {
  const c = openExample('light');
  const { board } = autoBoard(c);
  const moved = { ...board, tracks: [], vias: [], places: board.places.map((p, i) => (i ? p : { ...p })) };
  assert.deepEqual(trackAgain(c, moved).result.open, []);
});

test('strong currents get wide tracks', () => {
  const c = openExample('motor');
  const plain = listParts(c);
  const net = plain.nets.of.get('M1.2');
  assert.ok(listParts(c, new Map([[net, 2]])).widths.get(net) > plain.widths.get(net));
});

test('the factory files: units, every hole once, everything inside the board', () => {
  const { board } = autoBoard(openExample('chaser'));
  const files = factoryFiles(board, 'x');
  assert.equal(Object.keys(files).length, 8);
  for (const [name, text] of Object.entries(files)) {
    if (name.endsWith('.drl')) { assert.match(text, /^M48/); assert.match(text, /METRIC/); assert.match(text, /M30\s*$/); continue; }
    assert.match(text, /%MOMM\*%/); assert.match(text, /M02\*\s*$/);
    for (const [, x, y] of text.matchAll(/^X(-?\d+)Y(-?\d+)D0[123]\*$/gm)) {
      assert.ok(x >= 0 && x <= board.width * 1e6 && y >= 0 && y <= board.height * 1e6, `${name}: ${x}, ${y}`);
    }
  }
  const holes = [...files['x.drl'].matchAll(/^X.*Y.*$/gm)].length;
  assert.equal(holes, board.places.flatMap(holesOf).length + board.vias.length);
});

test('the zip file can be opened', () => {
  const data = zip({ 'a.txt': 'hello', 'µ/b.txt': new Uint8Array([1, 2, 3]) });
  const view = new DataView(data.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(new TextDecoder().decode(data.slice(35, 40)), 'hello');
  assert.equal(view.getUint32(14, true), 0x3610a686); // the known checksum of "hello"
  assert.equal(view.getUint16(data.length - 12, true), 2);
});

test('shopping list and advice', () => {
  const list = shoppingList(openExample('chaser'));
  assert.equal(list.reduce((s, r) => s + r.count, 0), 13);
  assert.match(toCsv(openExample('chaser')), /DIP-16/);
  const has = (c, text) => assert.ok(advice(c).some((a) => a.text.includes(text)), `${text}: ${JSON.stringify(advice(c))}`);
  has(openExample('timer'), '100 nF');
  has(circuit({ BT1: ['battery'], R1: ['resistor'] }, 'BT1.+-R1.1'), 'not connected');
  has(circuit({ BT1: ['battery'], BT2: ['battery'] }, 'BT1.+-BT2.+ BT1.−-BT2.−'), 'plus to plus');
  const motor = openExample('motor');
  assert.ok(!advice(motor).some((a) => a.text.includes('coil')));
  motor.parts = motor.parts.filter((p) => p.id !== 'D1');
  motor.wires = motor.wires.filter((w) => !w.a.startsWith('D1.') && !w.b.startsWith('D1.'));
  has(motor, 'coil');
});
