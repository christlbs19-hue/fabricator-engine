import { defineConfig } from 'vite';

// WHY: a page normally finds out late that it needs a big engine: first it loads the
// HTML, then the code, and only then the engine. This adds a line to each page that
// starts the engine download right away, side by side with the code.
const ENGINES = {
  'index.html': ['mujoco'],
  'hexapod.html': ['mujoco'],
  'electronics.html': ['mujoco'],
  'bracket.html': ['replicad_single'],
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

export default defineConfig({
  // Relative paths, so the site works at <you>.github.io/<any-repo-name>/
  base: './',
  plugins: [loadEnginesEarly],
  worker: { format: 'es' },
  // MuJoCo and the CAD engine find their .wasm file next to their own .js file.
  // Vite's dev-server pre-bundling would move the .js and break that, so leave them alone.
  optimizeDeps: { exclude: ['@mujoco/mujoco', 'replicad-opencascadejs', '@micropython/micropython-webassembly-pyscript'] },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    // Separate pages, so each one only downloads the engine it needs.
    rolldownOptions: { input: ['index.html', 'hexapod.html', 'electronics.html', 'bracket.html'] },
  },
});
