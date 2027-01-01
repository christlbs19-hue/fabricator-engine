// frame.js — what every page has around it: it stays open, and it can use the whole screen.
// vite.config.js puts this file and the buttons it uses into each page.

import { setupThemes } from './themePanel.js';

const root = document.documentElement;
const el = (id) => document.getElementById(id);

// ---- Keys that close the browser -------------------------------------------------------------
// WHY: on a French keyboard the key with Z on it is where an English one has W. A tablet that is set to
// English then hears Ctrl+W, and that closes the page (and Ctrl+Q, where the French A is, all of Chrome).
// The browser only does it if the page doesn't want the key, so we always want it.

/** 'undo', 'redo' or null. Ctrl+W counts as Ctrl+Z, see above. */
export function undoKey(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const key = e.key.toLowerCase();
  if (key === 'z' || key === 'w') return e.shiftKey ? 'redo' : 'undo';
  return key === 'y' ? 'redo' : null;
}

addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && ['w', 'q'].includes(e.key.toLowerCase())) {
    e.preventDefault();
    if (e.key.toLowerCase() === 'w' && e.target.matches?.('input, textarea')) document.execCommand(e.shiftKey ? 'redo' : 'undo');
  }
}, true);
// On some tablets Escape also means "back", and that leaves the page. After all others, so they still get it.
addEventListener('load', () => addEventListener('keydown', (e) => { if (e.key === 'Escape') e.preventDefault(); }));

// ---- The whole screen ------------------------------------------------------------------------

const FULL = 'fabricator-full';
const full = el('full-screen');

async function fill() {
  await root.requestFullscreen({ navigationUI: 'hide' });
  sessionStorage.setItem(FULL, '1');
  // Where the browser can do it: Escape and Ctrl+W come to the page, not to the browser
  navigator.keyboard?.lock?.(['Escape', 'KeyW', 'KeyQ', 'KeyZ']).catch(() => {});
}

if (!document.fullscreenEnabled) full.hidden = true;
full.addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : fill()).catch(() => {}));
document.addEventListener('fullscreenchange', () => {
  const on = Boolean(document.fullscreenElement);
  full.setAttribute('aria-pressed', on);
  // Going to another page ends it as well. Then this page is gone before the time is up.
  if (!on) setTimeout(() => { if (!document.hidden && !document.fullscreenElement) sessionStorage.removeItem(FULL); }, 400);
});
addEventListener('pagehide', () => { if (document.fullscreenElement) sessionStorage.setItem(FULL, '1'); });
// The next page may only fill the screen again after you touched something
if (sessionStorage.getItem(FULL)) {
  const again = (e) => {
    if (e.target.closest?.('a, #full-screen')) return;
    for (const type of ['click', 'keydown']) removeEventListener(type, again, true);
    if (!document.fullscreenElement) fill().catch(() => {});
  };
  for (const type of ['click', 'keydown']) addEventListener(type, again, true);
}

// ---- The panel at the side -------------------------------------------------------------------
// Hidden, the picture gets its place. What belongs to the open tool then floats on the picture, see style.css.

// For each page on its own: on the Circuit page you can't do much without the panel
const WIDE = `fabricator-wide-${location.pathname.split('/').pop() || 'index.html'}`;
const side = el('side-panel');

export function showPanel(on = true) {
  root.classList.toggle('wide', !on);
  side.setAttribute('aria-pressed', on);
  localStorage.setItem(WIDE, on ? '' : '1');
}

side.hidden = !document.querySelector('.stage');
side.addEventListener('click', () => showPanel(root.classList.contains('wide')));
showPanel(side.hidden || !localStorage.getItem(WIDE));

setupThemes(el('theme'));
