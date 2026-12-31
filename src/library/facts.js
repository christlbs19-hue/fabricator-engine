// facts.js — the numbers of a card in plain words, and the weight of a part.

import { sizeOf, solidsOf } from './catalogue.js';
import { magneticFacts } from './magnetics.js';
import { SCREWS } from './mechanics.js';
import { volumeOf } from './solids.js';
import { goodOf, staysPut, turnFor } from './threads.js';

const PLA = 1.24e-3; // g per mm³
const number = (v, digits = 2) => String(Number(v.toPrecision(digits)));
const rpm = (v) => `${number(v, 3)} turns per minute`;

/** Grams. A gear is printed, so its weight follows from its size. */
export const weightOf = (card) => card.mass ?? solidsOf(card).reduce((sum, s) => sum + volumeOf(s), 0) * PLA;

function motorFacts({ type, volts, stall, free, stallAmps, freeAmps, range, round, linear, steps, holding, amps, force, throw: far, brushless }) {
  const kilos = (nm) => `${number(nm)} N·m: lifts ${number(nm / 0.0981)} kg on an arm of 1 cm`;
  if (type === 'solenoid') return [['Pulls', `${force} N, over ${far} mm`], ['Works at', `${volts} V`]];
  if (type === 'stepper') return [['Holds up to', kilos(holding)], ['One turn', `${steps} steps`], ['Current', `${amps} A for each coil`]];
  if (linear) return [['Pinches with', `up to ${stall} N`], ['Works at', `${volts} V`], ['Current when stuck', `${stallAmps} A`]];
  return [
    [brushless ? 'Highest torque' : 'Gets stuck at', kilos(stall)],
    ...(type === 'servo' && !round ? [['Speed', `60° in ${number(10 / free)} s`], ['Turns', `${range}°`]] : [['Fastest', rpm(free)]]),
    ['Numbers at', `${volts} V`], ['Current', `${freeAmps} A running free, ${stallAmps} A when stuck`],
  ];
}

const threadFacts = (lead) => [
  ['One turn', `${number(lead.lead, 3)} mm`], ['0.1 N·m pushes', `${number(100 / turnFor(lead).push)} N (${Math.round(100 * goodOf(lead))}% arrives, the thread rubs away the rest)`],
  ['Without power', staysPut(lead) ? 'It stays where it is' : 'A load pushes it back'],
];

export function factsOf(card) {
  const screws = [...new Set(card.holes.map((h) => h.screw))].sort((a, b) => a - b);
  if (card.made) return [...card.facts, ['Size', `${sizeOf(card).map((v) => number(v, 3)).join(' × ')} mm`], ['Weight', `${number(card.mass, 3)} g`]];
  return [
    ['Size', `${sizeOf(card).map((v) => number(v, 3)).join(' × ')} mm`],
    ['Weight', `${number(weightOf(card), 3)} g`],
    ...(card.motor ? motorFacts(card.motor) : []),
    ...magneticFacts(card),
    ...(card.battery ? [['Voltage', `${card.battery.volts} V`], ['Lasts', `${card.battery.ampHours} Ah: ${number(card.battery.ampHours * card.battery.volts)} Wh`]] : []),
    ...(card.bearing ? [['Carries standing still', `${card.bearing.static} N`], ['Carries turning', `${card.bearing.dynamic} N (for a million turns)`]] : []),
    ...(card.sensor?.type === 'distance' ? [['Measures', `${number(card.sensor.least * 100)} cm to ${number(card.sensor.most)} m`]] : []),
    ...(card.gear ? [['Pitch diameter', `${number(card.gear.teeth * card.gear.size, 4)} mm. Two gears fit if their middles are half of both pitch diameters apart.`]] : []),
    ...(card.lead ? threadFacts(card.lead) : []),
    ...(card.screw ? [['Head', `⌀ ${SCREWS[card.screw.size].head} mm`]] : []),
    ...(screws.length ? [['Screw holes', `${card.holes.length} for ${screws.map((s) => `M${s}`).join(' and ')}${card.holes.some((h) => h.tapped) ? ', with thread' : ''}`]] : []),
  ];
}
