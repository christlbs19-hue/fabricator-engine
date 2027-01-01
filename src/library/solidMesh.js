// solidMesh.js — simple solids (see solids.js) as something to draw.

import * as THREE from 'three';
import { unit } from '../model/vec.js';

const Z = new THREE.Vector3(0, 0, 1);

function standing(outline, length, bore, hole) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  if (bore) shape.holes.push(new THREE.Path().absarc(0, 0, bore / 2, 0, 2 * Math.PI, true));
  if (hole) shape.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))));
  return new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, curveSegments: 24 });
}

const circle = (d, count = 48) => Array.from({ length: count }, (_, i) => [(d / 2) * Math.cos((2 * i * Math.PI) / count), (d / 2) * Math.sin((2 * i * Math.PI) / count)]);

export function solidGeometry(solid) {
  if (solid.kind === 'box') {
    const size = solid.max.map((v, i) => v - solid.min[i]);
    return new THREE.BoxGeometry(...size).translate(...solid.min.map((v, i) => v + size[i] / 2));
  }
  if (solid.kind === 'ball') return new THREE.SphereGeometry(solid.d / 2, 32, 20).translate(...solid.at);
  if (solid.kind === 'prism') return standing(solid.outline, solid.length, solid.bore, solid.hole).translate(0, 0, solid.from);
  if (solid.kind === 'ring') return standing(circle(solid.d, 96), solid.length, 0, solid.outline).translate(0, 0, solid.from);
  const turn = new THREE.Quaternion().setFromUnitVectors(Z, new THREE.Vector3(...unit(solid.axis)));
  return standing(circle(solid.d), solid.length, solid.bore).applyQuaternion(turn).translate(...solid.from);
}
