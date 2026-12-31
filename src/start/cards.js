// cards.js — your projects, and the machines to start from, as cards with a picture.

import { add, forget, fromFile, open, projects, rename, toFile } from '../projects/projects.js';
import { showFiles } from './files.js';
import { svgOf } from '../ui/icons.js';
import { saveFile } from '../ui/saveFile.js';

const el = (id) => document.getElementById(id);
const make = (tag, props = {}, ...inside) => { const e = Object.assign(document.createElement(tag), props); e.append(...inside); return e; };
const EXAMPLES = './machines/';

let busy = false;
/** One thing at a time, and say it when it goes wrong. */
async function run(action) {
  if (busy) return;
  busy = true;
  document.body.classList.add('working');
  el('project-error').hidden = true;
  try {
    await action();
  } catch (error) {
    console.error(error);
    el('project-error').textContent = error.name === 'QuotaExceededError' ? 'This device has no room left for another project. Delete one first.' : error.message;
    el('project-error').hidden = false;
    el('project-error').scrollIntoView({ block: 'center' });
  } finally {
    busy = false;
    document.body.classList.remove('working');
  }
}
const go = (page) => { location.href = page; };

/** "today", "yesterday" or a date. */
function dayOf(time) {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(time).setHours(0, 0, 0, 0)) / 86_400_000);
  return days < 1 ? 'today' : days === 1 ? 'yesterday' : new Date(time).toLocaleDateString('en', { day: 'numeric', month: 'short' });
}

function card({ name, text, picture, badge, act }) {
  const image = picture ? make('img', { src: picture, alt: '', loading: 'lazy', width: 360, height: 225 }) : make('div', { className: 'no-picture', innerHTML: svgOf('machine') });
  const button = make('button', { className: 'card-main' }, image, make('b', { textContent: name }), make('span', { textContent: text }));
  if (badge) button.append(make('em', { textContent: badge }));
  button.addEventListener('click', act);
  return make('article', { className: 'card' }, button);
}

// ---- Your own -----------------------------------------------------------------------------------

/** The cards, and the list of everything below. */
export const showAll = async () => { await showProjects(); await showFiles(run, showProjects); };

async function showProjects() {
  const all = await projects();
  el('projects').hidden = !all.length;
  el('project-cards').replaceChildren(...all.map((project) => {
    const { id, name, saved, picture } = project;
    const box = card({
      name, picture, badge: project.open && 'Open now', text: project.open ? '' : `Last used ${dayOf(saved)}`,
      act: () => run(async () => { await open(id); go('./machine.html'); }),
    });
    const more = make('button', { className: 'card-more', textContent: 'More' });
    more.setAttribute('aria-label', `More about ${name}`);
    more.setAttribute('aria-expanded', 'false');
    const tools = make('div', { className: 'card-tools', hidden: true });
    more.addEventListener('click', () => { tools.hidden = !tools.hidden; more.setAttribute('aria-expanded', String(!tools.hidden)); });
    tools.append(nameField(project), ...buttonsOf(project, box));
    box.append(more, tools);
    return box;
  }));
}

function nameField({ id, name }) {
  const input = make('input', { type: 'text', value: name, maxLength: 60, autocomplete: 'off' });
  input.addEventListener('change', () => run(async () => { await rename(id, input.value); await showAll(); }));
  return make('label', {}, 'Name', input);
}

function buttonsOf(project, box) {
  const { id, name } = project;
  const file = make('button', { textContent: 'Save as a file' });
  file.addEventListener('click', () => run(async () => {
    const plain = name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase();
    saveFile(new Blob([await toFile(project)], { type: 'application/json' }), `${plain || 'project'}.json`);
  }));
  const bin = make('button', { textContent: 'Delete' });
  bin.addEventListener('click', () => run(async () => {
    const back = await forget(id);
    const undo = make('button', { textContent: 'Bring it back' });
    undo.addEventListener('click', () => run(async () => { await back(); await showAll(); }));
    box.replaceChildren(make('div', { className: 'card-gone' }, make('p', { textContent: `“${name}” is deleted.` }), undo));
    await showFiles(run, showProjects);
  }));
  return [file, bin];
}

el('project-new').addEventListener('click', () => run(async () => { await add('New machine', null); go('./model.html'); }));
el('project-file').addEventListener('change', ({ target }) => run(async () => {
  const [file] = target.files;
  target.value = '';
  if (!file) return;
  const { name, ...content } = fromFile(await file.text());
  await add(name, content);
  go('./machine.html');
}));

// ---- The ones that come with the page --------------------------------------------------------

const get = async (file) => {
  const answer = await fetch(`${EXAMPLES}${file}`).catch(() => null);
  if (!answer?.ok) throw new Error('This machine has to be loaded once with internet.');
  return answer.text();
};

export async function showMachines() {
  const list = JSON.parse(await get('list.json'));
  const mine = await projects();
  el('machine-cards').replaceChildren(...list.map(({ id, name, about }) => {
    const start = () => run(async () => {
      const { name: own, ...content } = fromFile(await get(`${id}.json`));
      await add(own, content, id);
      go('./machine.html');
    });
    const had = mine.find((p) => p.from === id);
    const box = card({ name, text: about, picture: `${EXAMPLES}${id}.jpg`, badge: 'Try it', act: had ? ask : start });
    function ask() {
      const on = make('button', { className: 'primary', textContent: `Go on with “${had.name}”` });
      on.addEventListener('click', () => run(async () => { await open(had.id); go('./machine.html'); }));
      const fresh = make('button', { textContent: 'A fresh one' });
      fresh.addEventListener('click', start);
      box.querySelector('.card-ask')?.remove();
      box.append(make('div', { className: 'card-ask card-tools' }, make('p', { className: 'note', textContent: 'You already have one of these.' }), on, fresh));
      on.focus();
    }
    return box;
  }));
}
