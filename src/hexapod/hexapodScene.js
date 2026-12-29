// hexapodScene.js — draws the hexapod. Like the leg's scene, it only READS the physics.
//
// It builds on LegScene (floor, lights, camera, tubes) and adds what is different:
// 18 motors, feet that show their grip, and a camera that follows in all directions.

import * as THREE from 'three';
import { LegScene } from '../render/scene.js';

const MOTOR_OK = 0x3b82f6;
export const MOTOR_NEUTRAL = 0x8a94a1; // next to a stress map, where blue means something
const MOTOR_AT_LIMIT = 0xef4444;
const FOOT_COLORS = { grip: 0x34d399, slip: 0xef4444, air: 0x64748b };
const GRID_SQUARE = 0.05; // m, must match the floor picture in scene.js

export class HexapodScene extends LegScene {
  constructor(canvas, mujoco, sim) {
    super(canvas, mujoco, sim);
    this.camera.position.set(-0.55, 0.5, 0.6); // behind and to the right, looking forward
    this.controls.target.set(0, 0.07, 0);
    this.controls.minDistance = 0.35;
    this.controls.maxDistance = 2.5;
    this.follow = new THREE.Vector3();
    this.motorOk = MOTOR_OK;
  }

  buildFloor() {
    this.floor = super.buildFloor();
    return this.floor;
  }

  buildMotors() {
    const { model, ids } = this.sim;
    return ids.motors.map((index) => {
      const [radius, half] = model.geom_size.slice(3 * index, 3 * index + 2);
      const mesh = new THREE.Mesh(
        // MuJoCo cylinders point along z, Three.js ones along y.
        new THREE.CylinderGeometry(radius, radius, 2 * half, 20).rotateX(Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: MOTOR_OK, roughness: 0.4 }),
      );
      mesh.matrixAutoUpdate = false;
      this.world.add(mesh);
      return { index, mesh };
    });
  }

  /** The electronics page tilts the ground, which moves the robot on the screen. */
  placeOnScreen(point) {
    return point;
  }

  motorColor(state, a) {
    return state.motorsAtLimit[a] ? MOTOR_AT_LIMIT : this.motorOk;
  }

  draw(state) {
    const { geom_xpos: pos, geom_xmat: rot } = this.sim.data;
    for (const { index: i, mesh } of [...this.geomMeshes, ...this.motorMeshes]) {
      const p = 3 * i;
      const m = 9 * i;
      mesh.matrix.set(
        rot[m], rot[m + 1], rot[m + 2], pos[p],
        rot[m + 3], rot[m + 4], rot[m + 5], pos[p + 1],
        rot[m + 6], rot[m + 7], rot[m + 8], pos[p + 2],
        0, 0, 0, 1,
      );
      const foot = this.sim.ids.feet.indexOf(i);
      if (foot >= 0) mesh.material.color.setHex(FOOT_COLORS[state.feet[foot]]);
    }
    this.motorMeshes.forEach(({ mesh }, a) =>
      mesh.material.color.setHex(this.motorColor(state, a)));

    // Move the camera along with the body. (MuJoCo's y is Three.js's -z.)
    const step = this.placeOnScreen(new THREE.Vector3(state.x, 0, -state.y)).sub(this.follow);
    this.follow.add(step);
    this.camera.position.add(step);
    this.controls.target.add(step);

    // Slide the floor along in whole squares: it looks endless, and the grid
    // lines never appear to move.
    this.floor.position.x = Math.round(state.x / GRID_SQUARE) * GRID_SQUARE;
    this.floor.position.z = Math.round(-state.y / GRID_SQUARE) * GRID_SQUARE;

    this.fitToCanvas();
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
}
