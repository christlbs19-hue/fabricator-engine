// programPanel.js — the Program tab: makes or chooses the circuit that drives the machine, shows its
// program and what the sensors feel, and which part of the circuit is which part of the machine.

import { arranger } from '../circuit/arranger.js';
import { PARTS, labelOf } from '../circuit/parts.js';
import { setupPicoPanel } from '../circuit/pico/panel.js';
import { freshName, keep, keepChange, keptCircuits, openKept } from '../circuit/store.js';
import { tidy } from '../circuit/tidy.js';
import { fillChoice } from '../ui/choice.js';
import { writeSteady } from '../ui/steady.js';
import { CircuitDrive } from './circuitDrive.js';
import { canLink, roleOf } from './machineCircuit.js';
import { makeCircuit, setPlaces } from './makeCircuit.js';

const el = (id) => document.getElementById(id);
const make = (tag, more = {}) => Object.assign(document.createElement(tag), more);
const DEG = 180 / Math.PI;
const NOTHING = 'nothing';

/** What a sensor feels, in words: [[number, digits, unit]] or a text. */
const FEELS = {
  distance: ({ metres }) => (metres === null ? 'nothing near' : [metres * 100, 1, ' cm']),
  balance: ({ accel: [x, y, z] }) => [Math.atan2(Math.hypot(x, y), z) * DEG, 0, '° from level'],
  angle: ({ angle }) => [angle, 0, '°'],
  line: ({ dark, lost }) => (lost ? 'sees no floor. It has to look down, less than 2 cm above it' : dark > 0.5 ? 'black' : 'light'),
  touch: ({ pressed }) => (pressed ? 'pressed' : 'free'),
  force: ({ newton }) => [newton, newton < 10 ? 2 : 1, ' N'],
  knob: ({ turn }) => [turn, 0, '%'],
};

export class ProgramPanel {
  /** page: { settings, save(), again() builds anew, say(text), mode(driven) }. */
  constructor(page) {
    this.page = page;
    this.drive = new CircuitDrive((id) => this.pico.update(id));
    this.pico = setupPicoPanel({
      runner: this.drive.runner,
      power: () => this.page.play(),
      change: (part, code) => this.drive.change(part.id, 'code', code),
    });
    this.notes = [];
    el('make-circuit').addEventListener('click', () => this.make());
    el('pick-circuit').addEventListener('change', () => { if (el('pick-circuit').value) this.use(el('pick-circuit').value, {}); });
    el('other-circuit').addEventListener('click', () => this.use(null, {}));
    // The Circuit page shows the open circuit, so make it this one
    el('open-circuit').addEventListener('click', () => { if (this.drive.circuit) keep(this.drive.circuit); });
    fillChoice(el('who'), 'who-choice', [['circuit', 'By the circuit'], ['hand', 'By hand']], page.settings.byHand ? 'hand' : 'circuit', (who) => {
      page.settings.byHand = who === 'hand';
      page.save();
      this.show(this.sim, this.names, this.wheels);
    });
  }

  /** Is it the circuit that drives? */
  get driven() { return Boolean(this.drive.machine); }

  // ---- Choosing -------------------------------------------------------------------------------

  use(name, links, notes = []) {
    Object.assign(this.page.settings, { circuit: name, links, byHand: false });
    el('who').querySelector('input[value="circuit"]').checked = true;
    this.notes = notes;
    this.page.save();
    this.show(this.sim, this.names, this.wheels);
  }

  async make() {
    const button = el('make-circuit');
    button.disabled = true;
    const { circuit, links, notes } = makeCircuit(this.sim, this.wheels, (id) => this.names.get(id));
    try {
      setPlaces(circuit, await tidy(circuit, await arranger()));
    } catch (error) {
      // Without internet the parts stand in a simple grid
      console.error(error);
      setPlaces(circuit, new Map(circuit.parts.map((p, i) => [p.id, { x: (i % 5) * 260, y: Math.floor(i / 5) * 360, turn: 0 }])));
    }
    circuit.name = freshName('Machine circuit');
    keepChange(circuit);
    button.disabled = false;
    this.use(circuit.name, links, notes);
    this.page.say('The circuit is ready. The program starts now.');
  }

