import { defineConfig } from 'vite';
import { svgOf } from './src/ui/icons.js';

// WHY: a page normally finds out late that it needs a big engine: first it loads the
// HTML, then the code, and only then the engine. This adds a line to each page that
// starts the engine download right away, side by side with the code.
const ENGINES = {
  'index.html': [],
  'leg.html': ['mujoco'],
  'hexapod.html': ['mujoco'],
  'electronics.html': ['mujoco'],
  'bracket.html': ['replicad_single'],
  'circuit.html': [],
  'parts.html': [],
  'machine.html': ['mujoco'],
  'model.html': [], // its engine runs in a worker, which can't use an early download
};
const loadEnginesEarly = {
  name: 'load-engines-early',
  transformIndexHtml: {
    order: 'post',
    handler(html, { bundle, path }) {
      if (!bundle) return html; // the dev server doesn't need this
      return ENGINES[path.slice(1)].map((engine) => {
        const file = Object.keys(bundle).find((f) => f.startsWith(`assets/${engine}-`) && f.endsWith('.wasm'));
        if (!file) throw new Error(`engine ${engine} not found for ${path}`);
        return {
          tag: 'link',
          attrs: { rel: 'preload', as: 'fetch', type: 'application/wasm', crossorigin: true, href: `./${file}` },
          injectTo: 'head-prepend',
        };
      });
    },
  },
};

// The same bar on top of every page. Each page has the lines <!-- icon --> and <!-- navigation -->.
// WHY only four: more names don't fit on a phone, and choosing gets harder. The small
// experiments are on the start page; while you are in one, its name is in the bar too.
const PAGES = [
  ['model.html', 'Model', 'model'],
  ['circuit.html', 'Circuit', 'circuit'],
  ['machine.html', 'Machine', 'machine'],
  ['hexapod.html', 'Robot', 'robot'],
];
const EXPERIMENTS = [['electronics.html', 'Program', 'program'], ['leg.html', 'Leg', 'leg'], ['bracket.html', 'Bracket', 'bracket']];
const LOGO = '<path d="M7 4l9 7-7 9"/><circle cx="7" cy="4" r="2.5"/><circle cx="16" cy="11" r="2.5"/><circle cx="9" cy="20" r="2.5"/>';
// WHY in the page itself: a module runs too late, and a light theme would flash dark first. See src/ui/theme.js.
const WEAR = "try{const t=JSON.parse(localStorage.getItem('fabricator-theme'));if(t){const s=document.documentElement.style;for(const k in t.vars)s.setProperty(k,t.vars[k]);s.colorScheme=t.dark?'dark':'light'}}catch{}";
const navigation = {
  name: 'navigation',
  transformIndexHtml: {
    order: 'pre',
    handler(html, { path }) {
      const here = path === '/' ? 'index.html' : path.slice(1);
      const links = [...PAGES, ...EXPERIMENTS.filter(([file]) => file === here)].map(([file, name, icon]) =>
        `<a href="./${file}"${file === here ? ' aria-current="page"' : ''}>${svgOf(icon)}<span>${name}</span></a>`).join('');
      return html
        .replace('<!-- icon -->', `<link rel="icon" href="./icon.svg" type="image/svg+xml" />
    <link rel="apple-touch-icon" href="./icon-192.png" />
    <link rel="manifest" href="./app.webmanifest" />
    <script>${WEAR}</script>
    <script type="module" src="/src/ui/frame.js"></script>`)
        .replace('<!-- navigation -->', `<header class="top">
      <a class="brand" href="./index.html"${here === 'index.html' ? ' aria-current="page"' : ''} aria-label="Fabricator, start page"><svg viewBox="0 0 24 24" aria-hidden="true">${LOGO}</svg><b>Fabricator</b></a>
      <nav aria-label="Pages">${links}</nav>
      <div class="frame-buttons">
        <button id="theme" title="Theme: the colours of everything" aria-label="Theme" aria-expanded="false">${svgOf('theme')}</button>
        <button id="side-panel" title="Show or hide the panel at the side">${svgOf('side')}<span>Panel</span></button>
        <button id="full-screen" title="Use the whole screen" aria-pressed="false">${svgOf('full')}<span>Full screen</span></button>
      </div>
    </header>`);
    },
  },
};

export default defineConfig({
  // Relative paths, so the site works at <you>.github.io/<any-repo-name>/
  base: './',
  plugins: [navigation, loadEnginesEarly],
  worker: { format: 'es' },
  // MuJoCo and the CAD engine find their .wasm file next to their own .js file.
  // Vite's dev-server pre-bundling would move the .js and break that, so leave them alone.
  optimizeDeps: { exclude: ['@mujoco/mujoco', 'replicad-opencascadejs', '@micropython/micropython-webassembly-pyscript'] },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    // Separate pages, so each one only downloads the engine it needs.
    rolldownOptions: { input: Object.keys(ENGINES) },
  },
});
