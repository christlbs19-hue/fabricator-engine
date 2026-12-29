// stressView.js — draws the stress map on the bent bracket, with its bolt and force arrow.
// Units here are mm, like the rest of the bracket's picture.

import * as THREE from 'three';
import { DIRECTIONS } from './analysePlate.js';
import { colorStrip, stressMaterial, RAMP_PART } from './colors.js';

const MM = 1000;
const MOST_MOVEMENT = 40;  // mm: more would swing the plate out of the picture

export class StressView {
  constructor() {
    this.group = new THREE.Group();
    this.strip = colorStrip();
    this.part = new THREE.Mesh(new THREE.BufferGeometry(), stressMaterial(this.strip, { flatShading: true }));
    const steel = new THREE.MeshStandardMaterial({ color: 0x7d8794, roughness: 0.5 });
    const turned = (geometry) => geometry.rotateX(Math.PI / 2); // cylinders are made for y-up
    this.bolt = new THREE.Mesh(turned(new THREE.CylinderGeometry(1, 1, 1, 32)), steel);
    this.washers = [0, 1].map(() => new THREE.Mesh(turned(new THREE.CylinderGeometry(1, 1, 1, 32)), steel));
    this.arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(), 24, 0xf0913a, 7, 4.5);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 18, 12), new THREE.MeshBasicMaterial({ color: 0xf0913a }));
    shaft.position.y = 9; // the arrow points along its own y
    this.arrow.add(shaft);
    this.marker = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 12), new THREE.MeshBasicMaterial({ color: 0xf0913a }));
    this.marker.visible = false;
    this.group.add(this.part, this.bolt, ...this.washers, this.arrow, this.marker);
    this.touched = null;
  }

  /** A new shape, from the worker. */
  setShape({ nodes, triangles, nearBolt, results }, size) {
    if (this.length !== size.length || this.thickness !== size.thickness || this.hole !== size.holeDiameter
        || this.shape?.nodes.length !== nodes.length) this.touched = null;
    this.shape = { nodes, triangles, nearBolt, results };
    this.length = size.length;
    this.thickness = size.thickness;
    this.hole = size.holeDiameter;

    this.part.geometry.dispose();
    this.part.geometry = new THREE.BufferGeometry();
    this.part.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nodes.length), 3));
    this.part.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((nodes.length / 3) * 2), 2));
    this.part.geometry.setIndex(new THREE.BufferAttribute(triangles, 1));

    const [t, d] = [size.thickness * MM, size.holeDiameter * MM];
    const x = -(size.length / 2 - size.holeInset) * MM;
    this.bolt.scale.set(d / 2, d / 2, t + 6);
    this.bolt.position.set(x, 0, t / 2);
    this.washers.forEach((washer, i) => {
      washer.scale.set(d, d, 1);
      washer.position.set(x, 0, i ? t + 0.55 : -0.55);
    });
    this.direction = null; // so update() fills the new geometry
  }

  /** Live part: only multiplications. fullColor: the stress (Pa) that gets the lightest colour. */
  update({ direction, force, stiffness, exaggerate, fullColor, bending }) {
    const { nodes, results, nearBolt } = this.shape;
    const { movement, stress, peak } = results[direction];
    const { position, uv } = this.part.geometry.attributes;
    if (direction !== this.direction) {
      this.direction = direction;
      // Next to the washer we don't trust a number above the peak we report.
      for (let n = 0; n < stress.length; n++) uv.setXY(n, (nearBolt[n] ? Math.min(stress[n], peak) : stress[n]) / peak, 0.5);
      uv.needsUpdate = true;
    }
    // Stretching the colour strip recolours everything at once.
    this.strip.repeat.x = ((peak * force) / fullColor) * RAMP_PART;

    const drawn = Math.min(exaggerate, MOST_MOVEMENT / MM / Math.max(bending, 1e-12));
    const scale = (force / stiffness) * drawn;
    for (let i = 0; i < nodes.length; i++) position.array[i] = (nodes[i] + movement[i] * scale) * MM;
    position.needsUpdate = true;
    this.part.geometry.computeBoundingSphere(); // touching the part needs it

    this.arrow.setDirection(new THREE.Vector3(...DIRECTIONS[direction]));
    const tip = this.holeCentre(position);
    const outside = { down: [0, 0, 24 + this.thickness * MM / 2], sideways: [0, 11, 0], pull: [11, 0, 0] }[direction];
    this.arrow.position.copy(tip).add(new THREE.Vector3(...outside));
    this.arrow.visible = force > 0;
    if (this.touched) this.moveMarker();
    return { drawnSmaller: drawn < exaggerate * 0.999 };
  }

  /** The loaded hole moves with the plate: take the average of its edge. */
  holeCentre(position) {
    const { nodes } = this.shape;
    const x = this.length / 2 - 0.01;
    const sum = new THREE.Vector3();
    let count = 0;
    for (let n = 0; n < position.count; n++) {
      if (Math.hypot(nodes[3 * n] - x, nodes[3 * n + 1]) > this.hole * 0.505) continue;
      sum.add(new THREE.Vector3().fromBufferAttribute(position, n));
      count++;
    }
    return sum.divideScalar(count);
  }

  /** Returns true if the ray hits the part. */
  touch(raycaster) {
    const hit = raycaster.intersectObject(this.part)[0];
    if (!hit) {
      this.touched = null;
      this.marker.visible = false;
      return false;
    }
    const { a, b, c } = hit.face;
    const corners = [a, b, c].map((n) => new THREE.Vector3().fromBufferAttribute(this.part.geometry.attributes.position, n));
    const weights = THREE.Triangle.getBarycoord(hit.point, ...corners, new THREE.Vector3()).toArray();
    this.touched = { corners: [a, b, c], weights };
    this.moveMarker();
    return true;
  }

  moveMarker() {
    const { corners, weights } = this.touched;
    this.marker.position.set(0, 0, 0);
    corners.forEach((n, i) => this.marker.position.addScaledVector(
      new THREE.Vector3().fromBufferAttribute(this.part.geometry.attributes.position, n), weights[i]));
    this.marker.visible = true;
  }

  /** Stress at the touched spot, in Pa, or null. */
  touchedStress(force) {
    if (!this.touched) { this.marker.visible = false; return null; }
    const { peak } = this.shape.results[this.direction];
    const { uv } = this.part.geometry.attributes;
    return this.touched.corners.reduce((sum, n, i) => sum + uv.getX(n) * this.touched.weights[i], 0) * peak * force;
  }
}
