// toolFinder.js — "What do you want to make?" Finds a tool by what it is good for, in your own
// words. If the tool needs something chosen first, it says what to tap and then opens by itself.

import { TERMS } from './terms.js';

const el = (id) => document.getElementById(id);
const USED = 'fabricator-found';

/**
 * button: the button that starts it. needs: what must be chosen first (see NEEDS).
 * words: what people may call it, also in other CAD programs.
 */
const GOALS = [
  { title: 'Make a hole', words: 'hole drill screw opening bore pocket cut out', button: 'hole', needs: 'face', then: 'Choose the screw. Tap the face again for more holes.' },
  { title: 'Make it bigger or smaller', words: 'size resize scale gizmo handle bigger smaller stretch longer shorter wider percent drag', button: 'change-size', needs: 'part' },
  { title: 'Make one side longer or shorter', words: 'size resize scale longer shorter taller wider thicker thinner extend push pull offset stretch', needs: 'face', then: 'Drag the arrow, or tap the size.' },
  { title: 'Soft corners', words: 'round rounded fillet smooth soft corner edge radius', needs: 'edge', then: 'Drag the arrow to round it. “All like it” takes more edges.' },
  { title: 'Cut the corners off', words: 'bevel chamfer slanted corner edge cut off', needs: 'edge', then: 'Choose “Bevel”, then drag the arrow.' },
  { title: 'Make a tray, box or case', words: 'tray case box hollow shell container cup walls enclosure housing empty inside thin', button: 'hollow', needs: 'face', then: 'The face you tap becomes the opening.' },
  { title: 'Tray, raised step or rim', words: 'inset offset rim lip edge tray recess pocket step border frame lid', button: 'inset', needs: 'face', then: 'Choose what to make, then set the edge.' },
  { title: 'Remove a hole', words: 'fill close delete hole plug patch heal', button: 'fill', needs: 'hole' },
  { title: 'Close an opening with a lid', words: 'lid close cover cap seal shut room opening box case window plug enclose top keep inside component', button: 'close-it', needs: 'opening', then: 'What is inside stays there. Set how thick it is, then tap anywhere.' },
  { title: 'Cut a part in two', words: 'split half halves divide saw slice two', button: 'split', needs: 'part', then: 'Drag the arrow to where it should be cut.' },
  { title: 'Add a shape on top, or cut one in', words: 'add boss post pocket slot groove rim sketch draw extrude shape cut', button: 'draw-here', needs: 'face', then: 'Draw a shape, then choose its height.' },
  { title: 'Lean the walls', words: 'lean slope tilt draft taper angle mould slanted wall', button: 'slope', needs: 'wall', then: 'Type the angle.' },
  { title: 'Wheel, knob or bottle', words: 'wheel knob bottle pulley spin revolve lathe turn round ring cone vase', button: 'add-spin' },
  { title: 'Pipe, handle or hook', words: 'pipe tube handle hook cable wire guide rail sweep path bend frame', button: 'add-path' },
  { title: 'Blend one shape into another', words: 'blend loft adapter funnel transition square to round', button: 'add-blend' },
  { title: 'Draw a new part', words: 'draw sketch new part plate outline shape extrude flat', button: 'add-drawing' },
  { title: 'Add a real part: servo, motor, screw…', words: 'real part library servo motor wheel screw bolt nut bearing gear sensor battery pico arduino board electronics component buy shaft spring switch camera', button: 'add-real' },
  { title: 'Make a gearbox, joint or lift', words: 'actuator gearbox planetary gear reducer stronger slower joint hip shoulder lift linear screw push pull slide ready made create', button: 'add-real', then: 'Press “Make an actuator” at the top, or start from a ready-made one.' },
  { title: 'Make my own motor or actuator', words: 'own custom motor actuator servo stepper cylinder bldc brushless kv torque create new design numbers datasheet', button: 'add-real', then: 'Press “Make a motor” at the top of the list.' },
  { title: 'Save what I built as an actuator', words: 'save actuator own custom group keep together library reuse module joint gearbox block component', button: 'save-actuator', needs: 'part', then: 'The orange parts belong to it. Tap a part to add it or to leave it out.' },
  { title: 'Coil, magnet or piece of iron', words: 'coil magnet electromagnet iron core winding wire turns pole north south magnetic attract repel vibration voice coil solenoid', button: 'add-real', then: 'They are under “Magnets and coils”.' },
  { title: 'Make a drive from two coils', words: 'coil magnet iron electromagnet vibration shake oscillate vibrate solenoid own actuator from scratch crank ratchet step h-bridge polarity', button: 'add-real', then: 'Press “Make an actuator” at the top, then “Two coils”.' },
  { title: 'Make a flat drive that crawls', words: 'coil magnet flat thin tiny small robot crawl walk creep without wheels legs vibration bristlebot shaker centimeter', button: 'add-real', then: 'Press “Make an actuator” at the top, then “Two coils, flat”.' },
  { title: 'Make my own motor: coils in a circle', words: 'coil magnet circle motor brushless bldc rotor stator own from scratch rotation spin turning pancake flat h-bridge', button: 'add-real', then: 'Press “Make an actuator” at the top, then “Coils in a circle”. Or place a coil yourself and press “Repeat”, “Circle”.' },
  { title: 'Choose what it is made of', words: 'material materials library steel aluminium metal wood rubber plastic glass carbon fibre pla petg nylon tpu titanium copper brass foam weight density strength hard soft grip bounce colour', button: 'material', then: 'Tap a part, then a material. Search for a word, or put the lightest or strongest first.' },
  { title: 'Turn my shape into a magnet or iron', words: 'magnet iron own custom shape part material turn convert become north south pole neodymium', button: 'make-magnet', needs: 'part', then: 'Choose “Magnet” or “Iron”, and where north looks.' },
  { title: 'Turn the poles of a magnet', words: 'magnet flip poles north south swap reverse iron', button: 'flip-poles', needs: 'magnet' },
  { title: 'Delete files', words: 'delete remove files projects machines circuits motors tidy clean up storage space', button: 'delete-files' },
  { title: 'Change a motor or servo', words: 'edit change motor servo actuator stronger faster torque speed voltage numbers modify gearbox', button: 'change-motor', needs: 'motor', then: 'Type the numbers.' },
  { title: 'Gears that fit into each other', words: 'gear gears teeth mesh cog ring planetary planet gearbox reduction transmission rack ratio', button: 'add-real', then: 'Choose a gear, then tap the teeth of another one: it goes where their teeth fit.' },
  { title: 'Push or lift with a threaded rod', words: 'lead screw leadscrew threaded rod nut linear actuator push pull lift jack spindle thread t8', button: 'add-real', then: 'Search for “threaded rod”. Its nut goes on it with a tap, and slides on the Machine page if something guides it.' },
  { title: 'Pocket for a servo or board', words: 'pocket room fit servo motor board mount screw holes clearance make space', button: 'make-room', needs: 'real', then: 'It cuts what is in the way, with the screw holes.' },
  { title: 'New box', words: 'box cube block new start plate', button: 'add-box' },
  { title: 'New cylinder', words: 'cylinder rod disc round new post', button: 'add-cylinder' },
  { title: 'Same on both sides', words: 'mirror symmetry symmetric both sides live reflect', show: 'live-mirror', then: 'Choose the direction of the live mirror.' },
  { title: 'Mirrored copy', words: 'mirror copy flip reflect left right', button: 'mirror', needs: 'part' },
  { title: 'Many of the same', words: 'repeat pattern array row grid circle many copies several holes', button: 'repeat', needs: 'part', then: 'For holes in a row or circle: “Draw on it”, a circle, and choose “Row” or “Circle” there.' },
  { title: 'Copy a part', words: 'copy duplicate again second', button: 'copy', needs: 'part' },
  { title: 'Let it move', words: 'machine simulate simulation test physics drive run try play', button: 'to-machine', needs: null, then: '' },
  { title: 'Add battery, controller and drivers', words: 'electronics battery pico raspberry driver converter circuit power', button: 'add-electronics', needs: null, then: '' },
  { title: 'Put a part against another one', words: 'mate align snap attach touch assemble together put fit place arm lid', button: 'against', needs: 'part', then: 'Tap the side that should touch, then where it goes.' },
  { title: 'Move a part', words: 'move place position shift drag', needs: 'part', then: 'Drag the dot or an arrow.' },
  { title: 'Turn a part', words: 'turn rotate angle lay flat', button: 'rotate', needs: 'part' },
  { title: 'Make one part out of several', words: 'join union merge combine glue weld together fuse', button: 'join', needs: 'part' },
  { title: 'Take one shape out of another', words: 'cut subtract difference remove boolean', button: 'cut', needs: 'part' },
  { title: 'Keep only what two parts share', words: 'overlap intersect common boolean', button: 'overlap', needs: 'part' },
  { title: 'How far is it?', words: 'measure distance size how far long ruler angle', button: 'measure' },
  { title: 'Will it break?', words: 'strength strong break stress force load weight bend test fem', button: 'test-strength' },
  { title: 'Print it', words: 'print stl export save 3d printer slicer', button: 'stl' },
  { title: 'Use it in another program', words: 'step export save cad file backup fusion onshape freecad plasticity', button: 'step' },
  { title: 'Work in millimetres, centimetres or metres', words: 'scale range size unit units mm cm m millimeter millimeters centimeter centimeters meter meters tiny small large huge big default start steps grid', show: 'range-section', then: 'Choose the size under “Size I work in”. New boxes, cylinders and drawings start that large.' },
  { title: 'See what is inside', words: 'xray x ray transparent see through glass inside hidden behind', button: 'see-through' },
  { title: 'Show parts again that I hid', words: 'unhide show hidden hide parts list invisible gone isolate focus', show: 'part-list', then: 'Tap the closed eye of a part, or “Show all parts” on the picture.' },
  { title: 'Hide a part', words: 'hide invisible away', button: 'hide', needs: 'part' },
  { title: 'Go back several steps', words: 'history undo steps back earlier version', show: 'step-list', then: 'Tap the step you want to go back to.' },
  { title: 'Other mouse buttons, like in Blender or Fusion', words: 'mouse navigation orbit turn rotate view middle button preset blender plasticity fusion onshape solidworks', show: 'mouse', then: '' },
  { title: 'Work with a keyboard', words: 'keys keyboard shortcut shortcuts hotkeys keybind keybinds mouse', show: 'keys', opens: true, then: '' },
  { title: 'Delete a part', words: 'delete remove erase trash', button: 'delete', needs: 'part' },
];

