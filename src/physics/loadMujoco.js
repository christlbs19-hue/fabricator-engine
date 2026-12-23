// loadMujoco.js — loads the MuJoCo WebAssembly engine once.
//
// WHY the default import: '@mujoco/mujoco' is the SINGLE-THREADED build. The
// multi-threaded one ('/mt') needs special server headers that GitHub Pages
// can't send. This same file works in the browser AND in Node (for the tests).
import load from '@mujoco/mujoco';

let enginePromise = null;

export function loadMujoco() {
  enginePromise ??= load(); // only load the ~MBs of WASM once
  return enginePromise;
}
