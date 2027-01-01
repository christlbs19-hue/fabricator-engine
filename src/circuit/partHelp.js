// partHelp.js — short ways to describe parts, for parts.js and modules.js.
import { write } from './values.js';

export const ohms = (key = 'ohms', label = 'Resistance') => ({ key, label, kind: 'value', unit: 'Ω', sold: true, min: 0.1, max: 1e8 });
export const choice = (key, label, options) => ({ key, label, kind: 'choice', options });
export const slider = (key, label, unit = '%', min = 0, max = 100, step = 1) => ({ key, label, kind: 'slider', unit, min, max, step });
/** Any number, typed: for sizes that are free. */
export const number = (key, label, unit, min, max, step) => ({ key, label, kind: 'number', unit, min, max, step });
export const listOf = (o) => Object.entries(o).map(([k, v]) => [k, v.name]);

/** Too warm? watts: what it makes now, rated: what it can take. */
export const hot = (watts, rated, what) => {
  if (watts > rated * 3) return { state: 'bad', text: `${write(watts, 'W', 2)} makes ${what} far too hot. It can take ${write(rated, 'W')}.` };
  if (watts > rated) return { state: 'careful', text: `Gets too hot: ${write(watts, 'W', 2)}, and it can take ${write(rated, 'W')}.` };
  return null;
};

/** The supply of a chip or board. least and most in V. */
export const supplyCheck = (least, most, [plus, minus] = ['VCC', 'GND']) => (m) => {
  const volts = m.volts(plus, minus);
  if (volts > most * 1.15) return { state: 'bad', breaks: true, text: `${write(volts, 'V')} on ${plus} is too much. It takes at most ${most} V.` };
  if (volts < -1) return { state: 'bad', breaks: true, text: 'Plus and minus are swapped.' };
  if (volts > most) return { state: 'careful', text: `${write(volts, 'V')} on ${plus} is more than the ${most} V it is made for.` };
  if (volts < least) return { state: 'careful', text: `Needs at least ${least} V between ${plus} and ${minus}. It gets ${write(volts, 'V')}.` };
  return null;
};
