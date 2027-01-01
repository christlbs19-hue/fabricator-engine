// toolPanel.js — shows the open tool: its choices, its numbers, and Done / Cancel.

import { fillChoice } from '../ui/choice.js';
import { LEAST, thinWarning } from '../library/warnings.js';
import { numberField } from '../ui/numberField.js';

const el = (id) => document.getElementById(id);

export class ToolPanel {
  /** onChange(key, value), snap(): the step for the − and + buttons */
  constructor({ onChange, snap }) {
    this.onChange = (key, value) => { onChange(key, value); this.warn(this.tool); };
    this.snap = snap;
    this.fields = new Map();
    this.fits = null; // the value the "Use …" button fills in
    el('tool-fits').addEventListener('click', () => {
      const { tool: { limit }, fits } = this;
      this.fields.get(limit).set(fits);
      this.onChange(limit, fits);
    });
  }

  show(tool) {
    this.tool = tool;
    el('tool').hidden = !tool;
    this.fields.clear();
    el('tool-inputs').replaceChildren(); // two fields with the same name would mix up their labels
    if (!tool) return;
    el('tool-title').textContent = tool.title;
    el('tool-note').textContent = tool.note ?? '';
    el('tool-note').hidden = !tool.note;
    this.showResult(tool);
    this.warn(tool);
    const inputs = [];
    const choice = ({ key, label, options }) => {
      const group = document.createElement('div');
      group.className = options.length > 4 ? 'choice thirds' : 'choice'; // five words in one row can't be read
      group.setAttribute('role', 'radiogroup');
      group.setAttribute('aria-label', label);
      fillChoice(group, `tool-${key}`, options, tool.values[key], (value) => this.onChange(key, value));
      return group;
    };
    for (const one of tool.choices ?? []) inputs.push(choice(one));
    for (const one of tool.fields) {
      const { key, label, unit, min, max, step } = one;
      if (one.text || one.options) { // between the numbers it needs its name above it
        const box = document.createElement(one.text ? 'label' : 'div');
        box.className = one.text ? 'name' : 'named-choice';
        box.append(Object.assign(document.createElement('span'), { textContent: label }), one.text ? this.textInput(tool, key) : choice(one));
        inputs.push(box);
        continue;
      }
      const field = numberField({
        label, unit, min, max, step: step ?? this.snap, value: tool.values[key], onChange: (value) => this.onChange(key, value),
      });
      this.fields.set(key, field);
      inputs.push(field.element);
    }
    el('tool-inputs').replaceChildren(...inputs);
  }

  textInput(tool, key) {
    const input = Object.assign(document.createElement('input'), { type: 'text', maxLength: 50, autocomplete: 'off', value: tool.values[key], id: `field-${key}` });
    input.addEventListener('input', () => this.onChange(key, input.value));
    return input;
  }

  /** After an arrow moved: new numbers, without building everything again. but: the field someone is typing in. */
  refresh(tool, but = null) {
    for (const [key, field] of this.fields) if (key !== but) field.set(tool.values[key]);
    this.warn(tool);
  }

  /** What is hard to make like this, or why it can't be made. It never stops you. */
  warn(tool) {
    const box = el('tool-warning');
    const sizes = (tool?.fields ?? []).filter((f) => f.min === LEAST && (f.unit ?? 'mm') === 'mm').map((f) => tool.values[f.key]);
    const list = tool?.warnings ?? [thinWarning(sizes)].filter(Boolean);
    box.replaceChildren(...list.map((text) => Object.assign(document.createElement('p'), { textContent: text })));
    box.hidden = !list.length;
  }

  /** What a tool found out, for tools that only look. */
  showResult({ result, wrong }) {
    el('tool-result').dataset.state = wrong ? 'bad' : '';
    el('tool-result').textContent = result ?? '';
    el('tool-result').classList.toggle('many', /\n/.test(result ?? ''));
    el('tool-result').hidden = !result;
  }

  /** fits: a value that would work, for the tool's "limit" field. */
  fail(message, wanted = null) {
    const fits = wanted !== null && this.tool?.fitting && this.tool.limit ? this.tool.fitting(wanted) : wanted;
    el('tool-error').textContent = message ?? '';
    el('tool-error').hidden = !message;
    const field = message && fits !== null && this.tool?.fields.find((f) => f.key === this.tool.limit);
    this.fits = fits;
    el('tool-fits').hidden = !field;
    if (field) el('tool-fits').textContent = `Use ${Math.abs(fits)} ${field.unit ?? 'mm'}`;
  }
}
