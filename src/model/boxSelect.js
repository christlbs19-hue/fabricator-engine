// boxSelect.js — drag a box with the mouse to choose several parts at once.
// To the right: only what is completely inside. To the left: everything it touches. The box looks different for each.

const START = 6; // px: less is a click

/** Does the line a–b go through the box? */
function crosses(a, b, { left, right, top, bottom }) {
  let [from, to] = [0, 1];
  for (const [p, q] of [[a.x - b.x, a.x - left], [b.x - a.x, right - a.x], [a.y - b.y, a.y - top], [b.y - a.y, bottom - a.y]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const t = q / p;
    if (p < 0) from = Math.max(from, t); else to = Math.min(to, t);
    if (from > to) return false;
  }
  return true;
}

/** The ids of the parts in the box. parts: [[id, lines]], lines: pairs of points on the screen, { x, y, behind }. */
export function partsIn(box, parts, touching) {
  const inside = (p) => !p.behind && p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom;
  return parts.filter(([, lines]) => lines.length && (touching
    ? lines.some(([a, b]) => !a.behind && !b.behind && crosses(a, b, box))
    : lines.every(([a, b]) => inside(a) && inside(b)))).map(([id]) => id);
}

export class BoxSelect {
  /** may(event): can a box start here? onChoose(ids, more) */
  constructor(scene, { may, onChoose }) {
    const { canvas, controls } = scene;
    this.sheet = Object.assign(document.createElement('div'), { className: 'select-box', hidden: true });
    canvas.after(this.sheet);
    let from = null;
    const boxOf = (e) => ({ left: Math.min(from.x, e.offsetX), right: Math.max(from.x, e.offsetX), top: Math.min(from.y, e.offsetY), bottom: Math.max(from.y, e.offsetY) });
    const stop = () => { from = null; this.sheet.hidden = true; controls.enabled = true; };
    // "capture", and after the arrows (see handles.js): those come first
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || !may(e)) return;
      from = { x: e.offsetX, y: e.offsetY, id: e.pointerId };
      controls.enabled = false; // or the view would move too
    }, true);
    canvas.addEventListener('pointermove', (e) => {
      if (!from || (this.sheet.hidden && Math.hypot(e.offsetX - from.x, e.offsetY - from.y) < START)) return;
      if (this.sheet.hidden) canvas.setPointerCapture(from.id);
      const { left, right, top, bottom } = boxOf(e);
      this.sheet.hidden = false;
      this.sheet.classList.toggle('touching', e.offsetX < from.x);
      Object.assign(this.sheet.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!from) return;
      const [drawn, box, touching] = [!this.sheet.hidden, boxOf(e), e.offsetX < from.x];
      stop();
      if (drawn) onChoose(partsIn(box, scene.linesOnScreen(), touching), e.shiftKey);
    }, true);
    canvas.addEventListener('pointercancel', stop);
  }
}
