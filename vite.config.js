import { defineConfig } from 'vite';

// WHY: a page normally finds out late that it needs a big engine: first it loads the
// HTML, then the code, and only then the engine. This adds a line to each page that
// starts the engine download right away, side by side with the code.
const ENGINES = {
  'index.html': ['mujoco'],
  'hexapod.html': ['mujoco'],
  'electronics.html': ['mujoco'],
  'bracket.html': ['replicad_single'],
  'circuit.html': [],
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

// The same bar on top of every page. Each page has the line <!-- navigation -->.
const PAGES = [
  ['index.html', 'Leg'],
  ['hexapod.html', 'Hexapod'],
  ['electronics.html', 'Program'],
  ['bracket.html', 'Bracket'],
  ['model.html', 'Model'],
  ['circuit.html', 'Circuit'],
];
const navigation = {
  name: 'navigation',
  transformIndexHtml: {
    order: 'pre',
    handler(html, { path }) {
      const here = path === '/' ? 'index.html' : path.slice(1);
      const links = PAGES.map(([file, name]) =>
        `<a href="./${file}"${file === here ? ' aria-current="page"' : ''}>${name}</a>`).join('');
      return html.replace('<!-- navigation -->', `<header class="top">
      <span class="brand"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l9 7-7 9"/><circle cx="7" cy="4" r="2.5"/><circle cx="16" cy="11" r="2.5"/><circle cx="9" cy="20" r="2.5"/></svg><b>Fabricator</b></span>
      <nav aria-label="Pages">${links}</nav>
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
    rolldownOptions: { input: ['index.html', 'hexapod.html', 'electronics.html', 'bracket.html', 'model.html', 'circuit.html'] },
  },
});
