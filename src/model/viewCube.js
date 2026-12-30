// viewCube.js — the small cube in the corner. It turns along with the picture, so you always
// see where top and front are. Tap a side to look from there.

import * as THREE from 'three';

const HALF = 25; // px, half the size of the cube. Also in style.css
// name → which way the side points, and which way is up on its label
const SIDES = {
  top: [[0, 0, 1], [0, 1, 0], 'Top'], bottom: [[0, 0, -1], [0, -1, 0], 'Under'],
  front: [[0, -1, 0], [0, 0, 1], 'Front'], back: [[0, 1, 0], [0, 0, 1], 'Back'],
  right: [[1, 0, 0], [0, 0, 1], 'Right'], left: [[-1, 0, 0], [0, 0, 1], 'Left'],
};

export class ViewCube {
  /** onPick(side): one of SIDES was tapped. */
  constructor(scene, onPick) {
    this.camera = scene.camera;
    this.sides = Object.entries(SIDES).map(([name, [normal, up, text]]) => {
      const button = Object.assign(document.createElement('button'), { type: 'button', id: `view-${name}`, textContent: text });
      button.setAttribute('aria-label', `Look from: ${text.toLowerCase()}`);
      button.addEventListener('click', () => onPick(name));
      const [n, u] = [new THREE.Vector3(...normal), new THREE.Vector3(...up)];
      return { button, axes: [new THREE.Vector3().crossVectors(u, n), u.clone().negate(), n] };
    });
    document.getElementById('cube').append(...this.sides.map((s) => s.button));
    scene.beforeDraw.push(() => this.turn());
  }

  /** Before every picture: the same turn as the camera. In CSS y points down, so it changes sign. */
  turn() {
    this.camera.updateMatrixWorld();
    const toEye = new THREE.Matrix3().setFromMatrix4(this.camera.matrixWorldInverse);
    for (const { button, axes } of this.sides) {
      const [x, y, z] = axes.map((v) => v.clone().applyMatrix3(toEye)).map((v) => [v.x, -v.y, v.z]);
      button.hidden = z[2] < 0.08; // seen from behind, or only its edge
      if (button.hidden) continue;
      button.style.transform = `matrix3d(${[...x, 0, ...y, 0, ...z, 0, ...z.map((v) => v * HALF), 1].map((v) => v.toFixed(4)).join(',')})`;
      button.style.filter = `brightness(${(0.75 + 0.35 * z[2]).toFixed(2)})`;
    }
  }
}
