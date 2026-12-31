// motorPanel.js — a slider for every motor, and what the motor does with it.

import { writeSteady } from '../ui/steady.js';
import { strongest } from './motors.js';

const SAID = 8; // times that live() runs: long enough to read it
const DEG = Math.PI / 180;
const el = (tag, more = {}) => Object.assign(document.createElement(tag), more);
const signed = (v) => String(v).replace('-', '−');
const digits = (v) => (v < 0.095 ? 3 : v < 0.95 ? 2 : 1);

/** What the slider of each kind of motor does: { min, max, step, start, text, set }. */
function sliderOf(d) {
  const { motor } = d;
  if (d.kind === 'servo' && motor.linear) {
    const [low, high] = d.joint.range.map((v) => v / 1000);
    return { min: 0, max: 100, step: 1, text: (v) => (d.card.moves.twin ? v ? `${Math.round((v / 100) * 2 * (high - low) * 1000)} mm open` : 'closed' : v ? `${Math.round((v / 100) * (high - low) * 1000)} mm out` : 'in'), set: (v) => { d.command = low + (v / 100) * (high - low); } };
  }
  const half = (motor.range ?? 180) / 2;
  if (d.kind === 'servo') return { min: -half, max: half, step: half > 200 ? 5 : 1, text: (v) => `${signed(v)}°`, set: (v) => { d.command = v * DEG; } };
  if (d.kind === 'stepper') {
    const most = Math.round((d.fastest / (2 * Math.PI)) * 60 * 0.6);
    return { min: -most, max: most, step: most > 60 ? 5 : 1, rests: true, text: (v) => (v ? `${signed(v)} turns per minute` : 'holds'), set: (v) => { d.command = (v * 2 * Math.PI) / 60; } };
  }
  if (d.kind === 'solenoid') return { min: 0, max: 1, step: 1, rests: true, text: (v) => (v ? 'on' : 'off'), set: (v) => { d.command = v; } };
  return { min: -100, max: 100, step: 5, rests: true, text: (v) => (v ? `${signed(v)}%` : 'off'), set: (v) => { d.command = v / 100; } };
}

export class MotorPanel {
  constructor(place, { onUse }) {
    this.place = place;
    this.onUse = onUse;
    this.rows = [];
  }

  show(drives) {
    const names = drives.map((d) => d.name);
    this.rows = drives.map((d, i) => {
      const same = names.filter((n) => n === d.name).length > 1;
      const name = same ? `${d.name}, ${names.slice(0, i + 1).filter((n) => n === d.name).length}` : d.name;
      const slider = sliderOf(d);
      const row = el('div', { className: 'motor' });
      const label = el('label');
      const [title, output] = [el('span', { textContent: name }), el('output')];
      const input = el('input', { type: 'range', min: slider.min, max: slider.max, step: slider.step, value: 0, id: `motor-${i}` });
      const live = el('div', { className: 'live' });
      const [text, bar] = [el('span', { id: `motor-live-${i}`, textContent: '–' }), el('div', { className: 'bar' })];
      const filled = el('i');
      bar.append(filled);
      live.append(text, bar);
      label.append(title, output, input);
      row.append(label, live);
      const skips = { lag: 0, left: 0 }; // for how many more pictures to say that a stepper skips steps
      const write = () => {
        output.textContent = skips.left ? 'too much: it skips steps' : slider.text(Number(input.value));
        input.style.setProperty('--filled', (input.value - slider.min) / (slider.max - slider.min));
      };
      input.addEventListener('input', () => {
        // Close to the middle it snaps to 0, or a finger would hardly find "off"
        if (slider.min < 0 && Math.abs(input.value) < 0.04 * slider.max) input.value = 0;
        slider.set(Number(input.value));
        write();
        this.onUse(d);
      });
      write();
      return { d, name, row, input, text, filled, slider, write, skips };
    });
    this.place.replaceChildren(...this.rows.map((r) => r.row));
  }

  nameOf(d) { return this.rows.find((r) => r.d === d)?.name ?? d.name; }

  /** The sliders follow: after a reset, or when arrows on the picture drive. */
  follow() {
    for (const { d, input, write, slider } of this.rows) {
      const { motor } = d;
      const value = d.kind === 'servo' && motor.linear ? (100 * (d.command - d.joint.range[0] / 1000)) / ((d.joint.range[1] - d.joint.range[0]) / 1000)
        : d.kind === 'servo' ? d.command / DEG : d.kind === 'stepper' ? (d.command * 60) / (2 * Math.PI) : d.kind === 'solenoid' ? d.command : 100 * d.command;
      input.value = value;
      write();
    }
  }

  lock(yes) { for (const { input } of this.rows) input.disabled = yes; }

  /** Live: how hard it works. */
  live() {
    this.rows.forEach(({ d, row, filled, skips, write }, i) => {
      const most = strongest(d.motor);
      const unit = d.motor.linear || d.kind === 'solenoid' ? 'N' : 'N·m';
      const works = d.working ??= { value: 0 };
      works.value += 0.25 * (Math.abs(d.torque) - works.value);
      const share = Math.min(1, works.value / most);
      writeSteady(`motor-live-${i}`, works.value, digits(most), ` of ${most.toFixed(digits(most))} ${unit}`);
      filled.style.transform = `scaleX(${share})`;
      if (d.kind === 'stepper') { // the field runs on and the shaft doesn't follow
        const lag = d.field - d.angle;
        const before = skips.left > 0;
        skips.left = Math.abs(lag - skips.lag) > (4 * Math.PI) / d.motor.steps ? SAID : Math.max(0, skips.left - 1);
        skips.lag = lag;
        if (before !== skips.left > 0) write();
      }
      row.dataset.state = skips.left ? 'bad' : share > 0.9 ? 'bad' : share > 0.6 ? 'careful' : 'good';
    });
  }
}
