// brackets.js — sizes and material of the adjustable bracket.
//
// Same rule as parts.js: SI units, so metres and kg/m³. (4 mm is 0.004 m.)

import { MATERIALS } from './materials.js';

export const BRACKET = {
  material: MATERIALS.pla,
  // These never change:
  width: 0.020,        // m
  cornerRadius: 0.004, // m
  holeInset: 0.010,    // m, from each end of the plate to the centre of its hole
  // The sliders start here:
  length: 0.060,       // m
  thickness: 0.004,    // m
  holeDiameter: 0.005, // m
};

// WHY these limits: the widest hole (8 mm) still leaves 6 mm of plastic around
// it, and the shortest plate (40 mm) keeps its two holes well apart.
export const BRACKET_RANGES = {
  length:       { min: 0.040, max: 0.120, step: 0.001 },
  thickness:    { min: 0.002, max: 0.010, step: 0.0005 },
  holeDiameter: { min: 0.002, max: 0.008, step: 0.0005 },
};

// The test bench. 10 N is about the weight of 1 kg.
export const FORCE_RANGE = { min: 0, max: 200, step: 1 }; // N
export const EXAGGERATE_RANGE = { min: 1, max: 50, step: 1 };
export const TEST_START = { material: 'pla', direction: 'down', force: 10, exaggerate: 3, colors: 'limit' };
