// loadCad.js — loads the CAD engine (OpenCascade, driven by Replicad) once.
//
// WHY only the bracket page imports this: it is a ~7 MB download, and the leg
// simulator doesn't need it. Works in the browser AND in Node (for the tests).
import loadOpenCascade from 'replicad-opencascadejs';
import * as replicad from 'replicad';

let enginePromise = null;

export function loadCad() {
  enginePromise ??= loadOpenCascade().then((openCascade) => {
    replicad.setOC(openCascade);
    return replicad;
  });
  return enginePromise;
}
