// handles.js — arrows you can drag. Each arrow changes one number along one direction.

import * as THREE from 'three';

const REACH = 34;      // px around the arrow's head that count as touching it
const LENGTH = 74;     // px on the screen, whatever the zoom
const COLORS = { main: 0xffffff, /* orange would vanish on a chosen face */ x: 0xff7a7a, y: 0x5fd39a, z: 0x5b9dff };

export class Handles {
  constructor(scene) {
    this.scene = scene;
    this.arrows = [];
    this.group = new THREE.Group();
    scene.extras.add(this.group);
    const { canvas, controls } = scene;
    scene.beforeDraw.push(() => this.place());

    // "capture": we must hear about a touch before the camera controls do.
    canvas.addEventListener('pointerdown', (e) => {
      if (this.dragging || !e.isPrimary) return;
      const spot = { x: e.offsetX, y: e.offsetY };
      const arrow = this.nearest(spot);
      if (!arrow) return;
      e.stopImmediatePropagation();
      controls.enabled = false;
      canvas.setPointerCapture(e.pointerId);
      this.dragging = { arrow, pointer: e.pointerId, spot, start: arrow.value(), along: this.pixelsPerMm(arrow) };
    }, true);
    canvas.addEventListener('pointermove', (e) => {
      const { dragging } = this;
      if (!dragging || e.pointerId !== dragging.pointer) return;
      e.stopImmediatePropagation();
      const { arrow, spot, start, along } = dragging;
      const pixels = (e.offsetX - spot.x) * along.x + (e.offsetY - spot.y) * along.y;
      arrow.onDrag(start + pixels / along.size);
    }, true);
    const stop = (e) => {
      if (!this.dragging || e.pointerId !== this.dragging.pointer) return;
      e.stopImmediatePropagation();
      this.dragging = null;
      controls.enabled = true;
    };
    canvas.addEventListener('pointerup', stop, true);
    canvas.addEventListener('pointercancel', stop, true);
  }

  /**
   * arrows: [{ at: () => [x, y, z], direction, color, value: () => mm, onDrag(mm) }]
   */
  show(arrows) {
    this.clear();
    this.arrows = arrows.map((arrow) => {
      const material = new THREE.MeshBasicMaterial({ color: COLORS[arrow.color ?? 'main'], depthTest: false, transparent: true });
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
    for (const { mesh, at } of this.arrows) {
      mesh.position.set(...at());
      mesh.scale.setScalar(LENGTH * this.scene.mmPerPixel(at()));
    }
  }

  /** Where the arrows are in the picture, in pixels. */
  onScreen() {
    return this.arrows.map((arrow) => ({
      from: this.scene.toScreen(arrow.mesh.position.toArray()), to: this.scene.toScreen(this.tip(arrow).toArray()),
    }));
  }

  tip({ mesh, direction }) {
    return mesh.position.clone().addScaledVector(new THREE.Vector3(...direction), 0.85 * mesh.scale.x);
  }

  nearest(spot) {
    this.place();
    let best = null;
    for (const arrow of this.arrows) {
      const p = this.scene.toScreen(this.tip(arrow).toArray());
      const far = Math.hypot(p.x - spot.x, p.y - spot.y);
      if (far < REACH && (!best || far < best.far)) best = { far, arrow };
    }
    return best?.arrow ?? null;
  }

  /** Which way the arrow points on the screen, and how many pixels one mm is. */
  pixelsPerMm(arrow) {
    const { camera, canvas } = this.scene;
    const from = arrow.mesh.position;
    const depth = from.distanceTo(camera.position);
    const facing = canvas.clientHeight / (2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    const a = this.scene.toScreen(from.toArray());
    const b = this.scene.toScreen(from.clone().addScaledVector(new THREE.Vector3(...arrow.direction), 1).toArray());
    const [x, y] = [b.x - a.x, b.y - a.y];
    const size = Math.hypot(x, y);
    // An arrow pointing straight at you has no direction on the screen: then up means more.
    if (size < 0.15 * facing) return { x: 0, y: -1, size: facing };
    return { x: x / size, y: y / size, size };
  }
}