const NEEDS = {
  face: 'Now tap a flat face.',
  wall: 'Now tap an upright wall.',
  edge: 'Now tap an edge.',
  opening: 'Now tap the flat face around the opening, its rim, or its bottom.',
  hole: 'Now tap the wall or rim of the hole.',
  part: 'Now tap a part.',
  real: 'Now tap a real part, for example a servo.',
  motor: 'Now tap a motor or servo.',
  magnet: 'Now tap a magnet.',
};

/** The goals that fit best, best first. Every word that was typed must fit somewhere. */
export function findGoals(text) {
  const typed = text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !['a', 'the', 'an', 'it', 'to', 'my', 'make', 'of', 'in', 'on'].includes(w));
  if (!typed.length) return GOALS;
  return GOALS.map((goal) => {
    const title = goal.title.toLowerCase().split(/[^a-z0-9]+/);
    const words = goal.words.split(' ');
    const points = typed.map((w) => {
      if (title.some((x) => x.startsWith(w))) return 4;
      if (words.includes(w)) return 3;
      // "rounding" should find "round", and "hol" should find "hole".
      if ([...title, ...words].some((x) => x.startsWith(w) || (x.length > 3 && w.startsWith(x)))) return 2;
      return 0;
    });
    return { goal, points: points.includes(0) ? 0 : points.reduce((a, b) => a + b, 0) };
  }).filter(({ points }) => points).sort((a, b) => b.points - a.points).map(({ goal }) => goal);
}

