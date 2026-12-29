// choice.js — a row of options where exactly one is chosen (radio buttons in disguise).

/** options: [[value, label]]. The element with this id becomes the group. */
export function setupChoice(id, options, startValue, onChange) {
  fillChoice(document.getElementById(id), id, options, startValue, onChange);
}

export function fillChoice(group, id, options, startValue, onChange) {
  group.append(...options.map(([value, text]) => {
    const label = document.createElement('label');
    const input = Object.assign(document.createElement('input'), {
      type: 'radio', name: id, value, checked: value === startValue,
    });
    input.addEventListener('change', () => onChange(value));
    const name = document.createElement('span');
    name.textContent = text;
    label.append(input, name);
    return label;
  }));
}
