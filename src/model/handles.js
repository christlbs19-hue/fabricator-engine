// handles.js — what you can drag in the picture. An arrow changes one number along one direction.
// A square (grip: true) does the same for a size, see sizeTool.js.
// A ring (ring: true) turns something around a direction; its numbers are degrees.
// A dot (slide: true) slides freely over the floor or, if you look from the side, up and sideways.

import { palette } from '../render/palette.js';
import * as THREE from 'three';

const REACH = 34;      // px around the arrow's head that count as touching it
const TAP = 6;         // px a finger may slide and still be a tap
const DOT_REACH = 26;  // px around a dot
const MOUSE = 0.6;     // a mouse is more exact than a finger: it only needs this much of those
const LENGTH = 74;     // px on the screen, whatever the zoom
const GRIP = 0.25;     // side of a square, as part of LENGTH
const RING = 1.3;      // radius of a ring, as part of LENGTH
const RING_REACH = 15; // px around its line
const COLORS = { all: 0xffc83d, /* orange would vanish on a chosen face */ x: 0xff7a7a, y: 0x5fd39a, z: 0x5b9dff };

export class Handles {
  /** onDrop(arrow): the finger let go after dragging. onTap(spot, event): an arrow or dot was only tapped. Then you mean what is behind it. */
  constructor(scene, onTap = () => {}, onDrop = () => {}) {
    this.scene = scene;
    this.onTap = onTap;
    this.arrows = [];
    this.group = new THREE.Group();
    scene.extras.add(this.group);
    const { canvas, controls } = scene;
    scene.beforeDraw.push(() => this.place());

    // "capture": we must hear about a touch before the camera controls do.
    canvas.addEventListener('pointerdown', (e) => {
      // A second finger would draw a new shape, or tap something, while the first one still drags
      if (this.dragging) { e.stopImmediatePropagation(); return; }
      if (!e.isPrimary) return;
      const spot = { x: e.offsetX, y: e.offsetY };
      const arrow = this.nearest(spot, e.pointerType);
      if (!arrow) return;
      e.stopImmediatePropagation();
      controls.enabled = false;
      canvas.setPointerCapture(e.pointerId);
      this.dragging = { arrow, pointer: e.pointerId, spot, start: arrow.value(), ...(arrow.ring ? { turn: this.turnAt(arrow, spot) } : arrow.slide ? { sheet: this.sheetAt(arrow, spot) } : { along: this.pixelsPerMm(arrow) }) };
    }, true);
    canvas.addEventListener('pointermove', (e) => {
      const { dragging } = this;
      // With a mouse you can see beforehand what you would grab
      if (!dragging && e.pointerType === 'mouse' && !e.buttons) canvas.style.cursor = this.nearest({ x: e.offsetX, y: e.offsetY }, 'mouse') ? 'grab' : '';
      if (!dragging || e.pointerId !== dragging.pointer) return;
      e.stopImmediatePropagation();
      const { arrow, spot, start, along, sheet } = dragging;
      dragging.moved ||= Math.hypot(e.offsetX - spot.x, e.offsetY - spot.y) > TAP;
      if (!dragging.moved) return;
      if (arrow.ring) { arrow.onDrag(start + dragging.turn({ x: e.offsetX, y: e.offsetY })); return; }
      if (arrow.slide) {
        const now = this.meet(sheet.plane, { x: e.offsetX, y: e.offsetY });
        if (now) arrow.onDrag(start.map((v, i) => v + now.getComponent(i) - sheet.from.getComponent(i)), sheet.axes);
        return;
      }
      const pixels = (e.offsetX - spot.x) * along.x + (e.offsetY - spot.y) * along.y;
      arrow.onDrag(start + ((arrow.rate ?? 1) * pixels) / along.size);
    }, true);
    const stop = (e) => {
      if (!this.dragging || e.pointerId !== this.dragging.pointer) return;
      e.stopImmediatePropagation();
      const { moved, spot, arrow } = this.dragging;
      this.dragging = null;
      controls.enabled = true;
      if (moved) onDrop(arrow);
      else if (e.type === 'pointerup') { if (arrow.onTap) arrow.onTap(); else this.onTap(spot, e); }
    };
    canvas.addEventListener('pointerup', stop, true);
    canvas.addEventListener('pointercancel', stop, true);
  }

