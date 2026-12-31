// slider.js — connects one slider: sets its range, shows its value, reports changes.

/**
 * range: { min, max, step } in the units the code uses.
 * digits: how many after the point, or a function that says so for a value.
 * scale: what to multiply by for the screen (metres → mm is 1000).
 */
export function setupSlider(id, range, { unit = '', digits = 0, scale = 1 }, startValue, onChange) {
  const input = document.getElementById(id);
  const label = document.getElementById(`${id}-value`);
  const toScreen = (v) => Number((v * scale).toFixed(4)); // hides rounding dust like 4.000000001
  const show = () => {
    const value = Number(input.value);
    label.textContent = `${value.toFixed(typeof digits === 'function' ? digits(value) : digits)}${unit === '°' || unit === '%' ? '' : ' '}${unit}`;
    // The coloured part of the track, left of the knob (see style.css)
    input.style.setProperty('--filled', (value - input.min) / (input.max - input.min));
  };
  Object.assign(input, { min: toScreen(range.min), max: toScreen(range.max), step: toScreen(range.step) });
  input.value = toScreen(startValue);
  input.disabled = false;
  show();
  input.addEventListener('input', () => {
    show();
    onChange(Number(input.value) / scale);
  });
  return {
    get value() { return Number(input.value) / scale; },
    // Setting .value from code does not fire "input", so this can't loop back.
    set(value) { input.value = toScreen(value); show(); },
  };
}
