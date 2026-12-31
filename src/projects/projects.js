// projects.js — several machines side by side, on this device.
//
// The pages always work on one machine: the open one. Its model and shapes are in the model store,
// its settings in localStorage. A project is a kept copy of all that. Opening another one first puts
// the open one away, so nothing is ever overwritten.
//
// WHY an id for the open project: the same site can be open in two tabs. A tab that still shows the
// old machine must not write it over the new one (see belongs() and whenAnother()).

import { freshName as freshCircuit, keepChange, keep as openCircuit, openKept, readCircuit } from '../circuit/store.js';
import { packRecord, unpackRecord } from '../machine/record.js';
import { loadSettings, saveSettings } from '../machine/store.js';
import { change, read } from '../model/storage.js';

const OPEN = 'fabricator-project'; // { id, name }, in localStorage because other tabs hear about it at once
const LIST = 'projects';           // [{ id, name, saved, from }], in the model store
const FIRST = { id: 'first', name: 'My machine' };

/** The open project. Before there were projects, there was one machine: that is "first". */
export function openProject() {
  try {
    const { id, name } = JSON.parse(localStorage.getItem(OPEN)) ?? FIRST;
    return id && name ? { id: String(id), name: String(name) } : FIRST;
  } catch { return FIRST; }
}
const setOpen = ({ id, name }) => localStorage.setItem(OPEN, JSON.stringify({ id, name }));

