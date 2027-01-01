// theme.js — which look is chosen, and telling everybody when it changes. The little script in the head of each
// page (vite.config.js) puts the kept colours in place before the first picture, or the page would flash.

import { cleanTheme, isDark, paletteOf, USUAL, varsOf } from './themes.js';

const NOW = 'fabricator-theme'; // { theme, vars, dark }
const OWN = 'fabricator-themes';
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window: it lasts until you leave */ } };

let now = cleanTheme(read(NOW)?.theme ?? USUAL);
const listeners = new Set();
let used = Object.keys(read(NOW)?.vars ?? {});

export const themeNow = () => now;
export const paletteNow = () => paletteOf(now);
/** fn(theme): called each time the look changes. */
export const onTheme = (fn) => { listeners.add(fn); };
/** A colour of style.css, for what is drawn on a canvas: inkOf('--muted'). */
const inks = new Map();
export function inkOf(name) {
  if (!inks.has(name)) inks.set(name, getComputedStyle(document.documentElement).getPropertyValue(name).trim());
  return inks.get(name);
}

/** keep: false while you only try. */
export function wear(theme, keep = true) {
  now = cleanTheme(theme);
  const { style } = document.documentElement;
  const vars = varsOf(now);
  for (const name of used) style.removeProperty(name);
  for (const [name, value] of Object.entries(vars)) style.setProperty(name, value);
  used = Object.keys(vars);
  const dark = isDark(now.panel);
  style.colorScheme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', vars['--bg'] ?? '#14171c');
  inks.clear();
  if (keep) write(NOW, { theme: now, vars, dark });
  for (const tell of listeners) tell(now);
}

export const ownThemes = () => (Array.isArray(read(OWN)) ? read(OWN) : []).map(cleanTheme);
export const keepTheme = (theme) => write(OWN, [cleanTheme(theme), ...ownThemes().filter((t) => t.id !== theme.id)].slice(0, 40));
export const dropTheme = (id) => write(OWN, ownThemes().filter((t) => t.id !== id));

// Chosen in another tab: here too
globalThis.addEventListener?.('storage', (e) => { if (e.key === NOW && e.newValue) wear(read(NOW)?.theme, false); });
