// sketchPad.js — drawing the shapes of shapes.js on a flat face or the ground.
// One finger draws, two fingers move and zoom the view.

import { themed } from '../render/palette.js';
import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { sized } from './range.js';
import { bendPoint, bentPoints, outlineOf, repeated } from './shapes.js';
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
    this.material = themed(new LineMaterial({ linewidth: 3, depthTest: false, transparent: true /* or the grid would cover it */ }), 'accent');
    this.ghostMaterial = new LineMaterial({ color: 0x5aa2ff, linewidth: 2, depthTest: false, transparent: true });
    this.dots = themed(new THREE.PointsMaterial({ size: 9, sizeAttenuation: false, depthTest: false, transparent: true }), 'accent');
    this.bendDot = new THREE.PointsMaterial({ color: 0x5aa2ff, size: 14, sizeAttenuation: false, depthTest: false, transparent: true });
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
    this.before = { position: camera.position.clone(), target: controls.target.clone(), flat: camera.flat, touches: controls.touches, mouse: controls.mouseButtons };
    controls.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    controls.enableRotate = false;

    const [x, y, n] = [frame.x, frame.y, frame.normal].map((v) => new THREE.Vector3(...v));
    camera.up.copy(y);
    this.scene.lookAlong(n, new THREE.Vector3(...frame.origin), Math.max(sized(12), size * 0.6), true);
    // The ground's grid moves to the place we draw on.
    this.scene.dim(true);
    grid.layOn(frame.origin, new THREE.Matrix4().makeBasis(x, y, n));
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
    camera.flat = this.before.flat;
    camera.updateProjectionMatrix();
    controls.update();
    this.scene.dim(false);
    grid.layDown();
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

  /** Change the newest corner of an outline. */
  adjustCorner(values) {
    const [x, y, bend] = this.outline.at(-1);
    this.outline[this.outline.length - 1] = Object.values({ x, y, bend: bend ?? 0, ...values });
    this.changed(false);
  }

  bendLast(bend) {
    const { points } = this.shapes.at(-1);
    points[0] = [points[0][0], points[0][1], bend];
    this.changed(false);
  }

  /** The newest side of what is being drawn, or of a closed outline: { from, to, bend, set }. */
  get lastSide() {
    if (this.tool !== 'outline') return null;
    if (this.outline.length > 1) {
      const [from, to] = this.outline.slice(-2);
      return { from, to, bend: to[2] ?? 0, set: (bend) => this.adjustCorner({ bend }) };
    }
    const shape = this.outline.length ? null : this.shapes.at(-1);
    if (shape?.kind !== 'outline' || shape.repeat) return null;
    const [to, from] = [shape.points[0], shape.points.at(-1)];
    return { from, to, bend: to[2] ?? 0, set: (bend) => this.bendLast(bend) };
  }

  /** Is this spot on the blue dot that bends the last side? */
  onBendDot({ x, y }) {
    const side = this.lastSide;
    if (!side) return false;
    const dot = this.scene.toScreen(fromFrame(this.frame, bendPoint(side.from, side.to, side.bend)));
    return Math.hypot(dot.x - x, dot.y - y) < CLOSE;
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
      from.bends = this.tool === 'outline' && this.onBendDot(from.spot);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.active || !from?.point || (['outline', 'path'].includes(this.tool) && !from.bends)) return;
      if (Math.hypot(e.offsetX - from.spot.x, e.offsetY - from.spot.y) < 6 && !from.moved) return;
      if (from.bends) {
        from.moved = true;
        this.bendTo(this.pointAt(e));
        return;
      }
      this.draft = this.shapeBetween(from.point, this.pointAt(e));
      this.changed(false);
    });
    const end = (e) => {
      fingers.delete(e.pointerId);
      if (!this.active || !from) return;
      const { draft } = this;
      this.draft = null;
      if (e.type === 'pointerup') {
        if (from.moved) from.moved = false; // it bent a side
        else if (['outline', 'path'].includes(this.tool)) this.addPoint(e);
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

  /** Bend the last side so that it passes the finger. */
  bendTo(point) {
    const { from: [ax, ay], to: [bx, by], set } = this.lastSide;
    if (!point) return;
    const far = Math.hypot(bx - ax, by - ay) || 1;
    const bend = ((point[1] - (ay + by) / 2) * (bx - ax) - (point[0] - (ax + bx) / 2) * (by - ay)) / far;
    const step = this.snap();
    set(Math.round(Math.round(bend / step) * step * 1000) / 1000);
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
      return { kind: 'slot', x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, length: tidy(far + sized(4)), width: sized(4),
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
      const at = points.map((p) => fromFrame(this.frame, p));
      const pairs = at.slice(closed ? 0 : 1).flatMap((p, i) => [...at.at(closed ? i - 1 : i), ...p]);
      if (!pairs.length) return; // one point is no line yet
      const mesh = new LineSegments2(new LineSegmentsGeometry().setPositions(pairs), material);
      mesh.renderOrder = 8;
      this.group.add(mesh);
    };
    for (const shape of shapes) line(outlineOf(shape), true);
    for (const shape of this.active ? this.ghosts : []) line(outlineOf(shape), true, this.ghostMaterial);
    for (const points of this.active ? [this.outline, this.path] : []) {
      if (!points.length) continue;
      line(points === this.outline ? bentPoints(points, false) : points, false);
      const dots = new THREE.Points(new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(...fromFrame(this.frame, p)))), this.dots);
      dots.renderOrder = 9;
      this.group.add(dots);
    }
    const side = this.active && this.lastSide;
    if (side) {
      const at = new THREE.Vector3(...fromFrame(this.frame, bendPoint(side.from, side.to, side.bend)));
      const dot = new THREE.Points(new THREE.BufferGeometry().setFromPoints([at]), this.bendDot);
      dot.renderOrder = 10;
      this.group.add(dot);
    }
    this.scene.redraw();
  }
}
