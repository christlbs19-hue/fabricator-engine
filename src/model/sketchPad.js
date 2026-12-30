// sketchPad.js — drawing the shapes of shapes.js on a flat face or the ground.
// One finger draws, two fingers move and zoom the view.

import * as THREE from 'three';
import { outlineOf, repeated } from './shapes.js';
import { fromFrame, toFrame } from './vec.js';

const CLOSE = 24; // px: tapping this near the first point closes the outline

export class SketchPad {
  /** onChange(shapes): after every change. snap(): the step in mm. */
  constructor(scene, { onChange, snap }) {
    this.scene = scene;
    this.onChange = onChange;
    this.snap = snap;
    this.active = false;
    this.group = new THREE.Group();
    scene.extras.add(this.group);
    this.material = new THREE.LineBasicMaterial({ color: 0xf0913a, depthTest: false, transparent: true /* or the grid would cover it */ });
    this.ghostMaterial = new THREE.LineBasicMaterial({ color: 0x5aa2ff, depthTest: false, transparent: true });
    this.dots = new THREE.PointsMaterial({ color: 0xf0913a, size: 9, sizeAttenuation: false, depthTest: false, transparent: true });
    this.listen();
  }

  /** ghosts: shapes drawn before, shown in blue to line up with. */
  start(frame, size, ghosts = []) {
    const { controls, camera, grid } = this.scene;
    this.frame = frame;
    this.active = true;
    this.tool = 'rectangle';
    this.shapes = [];
    this.outline = [];
    this.path = [];
    this.ghosts = ghosts;
    this.before = { position: camera.position.clone(), target: controls.target.clone(), touches: controls.touches, mouse: controls.mouseButtons };
    controls.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    controls.enableRotate = false;

    const [x, y, n] = [frame.x, frame.y, frame.normal].map((v) => new THREE.Vector3(...v));
    camera.up.copy(y);
    this.scene.lookAlong(n, new THREE.Vector3(...frame.origin), Math.max(12, size * 0.6));
    // The ground's grid moves to the place we draw on.
    grid.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, n, y.clone().negate()));
    grid.position.set(...frame.origin);
    grid.material.depthTest = false;
    grid.renderOrder = 5;
    grid.material.transparent = true;
    grid.material.opacity = 0.55;
    this.changed();
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    const { controls, camera, grid } = this.scene;
    controls.touches = this.before.touches;
    controls.mouseButtons = this.before.mouse;
    controls.enableRotate = true;
    camera.up.set(0, 0, 1);
    camera.position.copy(this.before.position);
    controls.target.copy(this.before.target);
    controls.update();
    grid.rotation.set(Math.PI / 2, 0, 0);
    grid.position.set(0, 0, 0);
    Object.assign(grid.material, { depthTest: true, transparent: false, opacity: 1 });
    grid.renderOrder = -1;
    this.ghosts = [];
    this.path = [];
    this.show([]);
  }

  setTool(tool) {
    this.tool = tool;
    this.outline = [];
    this.changed();
  }

  /** The shape whose sizes can be changed. While a finger draws: that one. */
  get newest() {
    return this.draft ?? this.shapes?.at(-1);
  }

  /** Change the numbers of the newest shape. rebuild: other numbers belong to it now. */
  adjust(values, rebuild = false) {
    Object.assign(this.shapes.at(-1), values);
    this.changed(rebuild);
  }

  /** Change the numbers of the newest point of the path. */
  adjustPoint([x = this.path.at(-1)[0], y = this.path.at(-1)[1]]) {
    this.path[this.path.length - 1] = [x, y];
    this.changed(false);
  }

  removeLast() {
    if (this.tool === 'path') {
      this.path.pop();
      this.changed();
      return;
    }
    if (this.outline.length) this.outline.pop();
    else this.shapes.pop();
    this.changed();
  }

  closeOutline() {
    if (this.outline.length < 3) return;
    this.shapes.push({ kind: 'outline', points: this.outline });
    this.outline = [];
    this.changed();
  }

  changed(newShape = true) {
    this.problem = null;
    this.show([...this.shapes, ...(this.draft ? [this.draft] : [])].flatMap((shape) => {
      try {
        return repeated(shape);
      } catch (error) {
        this.problem = error.message;
        return [shape];
      }
    }));
    this.onChange(this, newShape);
  }

  // ---- Fingers ------------------------------------------------------------------

  listen() {
    const { canvas } = this.scene;
    const fingers = new Set();
    let from = null;
    canvas.addEventListener('pointerdown', (e) => {
      fingers.add(e.pointerId);
      if (!this.active || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (fingers.size > 1) { // the second finger means: move the view
        from = null;
        this.draft = null;
        this.changed(false);
        return;
      }
      canvas.setPointerCapture(e.pointerId); // or a mouse would get stuck behind a size label
      from = { spot: { x: e.offsetX, y: e.offsetY }, point: this.pointAt(e) };
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.active || !from?.point || ['outline', 'path'].includes(this.tool)) return;
      if (Math.hypot(e.offsetX - from.spot.x, e.offsetY - from.spot.y) < 6) return;
      this.draft = this.shapeBetween(from.point, this.pointAt(e));
      this.changed(false);
    });
    const end = (e) => {
      fingers.delete(e.pointerId);
      if (!this.active || !from) return;
      const { draft } = this;
      this.draft = null;
      if (e.type === 'pointerup') {
        if (['outline', 'path'].includes(this.tool)) this.addPoint(e);
        else if (draft) this.shapes.push(draft);
      }
      from = null;
      this.changed();
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  /** The spot on our flat place, in mm, on the snapping grid. */
  pointAt({ offsetX, offsetY }) {
    const { origin, normal } = this.frame;
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...normal), new THREE.Vector3(...origin));
    const hit = this.scene.rayAt({ x: offsetX, y: offsetY }).ray.intersectPlane(plane, new THREE.Vector3());
    if (!hit) return null;
    const step = this.snap();
    return toFrame(this.frame, hit.toArray()).map((v) => Math.round(Math.round(v / step) * step * 1000) / 1000);
  }

  shapeBetween(a, b) {
    if (!a || !b) return null;
    if (this.tool === 'circle') {
      const step = this.snap();
      const diameter = Math.round((2 * Math.hypot(b[0] - a[0], b[1] - a[1])) / step) * step;
      return diameter > 0 ? { kind: 'circle', x: a[0], y: a[1], diameter } : null;
    }
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (this.tool === 'polygon') {
      const size = Math.round((2 * far) / this.snap()) * this.snap();
      return size > 0 ? { kind: 'polygon', x: a[0], y: a[1], sides: 6, size, angle: 0 } : null;
    }
    if (this.tool === 'slot') {
      if (!far) return null;
      const tidy = (v) => Math.round(v * 1000) / 1000;
      return { kind: 'slot', x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, length: tidy(far + 4), width: 4,
        angle: tidy((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI) };
    }
    const [width, height] = [Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])];
    if (!width || !height) return null;
    return { kind: 'rectangle', x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, width, height };
  }

  addPoint(e) {
    const point = this.pointAt(e);
    if (!point) return;
    if (this.tool === 'path') {
      const last = this.path.at(-1);
      if (!last || last[0] !== point[0] || last[1] !== point[1]) this.path.push(point);
      return;
    }
    if (this.outline.length >= 3) {
      const first = this.scene.toScreen(fromFrame(this.frame, this.outline[0]));
      if (Math.hypot(first.x - e.offsetX, first.y - e.offsetY) < CLOSE) return void this.closeOutline();
    }
    const last = this.outline.at(-1);
    if (last && last[0] === point[0] && last[1] === point[1]) return;
    this.outline.push(point);
  }

  // ---- Picture -----------------------------------------------------------------------

  show(shapes) {
    for (const child of [...this.group.children]) this.scene.remove(child);
    const line = (points, closed, material = this.material) => {
      const shape = new THREE.BufferGeometry().setFromPoints(
        points.map((p) => new THREE.Vector3(...fromFrame(this.frame, p))));
      const mesh = closed ? new THREE.LineLoop(shape, material) : new THREE.Line(shape, material);
      mesh.renderOrder = 8;
      this.group.add(mesh);
      return shape;
    };
    for (const shape of shapes) line(outlineOf(shape), true);
    for (const shape of this.active ? this.ghosts : []) line(outlineOf(shape), true, this.ghostMaterial);
    for (const points of this.active ? [this.outline, this.path] : []) {
      if (!points.length) continue;
      const dots = new THREE.Points(line(points, false), this.dots);
      dots.renderOrder = 9;
      this.group.add(dots);
    }
    this.scene.redraw();
  }
}
