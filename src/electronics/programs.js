// programs.js — the example programs, and the changes you made to them.

const sources = import.meta.glob('./programs/*.py', { query: '?raw', import: 'default', eager: true });
const libraryFiles = import.meta.glob('./python/*.py', { query: '?raw', import: 'default', eager: true });

const fileName = (path) => path.split('/').at(-1);

/** Files that programs can import: { 'robot.py': source, ... } */
export const libraries = Object.fromEntries(
  Object.entries(libraryFiles).map(([path, source]) => [fileName(path), source]));

/** [{ id: '1-blink.py', title: '1. Blink', original }] */
export const programs = Object.keys(sources).sort().map((path) => {
  const id = fileName(path);
  const words = id.replace('.py', '').replace('-', '. ').replaceAll('-', ' ');
  return { id, title: words.replace(/[a-z]/, (c) => c.toUpperCase()), original: sources[path] };
});

// WHY try/catch: some browsers refuse to save anything, for example in private mode.
const key = (id) => `fabricator.program.${id}`;
export function loadCode({ id, original }) {
  try { return localStorage.getItem(key(id)) ?? original; } catch { return original; }
}
export function saveCode({ id, original }, code) {
  try {
    if (code === original) localStorage.removeItem(key(id));
    else localStorage.setItem(key(id), code);
  } catch { /* the program still runs, it just isn't kept */ }
}