const freshId = () => `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;

let mine = openProject().id; // the project this tab was opened with
/** Is this tab still showing the open project? If not, it must not save. */
export const belongs = () => openProject().id === mine;
/** Another tab opened another project: this one has to load it too. */
export function whenAnother(act) {
  const look = () => { if (!belongs()) act(); };
  addEventListener('storage', (e) => { if (e.key === OPEN) look(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') look(); });
  addEventListener('pageshow', look);
}

/** [{ id, name, saved, from, picture, open }], the open one first, then the newest. Without the open one if it is empty. */
export async function projects() {
  const [list, model, now] = [await read(LIST) ?? [], await read('current'), openProject()];
  const all = list.filter((p) => p.id !== now.id).sort((a, b) => b.saved - a.saved);
  if (model) all.unshift({ from: list.find((p) => p.id === now.id)?.from, saved: Date.now(), ...now, open: true });
  return Promise.all(all.map(async (p) => ({ ...p, picture: await read(`picture ${p.id}`) })));
}

/** The open machine as one thing: { model, record, settings, circuit }. */
async function contentNow() {
  const settings = loadSettings();
  let circuit = null;
  try { if (settings.circuit) circuit = openKept(settings.circuit); } catch { /* it was deleted */ }
  return { model: await read('current'), record: await read('machine'), settings, circuit };
}
const contentOf = async (id) => (id === openProject().id ? contentNow() : read(`project ${id}`));

/** Puts the open project away: { key: value } to write. */
async function away() {
  const now = openProject();
  const content = await contentNow();
  const list = (await read(LIST) ?? []).filter((p) => p.id !== now.id);
  if (!content.model) return { list, entries: {} };
  const from = (await read(LIST) ?? []).find((p) => p.id === now.id)?.from;
  return { list: [...list, { ...now, from, saved: Date.now() }], entries: { [`project ${now.id}`]: content } };
}

/** Its circuit: the one in the list of circuits if it is still there, or its own copy. Gives its name. */
function bringCircuit({ circuit, settings }) {
  if (!circuit) return null;
  let kept = null;
  try { kept = openKept(settings.circuit); } catch { /* deleted, or never there */ }
  if (!kept) keepChange({ ...circuit, name: settings.circuit });
  openCircuit(kept ?? { ...circuit, name: settings.circuit }); // the Circuit page shows it too
  return settings.circuit;
}

async function show(project, content, { list, entries }) {
  await change({
    ...entries,
    [LIST]: [...list.filter((p) => p.id !== project.id), { ...project, saved: Date.now() }],
    current: content.model ?? undefined,
    machine: content.record ? { ...content.record, saved: Date.now() } : undefined, // a new time: pages look at it
  });
  saveSettings({ ...content.settings, circuit: bringCircuit(content) });
  setOpen(project);
  mine = project.id;
}

/** Work on another project from now on. */
export async function open(id) {
  if (id === openProject().id) return;
  const put = await away();
  const project = put.list.find((p) => p.id === id);
  const content = await read(`project ${id}`);
  if (!project || !content) throw new Error('This project isn’t there any more.');
  await show(project, content, put);
}

/**
 * A new project, open at once. content: { model, record, settings, circuit }, or nothing for an empty one.
 * from: the id of the machine that came with the page.
 */
export async function add(wanted, content, from) {
  const put = await away();
  const taken = new Set([...put.list, openProject()].map((p) => p.name));
  let name = wanted.slice(0, 60);
  for (let n = 2; taken.has(name); n++) name = `${wanted.slice(0, 55)} ${n}`;
  const settings = { ...content?.settings };
  if (content?.circuit) settings.circuit = freshCircuit(content.circuit.name); // never over one of yours
  const project = { id: freshId(), name, ...(from && { from }) };
  await show(project, { ...content, settings }, put);
  return project;
}

export async function rename(id, name) {
  const list = await read(LIST) ?? [];
  const wanted = name.trim().slice(0, 60);
  if (!wanted) return;
  await change({ [LIST]: list.map((p) => (p.id === id ? { ...p, name: wanted } : p)) });
  if (id === openProject().id) setOpen({ id, name: wanted });
}

/** Deletes one. Its circuit stays in the list of the Circuit page. Gives a way back. */
export async function forget(id) {
  if (id === openProject().id) return forgetOpen();
  const list = await read(LIST) ?? [];
  const keys = [`project ${id}`, `picture ${id}`];
  const [project, picture] = await Promise.all(keys.map(read));
  await change({ [LIST]: list.filter((p) => p.id !== id), [keys[0]]: undefined, [keys[1]]: undefined });
  return async () => change({ [LIST]: [...(await read(LIST) ?? []).filter((p) => p.id !== id), list.find((p) => p.id === id)], [keys[0]]: project, [keys[1]]: picture });
}

/** The open one: an empty machine takes its place, so the pages have something to work on. */
async function forgetOpen() {
  const now = openProject();
  const { list, entries } = await away();
  const [entry, picture] = [list.find((p) => p.id === now.id), await read(`picture ${now.id}`)];
  const empty = { id: freshId(), name: FIRST.name };
  await change({ [LIST]: list.filter((p) => p.id !== now.id), [`project ${now.id}`]: undefined, [`picture ${now.id}`]: undefined, current: undefined, machine: undefined });
  saveSettings({});
  setOpen(empty);
  mine = empty.id;
  return async () => {
    if (!entry) return;
    await change({ ...entries, [LIST]: [...(await read(LIST) ?? []).filter((p) => p.id !== now.id), entry], [`picture ${now.id}`]: picture });
    if (openProject().id === empty.id && !await read('current')) await open(now.id); // as it was, unless you began another one
  };
}

// ---- Files ------------------------------------------------------------------------------------

/** Everything of a project as text, to keep it somewhere else or to open it on another device. */
export async function toFile({ id, name }) {
  const { record, ...content } = await contentOf(id);
  return JSON.stringify({ fabricator: 'project', version: 1, name, ...content, record: record && packRecord(record) });
}

/** A file of a project, or a machine that comes with the page. */
export function fromFile(text) {
  let data = null;
  try { data = JSON.parse(text); } catch { /* below */ }
  if (typeof data?.model !== 'string' || !Array.isArray(data.record?.parts)) throw new Error('This is not a project of this page.');
  return { name: String(data.name ?? 'Machine'), model: data.model, record: unpackRecord(data.record), settings: { ...data.settings, ...(data.tryThis && { tip: String(data.tryThis) }) }, circuit: data.circuit ? readCircuit(data.circuit) : null };
}

// ---- Pictures -----------------------------------------------------------------------------------

/** Keeps a small picture of the open project. canvas: just drawn, in this very moment. */
export function keepPicture(canvas) {
  if (!belongs() || !canvas.width) return;
  const small = document.createElement('canvas');
  [small.width, small.height] = [360, 225];
  const scale = Math.max(360 / canvas.width, 225 / canvas.height);
  const [w, h] = [canvas.width * scale, canvas.height * scale];
  small.getContext('2d').drawImage(canvas, (360 - w) / 2, (225 - h) / 2, w, h);
  change({ [`picture ${mine}`]: small.toDataURL('image/jpeg', 0.8) }).catch(() => {});
}
