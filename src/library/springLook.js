// springLook.js — a spring as something to draw: a wire that is wound, and that can get longer and shorter.

import * as THREE from 'three';
import { windingLine } from './springs.js';

const AROUND = 8; // corners of the wire's cross-section

/** card.spring → a mesh that stands on z = 0. stretch(length in mm) changes it, the wire stays as thick. */
export function springMesh(spring) {
  const shape = new THREE.BufferGeometry();
  const count = windingLine(spring, spring.length).length;
  const [position, normal, index] = [new Float32Array(3 * AROUND * count), new Float32Array(3 * AROUND * count), []];
  for (let i = 0; i + 1 < count; i++) for (let k = 0; k < AROUND; k++) {
    const [a, b, c, d] = [i * AROUND + k, i * AROUND + ((k + 1) % AROUND), (i + 1) * AROUND + k, (i + 1) * AROUND + ((k + 1) % AROUND)];
    index.push(a, b, c, b, d, c);
  }
  shape.setAttribute('position', new THREE.BufferAttribute(position, 3));
  shape.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  shape.setIndex(index);
  const mesh = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color: '#aab3bf', roughness: 0.35, metalness: 0.3, side: THREE.DoubleSide }));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false; // its size changes all the time
  let now = null;
  mesh.stretch = (length) => {
    if (now !== null && Math.abs(length - now) < 0.002) return;
    now = length;
    windingLine(spring, Math.max(length, spring.solid)).forEach(([x, y, z], i) => {
      const r = Math.hypot(x, y);
      for (let k = 0; k < AROUND; k++) { // the wire runs nearly level, so its cross-section stands upright
        const a = (2 * Math.PI * k) / AROUND;
        const [out, up] = [Math.cos(a), Math.sin(a)];
        const n = 3 * (i * AROUND + k);
        normal.set([(out * x) / r, (out * y) / r, up], n);
        position.set([x + (normal[n] * spring.wire) / 2, y + (normal[n + 1] * spring.wire) / 2, z + (up * spring.wire) / 2], n);
      }
    });
    shape.attributes.position.needsUpdate = shape.attributes.normal.needsUpdate = true;
  };
  mesh.stretch(spring.length);
  return mesh;
}
