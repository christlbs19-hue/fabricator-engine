// keys.js — the Model page with a keyboard and a mouse.
//
// Few keys on purpose: only what you need all the time, and each is the first letter of the word on its
// button. If something has to be chosen first, a key asks for it, like the tool finder does.

import { showPanel, undoKey } from '../ui/frame.js';

const el = (id) => document.getElementById(id);

/** needs: see ToolFinder. text: for the list in the panel. */
export const KEYS = {
  b: { button: 'add-box', text: 'Box' },
  c: { button: 'add-cylinder', text: 'Cylinder' },
  d: { button: 'add-drawing', onFace: 'draw-here', text: 'Draw, on the face you chose or on the floor' },
  e: { needs: 'face', field: true, text: 'Extrude: pull a face, or give a drawing its height', then: 'Drag the arrow, or type how far. Then Enter.' },
  h: { button: 'hole', needs: 'face', text: 'Hole', then: 'Choose the screw. Tap the face again for more holes.' },
  r: { button: 'round-edges', needs: 'edge', field: true, text: 'Round edges', then: 'Drag the arrow, or type a size. Then Enter.' },
  s: { button: 'change-size', needs: 'part', text: 'Size of the whole part' },
  t: { button: 'rotate', needs: 'part', text: 'Turn' },
  m: { button: 'mirror', needs: 'part', text: 'Mirror' },
  f: { button: 'view-corner', text: 'Fit what you chose in the picture, or everything' },
};
const OTHERS = [
  ['Numbers', 'Type a size at once, no click needed. Tab goes to the next one'], ['Enter', 'Ready with this tool'], ['Esc', 'Stop, and choose nothing'],
  ['Del', 'Delete the part'], ['Ctrl C', 'Copy the part'], ['Ctrl Z', 'Undo'], ['Ctrl Y', 'Redo'], ['Ctrl F', 'Find a tool'],
];
const MOUSE = [['Drag', 'Look around'], ['Right button', 'Drag to shift the picture'], ['Wheel', 'Closer or further'], ['Shift click', 'Choose one more part'], ['Shift drag', 'A box. To the right: what is inside it. To the left: all it touches']];
const SHOWN = { ...Object.fromEntries(Object.entries(KEYS).flatMap(([key, k]) => [k.button, k.onFace].filter(Boolean).map((id) => [id, key.toUpperCase()]))), 'draw-done': 'E', done: 'Enter', cancel: 'Esc', 'draw-cancel': 'Esc', delete: 'Del' };

const typesIn = (target) => Boolean(target.matches?.('input:not([type="radio"], [type="checkbox"], [type="range"], [type="file"]), textarea, select'));
/** The letter of a key, also where a keyboard only says which key it was. */
const letterOf = (e) => (e.key.length === 1 ? e.key : /^Key([A-Z])$/.exec(e.code)?.[1] ?? '').toLowerCase();

export class Keys {
  /**
   * now(): { drawing, tool, testing, stuff (closes the materials, if they are open), library, face, edges, part, parts } — what is open and chosen.
   * finder: the ToolFinder. finish(): Done. escape(): stop. wholePart(): choose the part that the chosen face belongs to.
   */
  constructor({ now, finder, finish, escape, fit, wholePart, closeTest, reveal }) {
    Object.assign(this, { now, finder, finish, escape, fit, wholePart, closeTest, reveal });
    for (const [id, key] of Object.entries(SHOWN)) { el(id).dataset.key = key; el(id).setAttribute('aria-keyshortcuts', { Esc: 'Escape', Del: 'Delete' }[key] ?? key); }
    el('keys-list').replaceChildren(...[...Object.entries(KEYS).map(([key, { text }]) => [key.toUpperCase(), text]), ...OTHERS, ...MOUSE].flatMap(([key, text]) => {
      const name = document.createElement('dt');
      name.append(Object.assign(document.createElement('kbd'), { textContent: key }));
      return [name, Object.assign(document.createElement('dd'), { textContent: text })];
    }));
    // The letters on the buttons: only for those who have use for them
    if (matchMedia('(any-hover: hover) and (any-pointer: fine)').matches) this.show();
    addEventListener('keydown', (e) => this.press(e));
    // WHY: a button you clicked keeps the focus, and then Enter would click it again instead of "Done"
    document.addEventListener('click', (e) => { if (e.detail && document.activeElement?.matches('button, input[type="radio"]')) document.activeElement.blur(); });
  }

