// valueField.js — a value with a unit, such as 4.7 kΩ or 100 nF, and a slider with a number.
// While you type there is a row of keys for k, µ and so on: number keyboards don't have them.

import { nextSold, read, write } from '../circuit/values.js';

const LETTERS = { Ω: ['k', 'M'], F: ['p', 'n', 'µ', 'm'], H: ['µ', 'm'], Hz: ['k'], V: ['m'], A: ['µ', 'm'] };
const SPOKEN = { k: 'kilo, thousand', M: 'mega, million', m: 'milli, thousandth', µ: 'micro, millionth', n: 'nano', p: 'pico' };

/** step: a number, or 'sold' to walk along the values that shops have. Returns { element, set }. */
export function valueField({ label, unit, value, step = 'sold', min, max, onChange }) {
  const element = Object.assign(document.createElement('div'), { className: 'number' });
  const name = Object.assign(document.createElement('label'), { textContent: label });
  const input = Object.assign(document.createElement('input'), {
    type: 'text', inputMode: 'decimal', autocomplete: 'off', id: `field-${label.toLowerCase().replace(/\W+/g, '-')}`,
  });
  name.htmlFor = input.id;
  let current = value;
  const answer = Object.assign(document.createElement('p'), { className: 'answer', hidden: true });
  answer.setAttribute('role', 'status');
  const say = (text, bad) => { answer.textContent = text; answer.hidden = !text; answer.dataset.state = bad ? 'bad' : ''; };
  const show = () => { input.value = write(current, unit, 4); };
  const change = (v) => {
    current = Math.min(max, Math.max(min, Number(v.toPrecision(6))));
    say('');
    show();
    onChange(current);
  };
  const button = (text, spoken, action) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text });
    b.setAttribute('aria-label', `${label}: ${spoken}`);
    b.addEventListener('click', action);
    return b;
  };
  const go = (way) => change(step === 'sold' ? nextSold(current, way) ?? current : current + way * step);

  const keys = Object.assign(document.createElement('div'), { className: 'sum-keys', hidden: true });
  keys.append(...(LETTERS[unit] ?? []).map((letter) => button(letter + unit, SPOKEN[letter], () => {
    // Replace the letter that is there: "4.7 n" becomes "4.7 µ"
    input.value = `${input.value.replace(/[^\d.,−-]/g, '')} ${letter}`;
    input.dispatchEvent(new Event('input'));
    input.setSelectionRange(input.value.length, input.value.length);
  })));
  keys.addEventListener('mousedown', (e) => e.preventDefault()); // or the keyboard would close

  input.addEventListener('input', () => {
    const typed = read(input.value.replace('−', '-'));
    if (typed === null) say(input.value.trim() ? 'Can’t read this yet' : '', true);
    else if (typed < min || typed > max) say(`Must be between ${write(min, unit)} and ${write(max, unit)}`, true);
    else { current = typed; say(`= ${write(current, unit, 4)}`); onChange(current); }
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  input.addEventListener('focus', () => { keys.hidden = !keys.childElementCount; say(''); input.select(); });
  input.addEventListener('blur', () => {
    if (answer.dataset.state === 'bad') say(`“${input.value}” can’t be used. Still ${write(current, unit, 4)}.`, true);
    else say('');
    show();
    setTimeout(() => { keys.hidden = true; }, 300); // not at once: things below would jump away from the finger
  });
  show();
  element.append(name, button('−', 'less', () => go(-1)), input, button('+', 'more', () => go(1)), answer, keys);
  return { element, set(v) { current = v; show(); } };
}

/** A slider with its number. Returns { element, set }. */
export function sliderField({ label, unit, value, min, max, step = 1, onChange }) {
  const element = document.createElement('label');
  const name = Object.assign(document.createElement('span'), { textContent: label });
  const number = document.createElement('output');
  const input = Object.assign(document.createElement('input'), { type: 'range', min, max, step, value });
  input.id = `slide-${label.toLowerCase().replace(/\W+/g, '-')}`;
  const show = () => {
    number.textContent = unit === '%' ? `${input.value}%` : `${input.value} ${unit}`;
    input.style.setProperty('--filled', (input.value - min) / (max - min));
  };
  input.addEventListener('input', () => { show(); onChange(Number(input.value)); });
  show();
  element.append(name, number, input);
  return { element, set(v) { input.value = v; show(); } };
}