  /** Call after the machine was built, and after another choice. */
  show(sim, names, wheels) {
    Object.assign(this, { sim, names, wheels });
    const { settings } = this.page;
    this.drive.close();
    let circuit = null;
    if (settings.circuit) {
      try {
        circuit = openKept(settings.circuit);
        if (!settings.byHand) this.drive.open(sim, settings.circuit, settings.links);
      } catch (error) {
        console.error(error);
        this.page.say(`The circuit “${settings.circuit}” isn’t there any more.`);
        Object.assign(settings, { circuit: null, links: {} });
      }
    }
    el('no-circuit').hidden = Boolean(circuit);
    el('give-program').hidden = Boolean(circuit) || !sim.record.parts.some((p) => p.real && roleOf(p.real));
    el('has-circuit').hidden = !circuit;
    this.pico.choose(this.drive.pico);
    if (circuit) {
      el('circuit-name').textContent = circuit.name;
      this.showNotes();
      this.showLinks(circuit);
      this.showControls();
    } else this.showChoices(sim);
    this.showFeels();
    this.page.mode(this.driven);
  }

  /** Back to the start: the program too. */
  restart() {
    if (!this.driven) return;
    this.drive.start();
    this.pico.choose(this.drive.pico);
    this.showControls();
  }

  /** Coming back from the Circuit page: was the circuit changed there? */
  lookAgain() {
    if (!this.driven) return this.show(this.sim, this.names, this.wheels);
    let now = null;
    try { now = openKept(this.page.settings.circuit); } catch { /* it was deleted: show() says so */ }
    if (JSON.stringify(now) !== JSON.stringify(this.drive.circuit)) this.show(this.sim, this.names, this.wheels);
  }

  // ---- Lists ----------------------------------------------------------------------------------

  showChoices(sim) {
    const able = sim.record.parts.some((p) => p.real && roleOf(p.real));
    el('make-circuit').disabled = !able;
    el('make-why').textContent = able ? 'It connects the motors and sensors of this machine with a Raspberry Pi Pico, with a battery and drivers, and writes a first program. You can change all of it.'
      : 'This machine has no motors or sensors yet. Add some on the Model page, under “Real part”.';
    const fits = keptCircuits().filter(({ name }) => { try { return openKept(name).parts.some(canLink); } catch { return false; } });
    el('pick-circuit').replaceChildren(new Option(fits.length ? 'Choose…' : 'None fits yet', ''), ...fits.map(({ name }) => new Option(name, name)));
    el('pick-circuit').disabled = !fits.length;
  }

  showNotes() {
    el('circuit-notes').hidden = !this.notes.length;
    el('circuit-notes').replaceChildren(...this.notes.map((textContent) => make('li', { textContent })));
  }

  /** Which part of the circuit is which part of the machine. */
  showLinks(circuit) {
    const { settings } = this.page;
    const linked = this.drive.machine?.links ?? new Map(Object.entries(settings.links));
    const parts = circuit.parts.filter(canLink);
    el('links-box').hidden = !parts.length;
    el('links').replaceChildren(...parts.map((part) => {
      const label = make('label', { className: 'picker' });
      const text = labelOf(part);
      const select = make('select');
      const fits = this.sim.record.parts.filter((p) => p.real && roleOf(p.real) === part.type);
      select.append(new Option(NOTHING, NOTHING), ...fits.map((p) => new Option(this.names.get(p.id), p.id)));
      select.value = linked.get(part.id) ?? NOTHING;
      select.addEventListener('change', () => {
        const id = select.value === NOTHING ? null : Number(select.value);
        // Two parts of the circuit can't be the same motor: the other one gives it up
        settings.links = Object.fromEntries([...linked].filter(([, other]) => other !== id));
        settings.links[part.id] = id;
        this.page.save();
        this.show(this.sim, this.names, this.wheels);
      });
      label.append(make('span', { textContent: `${part.id} · ${PARTS[part.type].name}${text && PARTS[part.type].named ? `, ${text}` : ''}` }), select);
      return label;
    }));
  }

