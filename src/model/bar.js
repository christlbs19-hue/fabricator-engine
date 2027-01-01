// bar.js — the row of buttons under the picture. It shows only what fits the thing you tapped.
//
// WHY under the picture: that is where you are looking, and where a thumb is. In the panel these
// buttons were out of sight on a phone. Which button does what is in main.js; here is only which
// ones appear, and in which order: the most used first.

import { TERMS } from './terms.js';

const el = (id) => document.getElementById(id);

/** What is chosen → the ids of the buttons. */
const SHOWN = {
  open: ['save-actuator', 'to-machine', 'add-box', 'add-cylinder', 'add-drawing', 'add-real', 'material', 'add-spin', 'add-path', 'add-blend', 'measure', 'test-strength'], // a saved actuator is being changed
  none: ['to-machine', 'add-electronics', 'add-box', 'add-cylinder', 'add-drawing', 'add-real', 'material', 'save-actuator', 'add-spin', 'add-path', 'add-blend', 'measure', 'test-strength'],
  flat: ['hole', 'real-here', 'draw-here', 'round-edges', 'against', 'close-it', 'hollow', 'inset', 'slope', 'material', 'whole-part'],
  round: ['real-here', 'against', 'fill', 'material', 'whole-part'],
  curved: ['material', 'whole-part'],
  edge: ['resize', 'fill', 'close-it', 'alike', 'every-edge', 'whole-part'],
  part: ['change-size', 'material', 'rotate', 'copy', 'make-magnet', 'flip-poles', 'attach', 'detach', 'against', 'cut', 'join', 'delete', 'several', 'mirror', 'repeat', 'split', 'overlap', 'hide', 'focus', 'test-strength', 'save-actuator'],
  real: ['swap-iron', 'flip-poles', 'attach', 'detach', 'fits', 'put-on', 'change-motor', 'make-room', 'rotate', 'copy', 'real-size', 'delete', 'several', 'mirror', 'repeat', 'hide', 'focus', 'save-actuator'],
  group: ['material', 'attach', 'detach', 'remake', 'open-actuator', 'put-on', 'fits', 'real-here', 'rotate', 'copy', 'make-room', 'delete', 'several', 'mirror', 'repeat', 'hide', 'focus'], // a saved actuator
  parts: ['join', 'cut', 'overlap', 'material', 'attach', 'detach', 'copy', 'rotate', 'delete', 'mirror', 'repeat', 'make-room', 'make-magnet', 'hide', 'focus', 'save-actuator'],
  tool: ['done', 'cancel'],
  tap: ['cancel'], // it only waits for a tap
  look: ['done'],
  draw: ['draw-path', 'draw-done', 'draw-finish', 'draw-more', 'draw-spin', 'draw-blend', 'draw-close', 'draw-undo', 'draw-cancel'],
};

export class Bar {
  constructor() {
    this.row = el('bar');
    this.also = []; // ids that make no sense for what is chosen, whatever it is
    this.row.addEventListener('scroll', () => this.fade(), { passive: true });
    // A mouse wheel turns up and down, but this row goes sideways.
    this.row.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) this.row.scrollLeft += e.deltaY;
    }, { passive: true });
    new ResizeObserver(() => this.fade()).observe(this.row);
  }

  /** Does this button need nothing chosen? */
  always(id) { return SHOWN.none.includes(id); }

  /** what: a key of SHOWN, or null for no bar. without: ids that make no sense right now. */
  show(what, without = []) {
    this.row.hidden = !what;
    const ids = (SHOWN[what] ?? []).filter((id) => !without.includes(id) && !this.also.includes(id));
    for (const button of this.row.children) { button.hidden = !ids.includes(button.id); if (TERMS[button.id]) button.title = `In other programs: ${TERMS[button.id]}`; }
    ids.forEach((id, n) => { el(id).style.order = n; });
    if (what !== this.what) this.row.scrollLeft = 0;
    this.what = what;
    this.fade();
  }

  /** Let the end fade out if there is more to the side. */
  fade() {
    const { scrollLeft, scrollWidth, clientWidth } = this.row;
    this.row.classList.toggle('more-left', scrollLeft > 4);
    this.row.classList.toggle('more-right', scrollLeft + clientWidth < scrollWidth - 4);
  }
}