  show() { document.body.classList.add('keys'); }

  press(e) {
    if ((e.defaultPrevented && !undoKey(e)) || e.isComposing) return;
    const now = this.now();
    const typing = typesIn(e.target);
    if (e.key === 'Tab' && typing) return this.next(e);
    if (e.key === 'Enter') return this.enter(e, now, typing);
    if (e.key === 'Escape') {
      if (now.stuff) return now.stuff();
      if (now.testing) return this.closeTest();
      if (!now.drawing && !now.library) return this.escape();
      return el(now.drawing ? 'draw-cancel' : 'library-close').click();
    }
    if (typing || now.testing || e.altKey) return;
    const letter = letterOf(e);
    if (e.ctrlKey || e.metaKey) return this.withCtrl(e, letter, now);
    if (/^[\d.,-]$/.test(e.key)) return this.number(now);
    if (now.library || e.repeat) return;
    if (['Delete', 'Backspace'].includes(e.key)) {
      if (now.drawing) el('draw-undo').click();
      else if (now.parts) el('delete').click();
      return;
    }
    if (e.key === '?') { this.show(); showPanel(); this.reveal('keys'); el('keys').open = true; el('keys').scrollIntoView({ block: 'center' }); return; }
    if (Object.hasOwn(KEYS, letter)) { e.preventDefault(); this.show(); this.letter(KEYS[letter], letter, now); }
  }

  letter(key, letter, now) {
    if (now.drawing) { // a drawing is open: only what belongs to it
      if (letter === 'e') this.main();
      return;
    }
    const { button, onFace, needs, field, then } = key;
    if (letter === 'f') return this.fit();
    if (onFace && now.face) return el(onFace).click();
    // The arrow for this is there already as soon as you choose a face or an edge
    if (field && ((needs === 'face' && now.face) || (needs === 'edge' && now.edges))) return this.number(now);
    if (letter === 'r' && now.face) return el(button).click();
    if (needs === 'part' && now.part !== undefined) this.wholePart(now.part);
    this.finder.start({ button: needs === 'edge' ? undefined : button, needs, then });
  }

  withCtrl(e, letter, now) {
    const back = undoKey(e);
    if (back) {
      e.preventDefault();
      if (!now.drawing) el(back).click();
      else if (back === 'undo') el('draw-undo').click();
    } else if (letter === 'f' && !now.drawing && !now.library && !now.testing) {
      e.preventDefault(); // the browser would search the page
      showPanel();
      this.finder.toggle(true);
    } else if (letter === 'c' && now.parts && !String(getSelection())) { e.preventDefault(); el('copy').click(); }
  }

  enter(e, now, typing) {
    if (!typing && e.target !== document.body && !e.target.matches?.('input[type="radio"]')) return; // a button that was reached with Tab
    if (now.drawing) { if (!typing) this.main(); else e.target.blur(); } else if (now.tool) this.finish();
  }

  /** The orange button of a drawing: Height, Spin, Blend … */
  main() { document.querySelector('#bar button.primary:not([hidden]):not(:disabled)')?.click(); }

  /** Its first number gets the focus, and with it the digit that was pressed. */
  number({ drawing }) {
    const field = document.querySelector(`${drawing ? '#draw-inputs' : '#tool-inputs'} .number input`);
    if (field?.checkVisibility?.() ?? field) field.focus();
  }

  /** Tab goes from number to number, not over the − and + between them. */
  next(e) {
    const all = [...(e.target.closest('.inputs')?.querySelectorAll('.number input') ?? [])];
    const at = all.indexOf(e.target);
    if (at < 0 || all.length < 2) return;
    e.preventDefault();
    all[(at + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus();
  }
}
