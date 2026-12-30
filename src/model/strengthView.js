// strengthView.js — draws the strength test: held faces (blue), pushed faces (orange), the
// arrow of the force, and the stress map on the bent part.

import * as THREE from 'three';
import { colorStrip, RAMP_PART, stressMaterial } from '../stress/colors.js';

const ARROW = 0.28;  // of the part's size
const BEND = 0.06;   // exaggerated: the furthest movement is drawn this big, of the part's size

export class StrengthView {
  constructor(scene) {
    this.scene = scene;
    this.faces = new THREE.Group();
    this.strip = colorStrip();
    this.part = new THREE.Mesh(new THREE.BufferGeometry(), stressMaterial(this.strip, { flatShading: true }));
    this.arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(), 1, 0xf0913a);
    this.shaft = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12), new THREE.MeshBasicMaterial({ color: 0xf0913a }));
    this.arrow.add(this.shaft);
    const dot = (color) => new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true }));
    this.weakest = dot(0xffffff);
    this.marker = dot(0xf0913a);
    for (const o of [this.weakest, this.marker]) o.renderOrder = 9;
    this.arrow.traverse((o) => { if (o.material) Object.assign(o.material, { depthTest: false, transparent: true }); o.renderOrder = 8; });
    this.group = new THREE.Group();
    this.group.add(this.faces, this.part, this.arrow, this.weakest, this.marker);
    this.group.visible = false;
    scene.scene.add(this.group);
    const flat = (color) => new THREE.MeshStandardMaterial({
      color, roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    this.colors = { held: flat(0x5aa2ff), pushed: flat(0xf0913a) };
    this.touched = null;
  }

  /** The faces that are chosen so far. triangles: from the picture of the part. */
  showFaces(picture, chosen) {
    for (const child of [...this.faces.children]) this.scene.remove(child);
    for (const [what, triangles] of Object.entries(chosen)) {
      const shape = new THREE.BufferGeometry();
      shape.setAttribute('position', new THREE.BufferAttribute(picture.vertices, 3));
      shape.setAttribute('normal', new THREE.BufferAttribute(picture.normals, 3));
      shape.setIndex(new THREE.BufferAttribute(triangles, 1));
      this.faces.add(new THREE.Mesh(shape, this.colors[what]));
    }
  }

  /** at: middle of the pushed faces. out: does the force pull away from the part there? */
  showArrow(at, direction, size, out) {
    this.arrow.visible = at !== null;
    if (!at) return;
    const long = size * ARROW;
    const way = new THREE.Vector3(...direction);
    this.arrow.setLength(long, long * 0.3, long * 0.18);
    this.arrow.setDirection(way);
    this.shaft.scale.set(long * 0.03, long * 0.7, long * 0.03);
    this.shaft.position.y = long * 0.35; // the arrow points along its own y
    this.arrow.position.set(...at).addScaledVector(way, out ? 0 : -long);
  }

  /** A new answer from the worker. */
  setAnswer({ vertices, triangles }) {
    this.vertices = vertices;
    this.part.geometry.dispose();
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.BufferAttribute(vertices.slice(), 3));
    shape.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((vertices.length / 3) * 2), 2));
    shape.setIndex(new THREE.BufferAttribute(triangles, 1));
    this.part.geometry = shape;
    this.touched = null;
  }

  /** stress and movement: per vertex for 1 N this way. near: spots where we don't trust more than the peak. */
  setDirection({ stress, movement, near, peak, at, most, size }) {
    const { uv } = this.part.geometry.attributes;
    stress.forEach((s, n) => uv.setXY(n, (near[n] ? Math.min(s, peak) : s) / peak, 0.5));
    uv.needsUpdate = true;
    Object.assign(this, { movement, peak, at, most, size });
  }

  /** Live part. bending: the real movement in mm. Returns how many times larger it is drawn. */
  update({ highest, fullColor, bending, exaggerate }) {
    // Stretching the colour strip recolours everything at once.
    this.strip.repeat.x = (highest / fullColor) * RAMP_PART;
    const furthest = BEND * this.size;
    // Never beyond a fifth of the part's size: it would swing out of the picture.
    const drawn = bending > 0 ? Math.min((3.3 * furthest) / bending, exaggerate ? Math.max(1, furthest / bending) : 1) : 0;
    const scale = (drawn * bending) / this.most;
    const { position } = this.part.geometry.attributes;
    for (let i = 0; i < position.array.length; i++) position.array[i] = this.vertices[i] + this.movement[i] * scale;
    position.needsUpdate = true;
    this.part.geometry.computeBoundingSphere(); // tapping the part needs it
    this.weakest.position.fromBufferAttribute(position, this.at);
    for (const dot of [this.weakest, this.marker]) dot.scale.setScalar(this.size * 0.008);
    this.moveMarker();
    return drawn;
  }

  /** Remembers the spot under the finger. */
  touch(ray) {
    const hit = ray.intersectObject(this.part)[0];
    this.touched = null;
    if (hit) {
      const corners = [hit.face.a, hit.face.b, hit.face.c];
      const points = corners.map((n) => new THREE.Vector3().fromBufferAttribute(this.part.geometry.attributes.position, n));
      this.touched = { corners, weights: THREE.Triangle.getBarycoord(hit.point, ...points, new THREE.Vector3()).toArray() };
    }
    this.moveMarker();
  }

  moveMarker() {
    this.marker.visible = this.touched !== null;
    this.marker.position.set(0, 0, 0);
    this.touched?.corners.forEach((n, i) => this.marker.position.addScaledVector(
      new THREE.Vector3().fromBufferAttribute(this.part.geometry.attributes.position, n), this.touched.weights[i]));
  }

  /** Stress for 1 N at the touched spot, or null. */
  get touchedStress() {
    if (!this.touched) return null;
    const { uv } = this.part.geometry.attributes;
    return this.touched.corners.reduce((sum, n, i) => sum + uv.getX(n) * this.touched.weights[i], 0) * this.peak;
  }

  show(map) {
    this.group.visible = true;
    this.faces.visible = !map;
    this.part.visible = this.weakest.visible = map;
    if (!map) this.marker.visible = false;
    else this.moveMarker();
  }

  hide() {
    this.group.visible = false;
  }
}
