// libraries.js — the Python files that programs can import, and what to copy to a real Pico.

const all = import.meta.glob('../../electronics/python/*.py', { query: '?raw', import: 'default', eager: true });

/** { 'ssd1306.py': text, … }. robot.py is only for the walking robot, _… only for this simulation. */
export const FILES = Object.fromEntries(Object.entries(all).map(([path, text]) => [path.split('/').at(-1), text]).filter(([name]) => name !== 'robot.py'));

/** main.py and every file it needs. A real Pico starts main.py by itself. */
export function filesFor(code) {
  const needs = Object.keys(FILES).filter((name) => !name.startsWith('_') && new RegExp(`^\\s*(from|import)\\s.*\\b${name.slice(0, -3)}\\b`, 'm').test(code));
  return Object.fromEntries([['main.py', code], ...needs.map((name) => [name, FILES[name]])]);
}
