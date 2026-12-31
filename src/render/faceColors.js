// faceColors.js — one colour for each face of a shape, as a list with a colour for every point.

import * as THREE from 'three';

export function faceColors({ vertices, triangles, faces, colors }) {
  const all = new Float32Array(vertices.length);
  faces.forEach(({ start, count }, i) => {
    const color = new THREE.Color(colors[i]).toArray();
    for (let k = start; k < start + count; k++) all.set(color, 3 * triangles[k]);
  });
  return all;
}
