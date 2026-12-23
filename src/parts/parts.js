// parts.js — the PARTS CATALOGUE.
//
// WHY a separate file: physics and rendering code should never contain
// "magic numbers" about real components. Later milestones will add more
// motors, frames and boards here, and the rest of the code just reads them.
//
// Units are SI everywhere: metres (m), kilograms (kg), newton-metres (N·m),
// seconds (s). Sizes are FULL lengths unless the name says "radius".

export const MOTORS = {
  // A generic hobby servo. "maxTorque" is the stall torque: the most it can
  // ever push. The UI slider lets you weaken it to see the leg sag.
  genericServo: {
    name: 'Generic servo',
    maxTorque: 3.0,       // N·m  (hard limit — physics can't exceed it)
    stiffness: 20,        // N·m per radian of error (how hard it pulls toward the target)
    damping: 0.3,         // N·m per rad/s (resists fast motion, stops wobble)
    rotorInertia: 0.002,  // kg·m² as felt at the joint (a gearbox multiplies it a lot)
  },
};

export const LINKS = {
  // Aluminium-ish tubes. Modelled as capsules (a cylinder with round ends).
  thigh: { name: 'Thigh tube', length: 0.10, radius: 0.010, mass: 0.04 },
  shin:  { name: 'Shin tube',  length: 0.10, radius: 0.009, mass: 0.03 },
};

export const FEET = {
  rubberBall: { name: 'Rubber foot', radius: 0.015, mass: 0.01, friction: 0.8 },
};

export const BODIES = {
  // The body box (where batteries and electronics will go later).
  testBlock: { name: 'Test block', size: [0.12, 0.08, 0.04], mass: 1.0 },
};

// The robot we build in Milestone 1: which parts go where.
export const LEG_ROBOT = {
  body: BODIES.testBlock,
  thigh: LINKS.thigh,
  shin: LINKS.shin,
  foot: FEET.rubberBall,
  hipMotor: MOTORS.genericServo,
  kneeMotor: MOTORS.genericServo,
  // A small damping on the body's guide rails (like a real test rig's bearings).
  railDamping: 0.5, // N per m/s
};

// The ranges the UI sliders allow (from the Milestone 1 spec).
export const SLIDER_RANGES = {
  hipDeg:  { min: -60, max: 90,  step: 1 },
  kneeDeg: { min: 0,   max: 150, step: 1 },
  torque:  { min: 0.1, max: 3.0, step: 0.05 },
  mass:    { min: 0.2, max: 3.0, step: 0.05 },
  friction:{ min: 0.05, max: 1.5, step: 0.05 },
};
