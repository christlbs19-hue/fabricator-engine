// themePanel.js — choose a look, or make your own. Opened from the bar on top, on every page. You see it at once.

import { COLORS, THEMES, USUAL } from './themes.js';
import { dropTheme, keepTheme, ownThemes, themeNow, wear } from './theme.js';

const make = (tag, more = {}, ...children) => { const e = Object.assign(document.createElement(tag), more); e.append(...children); return e; };

class ThemePanel {
  constructor(opener) {
    this.opener = opener;
    this.box = make('section', { id: 'themes', hidden: true });
    this.box.setAttribute('aria-label', 'Theme');
    document.body.append(this.box);
    this.box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); this.close(); } });
    // The page behind has its own meaning for a press; this one is only for the panel
    addEventListener('pointerdown', (e) => { if (!this.box.hidden && !this.draft && !this.box.contains(e.target) && !opener.contains(e.target)) this.close(); }, true);
    addEventListener('pagehide', () => this.forget());
  }

  toggle() { if (this.box.hidden) this.open(); else this.close(); }

  open() {
    this.box.hidden = false;
    this.opener.setAttribute('aria-expanded', 'true');
    this.list();
  }

  close() {
    this.forget();
    this.box.hidden = true;
    this.opener.setAttribute('aria-expanded', 'false');
  }

  /** What was only tried goes away again. */
  forget() {
    if (this.draft) wear(this.before);
    this.draft = null;
  }

  head(title) {
    return make('div', { className: 'beside' }, make('h2', { textContent: title }), make('button', { type: 'button', textContent: 'Close', onclick: () => this.close() }));
  }

  list() {
    const tile = (theme) => {
      const b = make('button', { type: 'button', className: 'look', onclick: () => { wear(theme); this.list(); } }, this.sample(theme), make('span', { textContent: theme.name }));
      b.setAttribute('aria-pressed', String(theme.id === themeNow().id));
      return b;
    };
    const own = ownThemes();
    this.box.replaceChildren(this.head('Theme'),
      ...(own.length ? [make('h3', { textContent: 'My own' }), make('div', { className: 'looks' }, ...own.map(tile)), make('h3', { textContent: 'Ready-made' })] : []),
      make('div', { className: 'looks' }, ...THEMES.map(tile)),
      make('div', { className: 'toolbar' },
        make('button', { type: 'button', className: 'primary', textContent: 'Make my own', onclick: () => this.edit({ ...themeNow(), id: `own-${Date.now()}`, name: `My theme${own.length ? ` ${own.length + 1}` : ''}` }) }),
        ...(own.some((t) => t.id === themeNow().id) ? [make('button', { type: 'button', textContent: 'Change this one', onclick: () => this.edit({ ...themeNow() }) })] : [])));
  }

  sample({ panel, text, accent, picture, part }) {
    const s = make('i', { className: 'look-sample' }, make('b'), make('em'), make('u'));
    for (const [name, color] of Object.entries({ panel, text, accent, picture, part })) s.style.setProperty(`--${name}-is`, color);
    return s;
  }

  edit(theme) {
    this.before = themeNow();
    this.draft = theme;
    const own = ownThemes().some((t) => t.id === theme.id);
    const name = make('input', { type: 'text', maxLength: 30, value: theme.name, autocomplete: 'off', oninput: () => { theme.name = name.value; } });
    const show = () => wear(theme, false);
    const color = ([key, label]) => {
      const input = make('input', { type: 'color', value: theme[key], oninput: () => { theme[key] = input.value; show(); } });
      return make('label', { className: 'color' }, make('span', { textContent: label }), input);
    };
    const round = make('input', { type: 'range', min: 0, max: 16, step: 1, value: theme.round, oninput: () => { theme.round = Number(round.value); fill(); show(); } });
    const fill = () => round.style.setProperty('--filled', theme.round / 16);
    fill();
    const done = () => { this.draft = null; this.list(); };
    this.box.replaceChildren(this.head(own ? 'Change my theme' : 'My own theme'),
      make('label', { className: 'name' }, 'Name ', name), ...COLORS.map(color),
      make('label', { className: 'color' }, make('span', { textContent: 'Round corners' }), round),
      make('p', { className: 'note', textContent: 'Any colours work: if something would be hard to read, it becomes a bit lighter or darker. Green, yellow and red keep their meaning.' }),
      make('div', { className: 'toolbar' },
        make('button', { type: 'button', className: 'primary', textContent: 'Save', onclick: () => { keepTheme(theme); wear(theme); done(); } }),
        make('button', { type: 'button', textContent: 'Never mind', onclick: () => { wear(this.before); done(); } }),
        ...(own ? [make('button', { type: 'button', textContent: 'Delete', onclick: () => { dropTheme(theme.id); wear(USUAL); done(); } })] : [])));
    show();
  }
}

export function setupThemes(opener) {
  const panel = new ThemePanel(opener);
  opener.addEventListener('click', () => panel.toggle());
}
