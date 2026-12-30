// numberField.js — a number you can type exactly, with − and + for fingers.

/** Returns { element, value, set(v) }. onChange(value) only fires for valid numbers. */
export function numberField({ label, unit = 'mm', value, step = 1, min = -Infinity, onChange }) {
  const element = document.createElement('div');
  element.className = 'number';
  const name = document.createElement('label');
  const input = Object.assign(document.createElement('input'), {
    type: 'text', inputMode: 'decimal', autocomplete: 'off',
    id: `field-${label.toLowerCase().replace(/\W+/g, '-')}`,
  });
  name.htmlFor = input.id;
  name.textContent = unit ? `${label}, ${unit}` : label;
  let current = value;
  const show = () => { input.value = String(Math.round(current * 1000) / 1000); };
  const change = (v) => {
    current = Math.max(min, Math.round(v * 1000) / 1000);
    show();
    onChange(current);
  };
  const button = (text, spoken, direction) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text });
    b.setAttribute('aria-label', `${label}: ${spoken}`);
    b.addEventListener('click', () => change(current + direction * (typeof step === 'function' ? step() : step)));
    return b;
  };
  input.addEventListener('input', () => {
    const typed = Number(input.value.replace(',', '.')); // many keyboards type a comma
    if (input.value.trim() === '' || !Number.isFinite(typed) || typed < min) return;
    current = typed;
    onChange(current);
  });
  input.addEventListener('blur', show);
  input.addEventListener('focus', () => input.select());
  show();
  element.append(name, button('−', 'less', -1), input, button('+', 'more', 1));
  if (min < 0) { // many number keyboards have no minus sign
    const flip = Object.assign(document.createElement('button'), { type: 'button', textContent: '±' });
    flip.setAttribute('aria-label', `${label}: the other way`);
    flip.addEventListener('click', () => change(-current));
    name.after(flip);
    element.classList.add('signed');
  }
  return { element, get value() { return current; }, set(v) { current = v; show(); } };
}
