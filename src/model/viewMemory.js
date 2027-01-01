// viewMemory.js — coming back from the Machine page, you look from where you looked before. Also after a reload.

const KEY = 'fabricator-view';

/** project: its name. Another project is looked at from the start. */
export function keepView(scene, project) {
  const { camera, controls: { target } } = scene;
  try { sessionStorage.setItem(KEY, JSON.stringify({ project, from: camera.position.toArray(), to: target.toArray(), flat: camera.flat })); } catch { /* then not */ }
}

/** Was there one, and does it still show something? */
export function takeView(scene, project) {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY));
    const { camera, controls } = scene;
    if (kept?.project !== project || ![...kept.from, ...kept.to].every(Number.isFinite)) return false;
    camera.position.fromArray(kept.from);
    controls.target.fromArray(kept.to);
    camera.flat = kept.flat ? 1 : 0;
    camera.updateProjectionMatrix();
    controls.update();
    camera.updateMatrixWorld();
    scene.redraw();
    const { min, max } = scene.bounds();
    const { clientWidth: w, clientHeight: h } = scene.canvas;
    const at = scene.toScreen(min.map((v, i) => (v + max[i]) / 2));
    return !at.behind && at.x > 0 && at.x < w && at.y > 0 && at.y < h;
  } catch { return false; }
}
