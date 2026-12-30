// combine.js — add, cut and intersect shapes safely.
//
// After joining, the CAD engine can remove leftover seams between faces. We want that, but
// it has two faults, both seen when half cylinders meet:
// 1. It changes the faces it gets, and those are shared with the shapes we started from.
//    So an older shape (kept for Undo!) breaks without any message. Hence a real copy first.
// 2. It sometimes turns half a wall inside out. The engine can check a solid; if the clean
//    one is broken we keep the one with the seam. A seam is harmless.

const AS_IT_IS = { simplify: false };

export function isSound(cad, shape) {
  const check = new (cad.getOC()).BRepCheck_Analyzer(shape.wrapped, true, false);
  const sound = check.IsValid();
  check.delete();
  return sound;
}

/**
 * clone() only makes a second name for the same faces. This copies the faces too, by
 * moving the shape by nothing (this build of the engine has no plain copy).
 */
function realCopy(cad, shape) {
  const oc = cad.getOC();
  const nowhere = new oc.gp_Trsf();
  const copier = new oc.BRepBuilderAPI_Transform(shape.wrapped, nowhere, true, false);
  const copy = cad.cast(copier.Shape());
  copier.delete();
  nowhere.delete();
  return copy;
}

export function withoutSeams(cad, shape) {
  if (!shape.faces.length) return shape; // nothing left
  const clean = realCopy(cad, shape).simplify();
  return isSound(cad, clean) ? clean : shape;
}

export const join = (cad, a, b) => withoutSeams(cad, a.fuse(b, AS_IT_IS));
export const cut = (cad, a, b) => withoutSeams(cad, a.cut(b, AS_IT_IS));
export const overlap = (cad, a, b) => withoutSeams(cad, a.intersect(b, AS_IT_IS));

/** The order can decide whether the seam goes away: take the result with the fewest faces. */
export function joinHalves(cad, a, b) {
  return [join(cad, a, b), join(cad, b, a)].sort((p, q) => p.faces.length - q.faces.length)[0];
}
