// numberField.js — a number you can type exactly, with − and + for fingers.
// Sums work too: "50-8". Many tablet keyboards have no + × ÷ for numbers, so while you type
// there is a row of keys with those below the field.

import { calculate, isSum } from './sums.js';

const KEYS = [['+', 'plus'], ['−', 'minus'], ['×', 'times'], ['÷', 'divided by'], ['( )', 'bracket']];
const MOST = 10_000; // 10 m: a slip of the finger like 1e9 would break the picture
const count = (text, sign) => text.split(sign).length - 1;
const tidy = (v) => Math.round(v * 1000) / 1000;

/**
 * Returns { element, input, value, ok, set(v) }. ok: what is typed there can be used. onChange(value) only fires for valid numbers.
 * id: only needed if the same label is on the page twice.
 */
export function numberField({ label, id = label, unit = 'mm', value, step = 1, min = -Infinity, max = MOST, onChange }) {
  const element = document.createElement('div');
  element.className = 'number';
  const name = document.createElement('label');
  const input = Object.assign(document.createElement('input'), {
    type: 'text', inputMode: 'decimal', autocomplete: 'off',
    id: `field-${id.toLowerCase().replace(/\W+/g, '-')}`,
  });
  name.htmlFor = input.id;
  name.textContent = unit ? `${label}, ${unit}` : label;
  let current = value;
  const show = () => { input.value = String(tidy(current)); };
  const change = (v) => {
    current = Math.min(max, Math.max(min, -max, tidy(v)));
    say('');
    show();
    onChange(current);
  };
  const plain = (text, spoken, action) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text });
    b.setAttribute('aria-label', `${label}: ${spoken}`);
    b.addEventListener('click', action);
    return b;
  };
  const button = (text, spoken, direction) =>
    plain(text, spoken, () => change(current + direction * (typeof step === 'function' ? step() : step)));

  const answer = Object.assign(document.createElement('p'), { className: 'answer', hidden: true });
  answer.setAttribute('role', 'status');
  const say = (text, bad = false) => {
    answer.textContent = text;
    answer.hidden = !text;
    answer.dataset.state = bad ? 'bad' : '';
  };
  const keys = Object.assign(document.createElement('div'), { className: 'sum-keys', hidden: true });
  keys.append(...KEYS.map(([key, spoken]) => plain(key, spoken, () => {
    const { selectionStart: from, selectionEnd: to, value, value: { length } } = input;
    // One key for both brackets: it closes the one that is open.
    const bracket = count(value.slice(0, from), '(') > count(value.slice(0, from), ')') ? ')' : '(';
    const text = key === '( )' ? bracket : key;
    // Right after opening, everything is selected. Then "−" means: this number minus …
    const goesOn = text !== '(' && from === 0 && to === length;
    input.setRangeText(text, goesOn ? length : from, to, 'end');
    input.dispatchEvent(new Event('input'));
  })));
  keys.addEventListener('mousedown', (e) => e.preventDefault()); // or the keyboard would close

  input.addEventListener('input', () => {
    const typed = calculate(input.value);
    if (typed === null) say(input.value.trim() ? 'Can’t read this yet' : '', true);
    else if (typed < min) say(`Must be at least ${min}`, true);
    else if (Math.abs(typed) > max) say(`Must be at most ${max}`, true);
    else {
      current = tidy(typed);
      say(isSum(input.value) ? `= ${current}` : '');
      onChange(current);
    }
  });
  input.addEventListener('keydown', (e) => {
    // Enter means "done". Not while the last thing typed can't be used.
    if (e.key === 'Enter' && answer.dataset.state === 'bad') e.stopPropagation();
  });
  input.addEventListener('blur', () => {
    if (answer.dataset.state === 'bad') say(`“${input.value}” can’t be used. Still ${tidy(current)}.`, true);
    else say('');
    show();
    // Not at once: what is below would jump up, away from the finger that is tapping it.
    setTimeout(() => { keys.hidden = document.activeElement !== input; }, 300);
  });
  input.addEventListener('focus', () => {
    keys.hidden = false;
    say('');
    input.select();
  });
  show();
  element.append(name, button('−', 'less', -1), input, button('+', 'more', 1));
  if (min < 0) { // many number keyboards have no minus sign
    name.after(plain('±', 'the other way', () => change(-current)));
    element.classList.add('signed');
  }
  element.append(answer, keys);
  return { element, input, get value() { return current; }, get ok() { return answer.dataset.state !== 'bad'; }, set(v) { current = v; show(); } };
}
