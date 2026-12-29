import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths, so the site works at <you>.github.io/<any-repo-name>/
  base: './',
  // MuJoCo and the CAD engine find their .wasm file next to their own .js file.
  // Vite's dev-server pre-bundling would move the .js and break that, so leave them alone.
  optimizeDeps: { exclude: ['@mujoco/mujoco', 'replicad-opencascadejs'] },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    // Separate pages, so each one only downloads the engine it needs.
    rolldownOptions: { input: ['index.html', 'hexapod.html', 'bracket.html'] },
  },
});
