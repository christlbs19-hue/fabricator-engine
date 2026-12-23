import { defineConfig } from 'vite';

export default defineConfig({
  // Relative paths, so the site works at <you>.github.io/<any-repo-name>/
  base: './',
  // MuJoCo finds its .wasm file next to its own .js file. Vite's dev-server
  // pre-bundling would move the .js and break that, so leave MuJoCo alone.
  optimizeDeps: { exclude: ['@mujoco/mujoco'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
