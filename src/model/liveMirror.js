// liveMirror.js — the "Live mirror" part of the panel: which way, where, and copying one
// side over. The mirroring itself happens in modeler.js.

import { setupChoice } from '../ui/choice.js';
import { numberField } from '../ui/numberField.js';
import { planeAcross } from './tools.js';

const el = (id) => document.getElementById(id);
const SIDES = { x: ['Left', 'right'], y: ['Front', 'back'], z: ['Bottom', 'top'] };
const MIRRORED = new Set(['box', 'cylinder', 'push', 'size', 'edges', 'extrude', 'revolve', 'shell', 'path', 'loft', 'slope', 'inset', 'holes', 'fill', 'real']);

export class LiveMirror {
  /** box(): the size of what is chosen. onChange(): the mirror moved or was switched. */
  constructor({ box, snap, onChange, copyOver }) {
    this.axis = 'off';
    this.at = 0;
    this.onChange = onChange;
    this.position = numberField({
      label: 'Position', value: 0, step: snap, onChange: (at) => { this.at = at; onChange(); },
    });
    el('live-position').append(this.position.element);
    setupChoice('live', [['off', 'Off'], ['x', 'X'], ['y', 'Y'], ['z', 'Z']], 'off', (axis) => {
      this.axis = axis;
      if (this.plane) {
        const n = 'xyz'.indexOf(axis);
        const { min, max } = box();
        this.at = Math.round((min[n] + max[n]) * 500) / 1000;
        this.position.set(this.at);
        const [low, high] = SIDES[axis];
        el('keep-low').textContent = `${low} → ${high}`;
        el('keep-high').textContent = `${high[0].toUpperCase()}${high.slice(1)} → ${low.toLowerCase()}`;
      }
      el('live-more').hidden = !this.plane;
      onChange();
    });
    // The side the normal points to is the one that stays.
    el('keep-high').addEventListener('click', () => copyOver(this.plane));
    el('keep-low').addEventListener('click', () => copyOver({ ...this.plane, normal: this.plane.normal.map((v) => -v) }));
  }

  get plane() {
    return this.axis === 'off' ? null : planeAcross(this.axis, this.at);
  }

  /** The step, done on both sides if the mirror is on. */
  apply(step, plane = this.plane) {
    return step && plane && MIRRORED.has(step.type) ? { ...step, mirror: plane } : step;
  }
}
