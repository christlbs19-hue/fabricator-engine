// solidMesh.js — simple solids (see solids.js) as something to draw.

import * as THREE from 'three';
import { unit } from '../model/vec.js';

const Z = new THREE.Vector3(0, 0, 1);

function standing(outline, length, bore) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  if (bore) shape.holes.push(new THREE.Path().absarc(0, 0, bore / 2, 0, 2 * Math.PI, true));
  return new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, curveSegments: 24 });
}

const circle = (d) => Array.from({ length: 48 }, (_, i) => [(d / 2) * Math.cos((i * Math.PI) / 24), (d / 2) * Math.sin((i * Math.PI) / 24)]);

export function solidGeometry(solid) {
  if (solid.kind === 'box') {
    const size = solid.max.map((v, i) => v - solid.min[i]);
    return new THREE.BoxGeometry(...size).translate(...solid.min.map((v, i) => v + size[i] / 2));
  }
  if (solid.kind === 'ball') return new THREE.SphereGeometry(solid.d / 2, 32, 20).translate(...solid.at);
  if (solid.kind === 'prism') return standing(solid.outline, solid.length, solid.bore).translate(0, 0, solid.from);
  const turn = new THREE.Quaternion().setFromUnitVectors(Z, new THREE.Vector3(...unit(solid.axis)));
  return standing(circle(solid.d), solid.length, solid.bore).applyQuaternion(turn).translate(...solid.from);
}
