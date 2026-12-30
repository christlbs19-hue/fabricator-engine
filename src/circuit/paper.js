// paper.js — a drawing you can move with one finger and zoom with two. For the diagram and the board.

const STILL = 7; // px: less movement than this is a tap

export class Paper {
  /**
   * on.grab(x, y) may return { move(dx, dy), end() } to drag something instead of the paper.
   * on.tap(x, y) in the units of the drawing.
   */
  constructor(box, on = {}) {
    this.box = box;
    this.on = on;
    this.layer = document.createElement('div');
    this.layer.className = 'paper';
    box.append(this.layer);
    this.size = [100, 100];
    this.scale = 1; // px for each unit of the drawing
    this.left = 0;
    this.top = 0;
    this.touched = false;
    this.listen();
    new ResizeObserver(() => { if (!this.touched) this.fit(); }).observe(box);
  }

  /** svg: text of a whole picture. width, height: in its own units. */
  show(svg, width, height) {
    this.layer.innerHTML = svg;
    this.picture = this.layer.firstElementChild;
    this.size = [width, height];
    this.place();
  }

  fit() {
    const { clientWidth: w, clientHeight: h } = this.box;
    if (!w || !h) return;
    const room = { x: 14, top: 74, bottom: 74 }; // the buttons on the drawing
    this.scale = Math.min((w - 2 * room.x) / this.size[0], (h - room.top - room.bottom) / this.size[1]);
    this.left = (w - this.size[0] * this.scale) / 2;
    this.top = room.top + (h - room.top - room.bottom - this.size[1] * this.scale) / 2;
    this.touched = false;
    this.place();
  }

  place() {
    if (!this.picture) return;
    // The real size changes, not only a CSS scale: then lines stay sharp
    this.picture.setAttribute('width', this.size[0] * this.scale);
    this.picture.setAttribute('height', this.size[1] * this.scale);
    this.layer.style.transform = `translate(${this.left}px, ${this.top}px)`;
  }

  toDrawing([px, py]) { return [(px - this.left) / this.scale, (py - this.top) / this.scale]; }

  listen() {
    const { box } = this;
    const fingers = new Map();
    let act = null;
    const spot = (e) => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const zoom = ([mx, my], factor, [nx, ny] = [mx, my]) => {
      const { clientWidth: w, clientHeight: h } = box;
      const smallest = 0.4 * Math.min(w / this.size[0], h / this.size[1]);
      const next = Math.min(Math.max(smallest, this.scale * factor), 40 * smallest);
      const [x, y] = this.toDrawing([mx, my]);
      this.scale = next;
      this.left = nx - x * next;
      this.top = ny - y * next;
      this.touched = true;
      this.place();
    };
    box.addEventListener('pointerdown', (e) => {
      box.setPointerCapture(e.pointerId);
      const at = spot(e);
      fingers.set(e.pointerId, at);
      if (fingers.size > 1) { act?.thing?.end(false); act = null; return; }
      act = { from: at, left: this.left, top: this.top, thing: this.on.grab?.(...this.toDrawing(at), this.scale) };
    });
    box.addEventListener('pointermove', (e) => {
      if (!fingers.has(e.pointerId)) return;
      const at = spot(e);
      if (fingers.size === 2) {
        const [a, b] = [...fingers.values()];
        fingers.set(e.pointerId, at);
        const [c, d] = [...fingers.values()];
        const middle = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        const far = (p, q) => Math.max(20, Math.hypot(p[0] - q[0], p[1] - q[1]));
        zoom(middle(a, b), far(c, d) / far(a, b), middle(c, d));
        return;
      }
      fingers.set(e.pointerId, at);
      if (!act) return;
      const [dx, dy] = [at[0] - act.from[0], at[1] - act.from[1]];
      if (!act.moved && Math.hypot(dx, dy) < STILL) return;
      act.moved = true;
      if (act.thing) act.thing.move(dx / this.scale, dy / this.scale);
      else { this.left = act.left + dx; this.top = act.top + dy; this.touched = true; this.place(); }
    });
    const end = (e) => {
      if (!fingers.delete(e.pointerId) || fingers.size) return;
      const did = act;
      act = null;
      if (!did) return;
      if (did.moved) did.thing?.end(e.type === 'pointerup');
      else if (e.type === 'pointerup') this.on.tap?.(...this.toDrawing(did.from), this.scale);
    };
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
    box.addEventListener('wheel', (e) => { e.preventDefault(); zoom(spot(e), Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  }
}
