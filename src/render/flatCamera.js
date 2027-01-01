// flatCamera.js — a camera that can also look without perspective, as on a technical drawing:
// things further away don't get smaller, so what lines up in reality lines up in the picture.
//
// WHY not a second camera (Three's OrthographicCamera): everything here zooms by coming closer. This one
// stays the same camera, at the same place, and only draws differently. What is as far away as "target" has
// the same size in both ways, so you can go from one to the other without a jump, or stop halfway.

import * as THREE from 'three';

export class FlatCamera extends THREE.PerspectiveCamera {
  flat = 0;       // 0: as an eye sees it, 1: flat
  target = null;  // the point that the controls look at
  reach = 1000;   // mm: flat, it also sees what is so far behind or in front of the target

  /** How far away the target is: flat, that alone says how large things are. */
  get away() { return this.target ? this.position.distanceTo(this.target) : 1; }

  /** Is it quite flat, and not on its way there? */
  get isFlat() { return this.flat === 1; }

  updateProjectionMatrix() {
    super.updateProjectionMatrix();
    if (!this.flat || !this.target) return;
    // projectionMatrixInverse stays the one of an eye on purpose: the controls find out with it which way the
    // mouse points, and coming closer that way is right for both. See ray() for where you point at, flat.
    const far = this.away;
    const up = (far * Math.tan(THREE.MathUtils.degToRad(this.fov / 2))) / this.zoom;
    const [near, end] = [far - this.reach, far + this.reach]; // also what is behind the camera: flat, nobody stands there
    const plain = new THREE.Matrix4().set(1 / (up * this.aspect), 0, 0, 0, 0, 1 / up, 0, 0, 0, 0, -2 / (end - near), -(end + near) / (end - near), 0, 0, 0, 1);
    const [to, from] = [this.projectionMatrix.elements, plain.elements];
    // Divided by far both give the target the same size, so anything in between does too
    for (let i = 0; i < 16; i++) to[i] = this.isFlat ? from[i] : (1 - this.flat) * (to[i] / far) + this.flat * from[i];
  }

  /** Flat, coming closer changes how it draws, not only where it stands. */
  updateMatrixWorld(force) {
    super.updateMatrixWorld(force);
    if (this.flat) this.updateProjectionMatrix();
  }

  /** From the target to you, 1 long. */
  get back() { return new THREE.Vector3().setFromMatrixColumn(this.matrixWorld, 2).normalize(); }

  /** From where you see this point: the eye, or flat a place straight in front of it. */
  eyeFor(point) {
    return this.isFlat ? this.back.multiplyScalar(2 * this.reach).add(point) : this.position.clone();
  }

  /** How many mm the whole picture is high, at this point. */
  heightAt(point) {
    return 2 * (this.isFlat ? this.away : this.position.distanceTo(point)) * Math.tan(THREE.MathUtils.degToRad(this.fov / 2));
  }

  /** What lies under this spot of the picture: a Raycaster. x, y: from -1 to 1. */
  ray(x, y) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(x, y), this);
    if (!this.isFlat) return ray;
    const { origin, direction } = ray.ray;
    const { back } = this;
    origin.addScaledVector(direction, this.away / -direction.dot(back)).addScaledVector(back, 2 * this.reach);
    direction.copy(back).negate();
    return ray;
  }

  /** Draws it. Shiny spots have to know too that nobody stands at one place. */
  draw(renderer, scene) {
    this.isOrthographicCamera = this.isFlat;
    try { renderer.render(scene, this); } finally { this.isOrthographicCamera = false; }
  }
}
