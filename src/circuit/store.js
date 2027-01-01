// store.js — keeps circuits on this device, checks files, and remembers steps for undo.

import { learn, specsOf } from '../library/own.js';
import { PARTS } from './parts.js';
import { pinsOf } from './nets.js';

const NOW = 'fabricator-circuit';
const ALL = 'fabricator-circuits';
const MOST = 100; // steps back

/** The part of a circuit that is worth keeping. */
export const plain = ({ name, parts, wires, graph, board }) => ({
  ...withOwn(parts),
  ...(board && { board: structuredClone(board) }), name, parts: parts.map(({ id, type, x, y, turn, values }) => ({ id, type, x, y, turn, values: { ...values } })), wires: wires.map(({ a, b }) => ({ a, b })), graph: [...(graph ?? [])],
});

/** The recipes of your own motors in it, or nothing. */
const withOwn = (parts) => { const own = specsOf(parts.map((p) => p.values?.kind)); return own && { own }; };

/** Makes a circuit out of what is in a file. Throws an Error that says what is wrong. */
export function readCircuit(text) {
  let data;
  try { data = typeof text === 'string' ? JSON.parse(text) : text; } catch { throw new Error('This is not a circuit file.'); }
  if (!Array.isArray(data?.parts) || !Array.isArray(data?.wires)) throw new Error('This is not a circuit file.');
  learn(data.own);
  const ids = new Set();
  const parts = data.parts.map((p) => {
    if (!Object.hasOwn(PARTS, p?.type)) throw new Error(`This file has a part I don’t know: “${String(p?.type).slice(0, 30)}”.`);
    const id = String(p.id);
    if (!/^[A-Z]{1,4}\d{1,4}$/.test(id) || ids.has(id)) throw new Error('This file has parts with wrong names.');
    ids.add(id);
    const kind = PARTS[p.type];
    const values = { ...kind.values };
    for (const { key, kind: type, options, min, max } of kind.fields) {
      const kept = p.values?.[key];
      const v = type === 'number' && typeof kept === 'string' && kept ? Number(kept) : kept; // the wire of a coil was a word once
      if (type === 'choice' ? options.some(([o]) => o === v) : Number.isFinite(v)) values[key] = type === 'choice' ? v : Math.min(max, Math.max(min, v));
    }
    if (typeof kind.values.code === 'string' && typeof p.values?.code === 'string') values.code = p.values.code.slice(0, 50_000);
    const near = (v) => (Number.isFinite(v) ? Math.max(-4900, Math.min(4900, Math.round(v / 10) * 10)) : 0);
    return { id, type: p.type, x: near(p.x), y: near(p.y), turn: ((Math.round(p.turn) || 0) % 4 + 4) % 4, values };
  });
  const board = readBoard(data.board, ids);
  const pins = new Set(parts.flatMap(pinsOf));
  const wires = data.wires.filter((w) => pins.has(w?.a) && pins.has(w?.b) && w.a !== w.b).map(({ a, b }) => ({ a, b }));
  return { ...(board && { board }), name: String(data.name ?? 'Circuit').slice(0, 60), parts, wires, graph: (Array.isArray(data.graph) ? data.graph : []).filter((p) => pins.has(p)).slice(0, 4) };
}

/** The kept circuit board, or null if there is something odd in it: then a new one is made. */
function readBoard(b, ids) {
  const number = (...all) => all.every((v) => Number.isFinite(v) && Math.abs(v) < 2000);
  try {
    if (!b || typeof b.key !== 'string' || !number(b.width, b.height) || b.width < 5 || b.height < 5) return null;
    const places = b.places.map(({ id, x, y, turn }) => ({ id: String(id), x, y, turn }));
    const tracks = b.tracks.map(({ net, layer, width, line }) => ({ net, layer, width, line: [...line] }));
    const vias = b.vias.map(({ net, x, y }) => ({ net, x, y }));
    const screws = b.screws.map(([x, y]) => [x, y]);
    const fine = places.every((p) => ids.has(p.id) && number(p.x, p.y) && [0, 1, 2, 3].includes(p.turn))
      && tracks.every((t) => Number.isInteger(t.net) && [0, 1].includes(t.layer) && number(t.width, ...t.line) && t.line.length === 4 && t.width > 0)
      && vias.every((v) => Number.isInteger(v.net) && number(v.x, v.y)) && screws.length <= 4 && screws.every((s) => number(...s));
    return fine ? { key: b.key, width: b.width, height: b.height, places, tracks, vias, screws } : null;
  } catch { return null; }
}

const readSafely = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
// Some browsers refuse to store things, e.g. in private windows. Then building still works.
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };

export const lastCircuit = () => { try { return readCircuit(readSafely(NOW)); } catch { return null; } };

/** Keep this circuit: as the open one, and in the list under its name. */
export function keep(circuit) {
  const data = plain(circuit);
  const all = readSafely(ALL) ?? {};
  if (data.parts.length) all[data.name] = { ...data, when: Date.now() };
  return write(NOW, data) && write(ALL, all);
}
/** Something changed in a circuit that may not be the open one, e.g. its program on the Machine page. */
export function keepChange(circuit) {
  const data = plain(circuit);
  write(ALL, { ...readSafely(ALL), [data.name]: { ...data, when: Date.now() } });
  if (readSafely(NOW)?.name === data.name) write(NOW, data);
}
/** [{ name, parts, when }], newest first. */
export const keptCircuits = () => Object.entries(readSafely(ALL) ?? {}).map(([name, c]) => ({ name, count: c.parts?.length ?? 0, when: c.when })).sort((a, b) => b.when - a.when);
export const openKept = (name) => readCircuit((readSafely(ALL) ?? {})[name]);
export function forget(name) { const all = readSafely(ALL) ?? {}; delete all[name]; write(ALL, all); }
/** The same, also if it is the open one. Gives a function that brings it back. */
export function takeAway(name) {
  const [kept, now] = [(readSafely(ALL) ?? {})[name], readSafely(NOW)];
  const open = now?.name === name;
  forget(name);
  if (open) localStorage.removeItem(NOW);
  return () => {
    const fine = !kept || write(ALL, { ...readSafely(ALL), [name]: kept });
    if (open && !localStorage.getItem(NOW)) write(NOW, now); // unless you began another one meanwhile
    return fine;
  };
}
export function freshName(wanted) {
  const all = readSafely(ALL) ?? {};
  let name = wanted;
  for (let n = 2; Object.hasOwn(all, name); n++) name = `${wanted} ${n}`;
  return name;
}

/** Undo and redo: whole circuits, because they are small. */
export class History {
  constructor() { this.clear(); }
  clear() { this.past = []; this.future = []; }
  /** before: the circuit before the change. what: its name, e.g. "Add LED". */
  add(before, what) {
    this.past.push({ circuit: before, what });
    if (this.past.length > MOST) this.past.shift();
    this.future = [];
  }
  back(now) { return this.go(this.past, this.future, now); }
  forward(now) { return this.go(this.future, this.past, now); }
  go(from, to, now) {
    const step = from.pop();
    if (!step) return null;
    to.push({ circuit: now, what: step.what });
    return step;
  }
}
