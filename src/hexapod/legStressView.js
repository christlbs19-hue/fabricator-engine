// legStressView.js — draws the twelve leg tubes, coloured by their stress.

import * as THREE from 'three';
import { colorStrip, stressMaterial, RAMP_PART } from '../stress/colors.js';
import { MOTOR_NEUTRAL } from './hexapodScene.js';
import { LEG_MAP } from '../stress/legStress.js';

const { around, sections } = LEG_MAP;
// One extra ring at each end reaches into the motor or foot, so no gap can show.
const RINGS = sections + 2;

export class LegStressView {
  constructor(scene, stress) {
    this.stress = stress;
    this.sim = scene.sim;
    this.scene = scene;
    this.usualMotor = scene.motorOk;
    this.painted = stressMaterial(colorStrip());
    this.plain = new THREE.MeshStandardMaterial({ color: 0xbfc7d1, roughness: 0.5 });

    // Our tubes replace the standard ones, which can't change colour along their length.
    const { model, ids } = this.sim;
    const legBodies = [...ids.thighs, ...ids.shins];
    const special = new Set([...ids.motors, ...ids.feet]);
    for (const { index, mesh } of scene.geomMeshes) {
      if (legBodies.includes(model.geom_bodyid[index]) && !special.has(index)) mesh.visible = false;
    }
    this.tubes = stress.links.map((link) => {
      const mesh = new THREE.Mesh(this.buildTube(link), this.painted);
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      scene.world.add(mesh);
      return { link, mesh };
    });
  }

  /** A tube with radius 1; its real radius comes from the matrix, so it can change. */
  buildTube({ from, to, length }) {
    const position = [];
    const normal = [];
    const index = [];
    for (let ring = 0; ring < RINGS; ring++) {
      const free = from + ((to - from) * (ring - 1)) / (sections - 1);
      const at = ring === 0 ? 0 : ring === RINGS - 1 ? length : free;
      for (let k = 0; k <= around; k++) { // first and last column meet
        const a = (2 * Math.PI * k) / around;
        position.push(Math.cos(a), Math.sin(a), -at);
        normal.push(Math.cos(a), Math.sin(a), 0);
        if (ring === 0 || k === around) continue;
        const p = ring * (around + 1) + k;
        const above = p - around - 1;
        index.push(above, p, above + 1, above + 1, p, p + 1);
      }
    }
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    shape.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    shape.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(RINGS * (around + 1) * 2), 2));
    shape.setIndex(index);
    return shape;
  }

  /** fullColor: the stress (Pa) that gets the lightest colour, or null for plain tubes. */
  draw(fullColor) {
    const { xpos, xmat } = this.sim.data;
    const r = this.stress.outer;
    this.scene.motorOk = fullColor === null ? this.usualMotor : MOTOR_NEUTRAL;
    if (fullColor !== null) this.stress.fillMap();
    for (const { link, mesh } of this.tubes) {
      const p = 3 * link.body;
      const m = 9 * link.body;
      mesh.matrix.set(
        xmat[m] * r, xmat[m + 1] * r, xmat[m + 2], xpos[p],
        xmat[m + 3] * r, xmat[m + 4] * r, xmat[m + 5], xpos[p + 1],
        xmat[m + 6] * r, xmat[m + 7] * r, xmat[m + 8], xpos[p + 2],
        0, 0, 0, 1,
      );
      mesh.material = fullColor === null ? this.plain : this.painted;
      if (fullColor === null) continue;
      const { uv } = mesh.geometry.attributes;
      for (let ring = 0; ring < RINGS; ring++) {
        const s = Math.min(Math.max(ring - 1, 0), sections - 1);
        for (let k = 0; k <= around; k++) {
          const stress = link.stress[s * around + (k % around)];
          uv.setXY(ring * (around + 1) + k, (stress / fullColor) * RAMP_PART, 0.5);
        }
      }
      uv.needsUpdate = true;
    }
  }
}
