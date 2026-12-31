// files.js — "Everything on this device": all that you made, in one list, and how to delete it.
//
// WHY one list: a machine is kept by the start page, a circuit by the Circuit page, an actuator by the
// Model page. Whoever wants to tidy up should not have to know that.
// Nothing is gone at once: every line offers to bring it back, until you leave this page.

import { keptCircuits, takeAway } from '../circuit/store.js';
import { keptSpecs } from '../library/own.js';
import { loadSettings } from '../machine/store.js';
import { forgetPart, keepPart, loadActuators } from '../model/storage.js';
import { forget, openProject, projects } from '../projects/projects.js';

const el = (id) => document.getElementById(id);
const make = (tag, props = {}, ...inside) => { const e = Object.assign(document.createElement(tag), props); e.append(...inside); return e; };
const day = (time) => (time ? new Date(time).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const PROGRAM = 'fabricator.program.';
const SURE = 3000; // ms that "Really?" waits

/** Python programs for the six-legged robot that are not as they came. */
function programs() {
  const keys = Object.keys(localStorage).filter((k) => k.startsWith(PROGRAM)).sort();
  return keys.map((key) => ({
    name: key.slice(PROGRAM.length), about: () => 'Your changes. Deleting them brings the first version back',
    remove: async () => { const code = localStorage.getItem(key); localStorage.removeItem(key); return async () => localStorage.setItem(key, code); },
  }));
}

/** [{ title, list: [{ name, about, remove }] }]. about(): what is true now. remove() gives a function that brings it back. */
async function everything() {
  const [machines] = await Promise.all([projects(), loadActuators()]);
  const uses = (circuit) => loadSettings().circuit === circuit;
  return [
    { title: 'Machines', one: 'machine', list: machines.map(({ id, name, saved }) => ({ name, about: () => (openProject().id === id ? 'Open now' : `Last used ${day(saved)}`), remove: () => forget(id) })) },
    { title: 'Circuits', one: 'circuit', list: keptCircuits().map(({ name, count, when }) => ({
      name, about: () => [`${count} ${count === 1 ? 'part' : 'parts'}`, uses(name) ? `“${openProject().name}” uses it` : day(when)].filter(Boolean).join(' · '), remove: async () => takeAway(name) })) },
    { title: 'Your own motors and actuators', one: 'part', list: keptSpecs().map((spec) => ({
      name: spec.name, about: () => (spec.parts ? `Actuator, ${spec.parts.length} parts. Machines that use it keep it` : 'Motor. Machines that use it keep it'), remove: async () => { await forgetPart(spec.id); return () => keepPart(spec); } })) },
    { title: 'Changed robot programs', one: 'program', list: programs() },
  ].filter((g) => g.list.length);
}

/** run(action): one thing at a time, and it says what goes wrong. cards(): shows the cards above again. */
export async function showFiles(run, cards) {
  const all = [];
  // What is open, and what it uses, may be different after every change
  const changed = async () => { await cards(); for (const row of all) row.look(); };
  const groups = await everything();
  el('files').hidden = !groups.length;
  el('file-groups').replaceChildren(...groups.map(({ title, one, list }) => {
    const rows = list.map((item) => rowOf(item, run, changed));
    all.push(...rows);
    const head = make('div', { className: 'file-head' }, make('h3', { textContent: `${title} (${list.length})` }));
    if (list.length > 1) head.append(allButton(one, rows, run, changed));
    return make('section', {}, head, ...rows.map((r) => r.box));
  }));
}

function rowOf({ name, about, remove }, run, changed) {
  const box = make('div', { className: 'file-row' });
  const small = make('small');
  const row = { box, gone: false, look() { small.textContent = about(); } };
  row.look();
  const there = () => {
    row.gone = false;
    const bin = make('button', { textContent: 'Delete' });
    bin.setAttribute('aria-label', `Delete ${name}`);
    bin.addEventListener('click', () => run(async () => { await row.take(); await changed(); }));
    box.replaceChildren(make('span', { className: 'file-name' }, make('b', { textContent: name }), small), bin);
  };
  row.take = async () => {
    const back = await remove();
    row.gone = true;
    const undo = make('button', { textContent: 'Bring it back' });
    undo.setAttribute('aria-label', `Bring ${name} back`);
    undo.addEventListener('click', () => run(async () => {
      if (await back() === false) throw new Error('This device has no room to bring it back.');
      there();
      await changed();
    }));
    box.replaceChildren(make('span', { className: 'file-name' }, make('small', { textContent: `“${name}” is deleted.` })), undo);
  };
  there();
  return row;
}

/** All of one kind. It asks once more, because it is a lot at a time. */
function allButton(one, rows, run, changed) {
  const button = make('button', { textContent: 'Delete all' });
  button.setAttribute('aria-label', `Delete every ${one}`);
  let sure = 0;
  const calm = () => { clearTimeout(sure); sure = 0; button.textContent = 'Delete all'; };
  button.addEventListener('click', () => {
    if (!sure) { button.textContent = `Really every ${one}?`; sure = setTimeout(calm, SURE); return; }
    calm();
    run(async () => {
      try { for (const row of rows) if (!row.gone) await row.take(); } finally { await changed(); }
    });
  });
  return button;
}
