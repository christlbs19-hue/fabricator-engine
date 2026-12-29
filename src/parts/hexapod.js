// hexapod.js — which parts the six-legged robot is made of, and how it stands.
//
// It reuses the same motors, tubes and rubber feet as the single leg (parts.js).
// Units: metres, kilograms, seconds. Directions: x = forward, y = left, z = up.

import { MOTORS, LINKS, FEET, SLIDER_RANGES } from './parts.js';

export const HEXAPOD = {
  body: { size: [0.22, 0.12, 0.04], mass: 1.0 }, // battery and electronics included
  hipLink: { length: 0.03, radius: 0.010, mass: 0.01 }, // short piece between the two hip motors
  thigh: LINKS.thigh,
  shin: LINKS.shin,
  foot: FEET.rubberBall,
  motor: MOTORS.genericServo,
  // WHY motors get their own weight here: 18 of them weigh more than the body!
  motorBody: { radius: 0.013, length: 0.034, mass: 0.06 },

  // Where each leg is bolted on, and the direction it points (0° = forward, 90° = left).
  // "group": groups 0 and 1 take turns. Each has the middle leg of one side and the
  // outer legs of the other, so three feet always make a triangle under the body.
  legs: [
    { name: 'front left',   x: 0.09,  y: 0.05,  angleDeg: 45,   group: 0 },
    { name: 'middle left',  x: 0,     y: 0.06,  angleDeg: 90,   group: 1 },
    { name: 'back left',    x: -0.09, y: 0.05,  angleDeg: 135,  group: 0 },
    { name: 'front right',  x: 0.09,  y: -0.05, angleDeg: -45,  group: 1 },
    { name: 'middle right', x: 0,     y: -0.06, angleDeg: -90,  group: 0 },
    { name: 'back right',   x: -0.09, y: -0.05, angleDeg: -135, group: 1 },
  ],

  standHeight: 0.12, // m, from the hip down to the centre of the foot
  footReach: 0.13,   // m, sideways from the leg's bolt to the foot
};

export const GAIT = {
  period: 1.0,     // s for one full cycle: half pushing, half stepping forward
  speed: 0.10,     // m/s when walking
  stepHeight: 0.03, // m
  turnRadius: 0.2, // m. Turning moves the feet at "speed" around a circle this big
  rampTime: 0.3,   // s to blend from one command to another, so nothing jerks
};

export const HEXAPOD_RANGES = {
  speed:      { min: 0.02, max: 0.15, step: 0.01 },   // m/s
  stepHeight: { min: 0.005, max: 0.05, step: 0.005 }, // m
  torque: SLIDER_RANGES.torque,
  mass: SLIDER_RANGES.mass,
  friction: SLIDER_RANGES.friction,
};

// The hexapod page lets you choose the tubes for all thighs and shins.
export const LEG_TUBES = { material: 'pla', diameter: 0.008, wall: 0.001 }; // m
export const LEG_TUBE_RANGES = {
  diameter: { min: 0.005, max: 0.020, step: 0.001 }, // m, outside
  wall: { min: 0.0005, max: 0.005, step: 0.0005 },   // m
};