export class ToolFinder {
  /** reveal(id): open the tab where this is. has(need): is that chosen now? prepare(need): get the page ready to choose it. say(text, stay) */
  constructor({ has, prepare, say, reveal }) {
    Object.assign(this, { has, prepare, say, reveal, waiting: null });
    el('find').addEventListener('click', () => this.toggle(el('finder').hidden));
    el('find-text').addEventListener('input', () => this.list());
    el('find-text').addEventListener('keydown', (e) => {
      e.stopPropagation(); // the page has its own meaning for Enter and Escape
      if (e.key === 'Escape') this.toggle(false);
      if (e.key === 'Enter') el('find-results').querySelector('button')?.click();
    });
  }

  toggle(open) {
    el('finder').hidden = !open;
    el('find').setAttribute('aria-expanded', String(open));
    if (!open) return;
    el('find-text').value = '';
    this.list();
    el('find-text').focus();
  }

  list() {
    const text = el('find-text').value;
    const used = this.used();
    // Nothing typed yet: what you looked for lately comes first
    const goals = text.trim() ? findGoals(text) : [...used.map((t) => GOALS.find((g) => g.title === t)).filter(Boolean), ...GOALS.filter((g) => !used.includes(g.title))];
    el('find-results').replaceChildren(...goals.map((goal) => {
      const button = Object.assign(document.createElement('button'), { type: 'button' });
      const words = Object.assign(document.createElement('span'), { textContent: goal.title });
      if (TERMS[goal.button]) words.append(Object.assign(document.createElement('small'), { textContent: TERMS[goal.button] }));
      button.append(words);
      const key = goal.button && el(goal.button).dataset.key;
      if (key && document.body.classList.contains('keys')) button.append(Object.assign(document.createElement('kbd'), { textContent: key }));
      button.addEventListener('click', () => this.start(goal));
      return button;
    }));
    el('find-none').hidden = goals.length > 0;
  }

  used() { try { return JSON.parse(localStorage.getItem(USED) ?? '[]').slice(0, 5); } catch { return []; } }

  /** What to do for this goal, or what to tap first. */
  async start(goal) {
    this.toggle(false);
    try { localStorage.setItem(USED, JSON.stringify([goal.title, ...this.used().filter((t) => t !== goal.title)].slice(0, 5))); } catch { /* then not */ }
    if (goal.show) {
      this.reveal(goal.show);
      if (goal.opens) el(goal.show).open = true;
      el(goal.show).scrollIntoView({ block: 'center' });
      this.say(goal.then);
    } else if (!goal.needs) el(goal.button).click();
    else if (this.has(goal.needs)) this.open(goal);
    else {
      await this.prepare(goal.needs);
      if (this.has(goal.needs)) return this.open(goal);
      this.waiting = goal;
      this.say([NEEDS[goal.needs], goal.then].filter(Boolean).join(' '), true);
    }
  }

  open(goal) {
    this.waiting = null;
    if (goal.button) el(goal.button).click();
    this.say(goal.then ?? null);
  }

  /** Something was chosen. Is it what we were waiting for? */
  chosen() {
    if (this.waiting && this.has(this.waiting.needs)) this.open(this.waiting);
  }

  forget() {
    this.waiting = null;
  }
}
