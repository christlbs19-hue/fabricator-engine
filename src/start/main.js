// main.js — the start page. It only shows the way, and what you were working on.

import '../style.css';
import { loadModel } from '../model/storage.js';
import { putIcons } from '../ui/icons.js';
import { keepOffline } from '../ui/keepOffline.js';

const el = (id) => document.getElementById(id);
const say = (id, text) => { el(id).textContent = text; el(id).hidden = false; };

putIcons();

try {
  const { name, parts } = JSON.parse(localStorage.getItem('fabricator-circuit')) ?? {};
  if (parts?.length) say('go-circuit', `Go on with “${String(name).slice(0, 40)}”`);
} catch { /* nothing kept yet */ }
loadModel().then((model) => { if (model) say('go-model', 'Go on with your model'); }, () => {});

// Chrome tells us when the page can be put on the home screen
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  el('install').hidden = false;
  el('install-now').onclick = async () => {
    event.prompt();
    if ((await event.userChoice).outcome === 'accepted') el('install').hidden = true;
  };
});
keepOffline();
