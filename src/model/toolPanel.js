// toolPanel.js — shows the open tool: its choices, its numbers, and Done / Cancel.

import { fillChoice } from '../ui/choice.js';
import { numberField } from '../ui/numberField.js';

const el = (id) => document.getElementById(id);

export class ToolPanel {
  /** onChange(key, value), snap(): the step for the − and + buttons */
  constructor({ onChange, snap }) {
    this.onChange = onChange;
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
    const inputs = [];
    for (const { key, label, options } of tool.choices ?? []) {
      const group = document.createElement('div');
      group.className = 'choice';
      group.setAttribute('role', 'radiogroup');
      group.setAttribute('aria-label', label);
      fillChoice(group, `tool-${key}`, options, tool.values[key], (value) => this.onChange(key, value));
      inputs.push(group);
    }
    for (const { key, label, unit, min, step } of tool.fields) {
      const field = numberField({
        label, unit, min, step: step ?? this.snap, value: tool.values[key], onChange: (value) => this.onChange(key, value),
      });
      this.fields.set(key, field);
      inputs.push(field.element);
    }
    el('tool-inputs').replaceChildren(...inputs);
  }

  /** After an arrow moved: new numbers, without building everything again. but: the field someone is typing in. */
  refresh(tool, but = null) {
    for (const [key, field] of this.fields) if (key !== but) field.set(tool.values[key]);
  }

  /** What a tool found out, for tools that only look. */
  showResult({ result }) {
    el('tool-result').textContent = result ?? '';
    el('tool-result').hidden = !result;
  }

  /** fits: a value that would work, for the tool's "limit" field. */
  fail(message, fits = null) {
    el('tool-error').textContent = message ?? '';
    el('tool-error').hidden = !message;
    const field = message && fits !== null && this.tool?.fields.find((f) => f.key === this.tool.limit);
    this.fits = fits;
    el('tool-fits').hidden = !field;
    if (field) el('tool-fits').textContent = `Use ${Math.abs(fits)} ${field.unit ?? 'mm'}`;
  }
}