  /**
   * arrows: [{ at: () => [x, y, z], direction, color, value: () => mm, onDrag(mm) }]
   * grip: a square instead of an arrow. rate: value for each mm, 1 if not given. all: the one for everything. flat: on a drawing
   * or, for a dot: { slide: true, at, value: () => [x, y, z],
   *         onDrag([x, y, z], axes) }   axes: which two of them it slides along now
   *         normal: it slides on this flat place only. quiet: just a ring, to see what is inside
   */
  show(arrows) {
    this.clear();
    this.arrows = arrows.map((arrow) => {
      const material = new THREE.MeshBasicMaterial({ color: arrow.color ? COLORS[arrow.color] : palette.strong, depthTest: false, transparent: true });
      if (arrow.slide) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.13, 0.19, 32), material);
        const dot = new THREE.Mesh(new THREE.CircleGeometry(0.09, 24), material);
        const mesh = new THREE.Group().add(ring, ...(arrow.quiet ? [] : [dot]));
        mesh.traverse((o) => { o.renderOrder = 11; });
        this.group.add(mesh);
        return { ...arrow, mesh };
      }
      if (arrow.ring) {
        const mesh = new THREE.Group().add(new THREE.Mesh(new THREE.TorusGeometry(RING, 0.022, 8, 72), material));
        mesh.children[0].renderOrder = 10;
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...arrow.direction));
        this.group.add(mesh);
        return { ...arrow, mesh };
      }
      if (arrow.grip) {
        material.color.set(arrow.all ? COLORS.all : palette.strong);
        const edge = new THREE.Mesh(new THREE.PlaneGeometry(GRIP + 0.07, GRIP + 0.07), new THREE.MeshBasicMaterial({ color: 0x14181e, depthTest: false, transparent: true }));
        const square = new THREE.Mesh(new THREE.PlaneGeometry(GRIP, GRIP), material);
        [edge.renderOrder, square.renderOrder] = arrow.all ? [14, 15] : [12, 13];
        const mesh = new THREE.Group().add(edge, square);
        this.group.add(mesh);
        return { ...arrow, mesh };
      }
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.72, 12).translate(0, 0.36, 0), material);
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.3, 20).translate(0, 0.85, 0), material);
      const mesh = new THREE.Group().add(shaft, head);
      mesh.traverse((o) => { o.renderOrder = 10; });
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...arrow.direction));
      this.group.add(mesh);
      return { ...arrow, mesh };
    });
    this.scene.redraw();
  }

  clear() {
    for (const { mesh } of this.arrows) this.scene.remove(mesh);
    this.arrows = [];
    this.scene.redraw();
  }

  /** Before every picture: keep the arrows the same size on the screen. */
  place() {
    const { camera } = this.scene;
    for (const { mesh, at, slide, grip, ring, all, flat, direction } of this.arrows) {
      // Flat, an arrow straight at you is only a dot in the way, and you wouldn't see what it does
      const atYou = camera.isFlat && !slide && !grip && !ring && Math.abs(new THREE.Vector3(...direction).normalize().dot(camera.back)) > 0.999;
      mesh.visible = !(atYou && this.arrows.length > 1);
      // Squares on the far side are fainter, or you couldn't tell which side they belong to
      if (grip && !all && !flat) {
        const away = new THREE.Vector3(...direction).dot(this.eyeFrom(new THREE.Vector3(...at()))) < (camera.isFlat ? -0.01 : 0);
        for (const { material } of mesh.children) material.opacity = away ? 0.4 : 1;
        mesh.userData.away = away;
      }
      if (slide || grip) mesh.quaternion.copy(this.scene.camera.quaternion); // always seen from the front
      mesh.position.set(...at());
      mesh.scale.setScalar(LENGTH * this.scene.mmPerPixel(at()));
    }
  }

  /** Which way you are, seen from there. */
  eyeFrom(at) { return this.scene.camera.eyeFor(at).sub(at).normalize(); }

  /** Where the arrows are in the picture, in pixels. */
  onScreen() {
    return this.arrows.map((arrow) => ({
      from: this.scene.toScreen(arrow.mesh.position.toArray()), to: this.scene.toScreen(this.tip(arrow).toArray()),
    }));
  }

  /** Points on a ring, in mm. */
  around({ mesh }, count = 48) {
    mesh.updateMatrixWorld();
    return Array.from({ length: count }, (_, i) => {
      const angle = (2 * Math.PI * i) / count;
      return new THREE.Vector3(RING * Math.cos(angle), RING * Math.sin(angle), 0).applyMatrix4(mesh.matrixWorld);
    });
  }

  /** How many degrees a finger has turned a ring since it took hold of it here. */
  turnAt(arrow, spot) {
    const middle = new THREE.Vector3(...arrow.at());
    const axis = new THREE.Vector3(...arrow.direction);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(axis, middle);
    const arm = (p) => { const at = this.scene.rayAt(p).ray.intersectPlane(plane, new THREE.Vector3()); return at?.sub(middle); };
    const look = this.eyeFrom(middle);
    let [last, sum] = [arm(spot), 0];
    if (last && Math.abs(look.dot(axis)) > 0.25) {
      return (p) => {
        const now = arm(p);
        if (!now) return sum;
        sum += THREE.MathUtils.radToDeg(Math.atan2(last.clone().cross(now).dot(axis), last.dot(now)));
        last = now;
        return sum;
      };
    }
    // Seen from the side it is only a line. Then pulling along that line turns it
    const points = this.around(arrow);
    const seen = points.map((p) => this.scene.toScreen(p.toArray()));
    const near = (p) => Math.hypot(p.x - spot.x, p.y - spot.y);
    const front = seen.map((p, i) => i).filter((i) => points[i].clone().sub(middle).dot(look) >= 0);
    const at = front.reduce((best, i) => (near(seen[i]) < near(seen[best]) ? i : best));
    const next = seen[(at + 1) % seen.length];
    const [dx, dy] = [next.x - seen[at].x, next.y - seen[at].y];
    const far = Math.hypot(dx, dy) || 1;
    const perPixel = 180 / Math.PI / (RING * LENGTH);
    return (p) => perPixel * ((p.x - spot.x) * dx + (p.y - spot.y) * dy) / far;
  }

  tip({ mesh, direction, slide, grip, ring }) {
    if (ring) { // for its number: the spot where this ring comes closest to you
      const to = this.scene.camera.eyeFor(mesh.position);
      return this.around({ mesh }).reduce((a, b) => (a.distanceTo(to) < b.distanceTo(to) ? a : b));
    }
    if (slide || grip) return mesh.position.clone();
    return mesh.position.clone().addScaledVector(new THREE.Vector3(...direction), 0.85 * mesh.scale.x);
  }

  nearest(spot, pointerType) {
    const share = pointerType === 'mouse' ? MOUSE : 1;
    this.place();
    let best = null;
    for (const arrow of this.arrows) {
      if (!arrow.mesh.visible) continue;
      if (arrow.ring) {
        const far = Math.min(...this.around(arrow, 72).map((v) => { const q = this.scene.toScreen(v.toArray()); return Math.hypot(q.x - spot.x, q.y - spot.y); }));
        if (far < share * RING_REACH && (!best || far < best.far)) best = { far, arrow };
        continue;
      }
      const p = this.scene.toScreen(this.tip(arrow).toArray());
      const far = Math.hypot(p.x - spot.x, p.y - spot.y) + (arrow.mesh.userData.away ? 10 : 0); // the one you see better wins
      if (far < share * (arrow.slide || arrow.grip ? DOT_REACH : REACH) && (!best || far < best.far)) best = { far, arrow };
    }
    return best?.arrow ?? null;
  }

  /** The flat sheet that a dot slides on, and where the finger starts on it. */
  sheetAt(arrow, spot) {
    const at = new THREE.Vector3(...arrow.at());
    const look = this.eyeFrom(at);
    // The floor, unless you see it so much from the side that one pixel would be a big step.
    const normal = arrow.normal ?? (Math.abs(look.z) > 0.3 ? [0, 0, 1] : Math.abs(look.x) > Math.abs(look.y) ? [1, 0, 0] : [0, 1, 0]);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...normal), at);
    return { plane, from: this.meet(plane, spot) ?? at, axes: [0, 1, 2].filter((i) => !normal[i]) };
  }

  meet(plane, spot) {
    const point = this.scene.rayAt(spot).ray.intersectPlane(plane, new THREE.Vector3());
    // Close to the horizon the floor is kilometres away.
    const { camera } = this.scene;
    return point && (camera.isFlat || point.distanceTo(camera.position) < 5 * camera.away) ? point : null;
  }

  /** Which way the arrow points on the screen, and how many pixels one mm is. */
  pixelsPerMm(arrow) {
    const { camera, canvas } = this.scene;
    const from = arrow.mesh.position;
    const facing = canvas.clientHeight / camera.heightAt(from);
    const a = this.scene.toScreen(from.toArray());
    const b = this.scene.toScreen(from.clone().addScaledVector(new THREE.Vector3(...arrow.direction), 1).toArray());
    const [x, y] = [b.x - a.x, b.y - a.y];
    const size = Math.hypot(x, y);
    // An arrow pointing straight at you has no direction on the screen: then up means more.
    if (size < 0.15 * facing) return { x: 0, y: -1, size: facing };
    return { x: x / size, y: y / size, size };
  }
}
