// bracket.js — builds the bracket's exact shape. No graphics here, so tests can run it.
//
// WHY millimetres in this file: STL files don't store a unit, and 3D-printing
// apps assume mm. Metres come in, and we convert once, right here.

const MM = 1000; // mm in one metre

// How far the flat triangles may stray from the true curve.
const FINENESS = { tolerance: 0.02, angularTolerance: 0.15 }; // mm, radians

/** A flat plate with rounded corners and a hole near each end, lying on z = 0. */
export function buildBracket(cad, { length, width, thickness, holeDiameter, cornerRadius, holeInset }) {
  const holeX = (length / 2 - holeInset) * MM;
  const hole = (x) => cad.drawCircle((holeDiameter / 2) * MM).translate(x, 0);

  // WHY cut the holes while it is still a flat drawing: cutting 2D outlines is
  // much less work than drilling a solid, so the sliders respond faster.
  const outline = cad
    .drawRoundedRectangle(length * MM, width * MM, cornerRadius * MM)
    .cut(hole(-holeX))
    .cut(hole(holeX));
  return outline.sketchOnPlane('XY').extrude(thickness * MM);
}

/** Mass in kg if the part were solid all the way through. */
export function bracketMass(cad, shape, material) {
  const volume = cad.measureVolume(shape) / MM ** 3; // mm³ → m³
  return volume * material.density;
}

/** Triangles for the 3D view, in mm. */
export function bracketMesh(shape) {
  return shape.mesh(FINENESS);
}

/** The file for a 3D-printing app, in mm. */
export function bracketSTL(shape) {
  return shape.blobSTL({ ...FINENESS, binary: true });
}