  /** Buttons and knobs that are only in the circuit, not on the machine. */
  showControls() {
    const { machine } = this.drive;
    const list = (machine?.circuit.parts ?? []).filter((p) => ['button', 'switch', 'potentiometer', 'changeover'].includes(p.type) && !machine.links.has(p.id));
    el('controls-box').hidden = !list.length;
    const change = (part, key, value, keepIt) => {
      if (keepIt) this.drive.change(part.id, key, value); else part.values[key] = value;
      machine.electric.changed(part);
    };
    el('circuit-controls').replaceChildren(...list.map((part) => {
      const name = `${part.id} · ${PARTS[part.type].name}`;
      if (part.type === 'potentiometer') {
        const label = make('label', { textContent: name });
        const input = make('input', { type: 'range', min: 0, max: 100, value: part.values.turn });
        const paint = () => input.style.setProperty('--filled', input.value / 100);
        input.addEventListener('input', () => { change(part, 'turn', Number(input.value)); paint(); });
        paint();
        label.append(input);
        return label;
      }
      const button = make('button', { type: 'button' });
      if (part.type === 'button') {
        button.textContent = `Hold: ${name}`;
        const set = (on) => () => { change(part, 'on', on); button.classList.toggle('held', on); };
        button.addEventListener('pointerdown', (e) => { button.setPointerCapture(e.pointerId); set(true)(); });
        for (const event of ['pointerup', 'pointercancel', 'blur']) button.addEventListener(event, set(false));
        button.addEventListener('contextmenu', (e) => e.preventDefault());
        return button;
      }
      const write = () => { button.textContent = `${name}: ${part.type === 'switch' ? (part.values.on ? 'on' : 'off') : part.values.to}`; };
      button.addEventListener('click', () => {
        if (part.type === 'switch') change(part, 'on', !part.values.on, true);
        else change(part, 'to', part.values.to === 'A' ? 'B' : 'A', true);
        write();
      });
      write();
      return button;
    }));
  }

  showFeels() {
    this.senses = this.drive.machine?.senses.list ?? [];
    el('feels-box').hidden = !this.senses.length;
    el('feels').replaceChildren(...this.senses.map((s, i) => {
      const row = make('div');
      const used = [...this.drive.machine.links.values()].includes(s.id);
      row.append(make('dt', { textContent: this.names.get(s.id) + (used ? '' : ' (not in the circuit)') }), make('dd', { id: `feels-${i}`, textContent: '–' }));
      return row;
    }));
  }

  // ---- Live -------------------------------------------------------------------------------------

  /** Ten times per second. */
  live() {
    const { machine } = this.drive;
    if (!machine) return;
    this.senses.forEach((s, i) => {
      const said = FEELS[s.type](s.felt);
      if (typeof said === 'string') { const box = el(`feels-${i}`); if (box.textContent !== said) box.textContent = said; } else writeSteady(`feels-${i}`, ...said);
    });
    // What is wrong in the circuit, the worst first
    const { electric } = machine;
    const broken = machine.circuit.parts.filter((p) => p.broken).map((p) => `${p.id} is broken: ${p.broken} Press “Back to the start” for a new one.`);
    const wrong = [...electric.wrong].filter(([id]) => !machine.circuit.parts.find((p) => p.id === id)?.broken).sort((a, b) => (a[1].state === 'bad' ? 0 : 1) - (b[1].state === 'bad' ? 0 : 1)).map(([id, { text }]) => `${id}: ${text}`);
    const all = [...broken, ...wrong].slice(0, 3);
    const box = el('problems');
    box.hidden = !all.length;
    if (box.dataset.key !== all.join()) { box.dataset.key = all.join(); box.replaceChildren(...all.map((textContent) => make('li', { textContent }))); }
  }
}
