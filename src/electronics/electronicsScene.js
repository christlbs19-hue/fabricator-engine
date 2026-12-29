// electronicsScene.js — the hexapod with its circuit boards on top.

import * as THREE from 'three';
import { HexapodScene } from '../hexapod/hexapodScene.js';

const MOTOR_OFF = 0x64748b;
const LED_ON = 0x7dff9a;
const LED_OFF = 0x1f3d2a;

export class ElectronicsScene extends HexapodScene {
  constructor(canvas, mujoco, sim) {
    super(canvas, mujoco, sim);
    this.boards = this.buildBoards();
    this.world.add(this.boards);

    // Robot and floor go into one group, so a slope can turn them together.
    this.ground = new THREE.Group();
    this.ground.add(this.world, this.floor);
    this.scene.add(this.ground);
  }

  placeOnScreen(point) {
    return point.applyEuler(this.ground.rotation);
  }

  /** Decoration only: they weigh nothing extra (the body's mass includes electronics). */
  buildBoards() {
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    const top = this.sim.robot.body.size[2] / 2;
    const add = (size, position, color) => {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(...size),
        new THREE.MeshStandardMaterial({ color, roughness: 0.5 }),
      );
      mesh.position.set(...position);
      group.add(mesh);
      return mesh;
    };
    // The two servo boards, left and right, the Pico between them, the sensor behind it
    for (const y of [0.034, -0.034]) add([0.062, 0.025, 0.003], [-0.02, y, top + 0.003], 0x1d4ed8);
    add([0.051, 0.021, 0.003], [-0.02, 0, top + 0.003], 0x15803d);
    add([0.012, 0.012, 0.002], [-0.02, 0, top + 0.005], 0x111827); // its processor
    add([0.02, 0.016, 0.003], [-0.075, 0, top + 0.003], 0x6d28d9);
    this.led = add([0.007, 0.007, 0.005], [0.022, 0, top + 0.004], LED_OFF); // drawn oversized
    return group;
  }

  draw(state) {
    this.ground.rotation.z = THREE.MathUtils.degToRad(state.slope); // uphill = the front goes up
    const b = this.sim.ids.body;
    const { xpos, xmat } = this.sim.data;
    const r = xmat.slice(9 * b, 9 * b + 9);
    const p = xpos.slice(3 * b, 3 * b + 3);
    this.boards.matrix.set(
      r[0], r[1], r[2], p[0],
      r[3], r[4], r[5], p[1],
      r[6], r[7], r[8], p[2],
      0, 0, 0, 1,
    );
    this.led.material.color.setHex(state.led ? LED_ON : LED_OFF);
    this.led.material.emissive.setHex(state.led ? 0x22c55e : 0);
    super.draw(state);
  }

  motorColor(state, a) {
    return state.motorsOn[a] ? super.motorColor(state, a) : MOTOR_OFF;
  }
}
