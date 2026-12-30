// look.js — the picture of a real part: loads the light copy of the maker's 3D file, once.
//
// The file (made by tools/library) is packed: a short text with the colours, then points and
// corners as small whole numbers. Normals are not in it; we find them here.

import * as THREE from 'three';

const CREASE = Math.cos(0.6); // surfaces that meet at a larger angle (in radians) get a sharp edge
const files = new Map(); // id → promise of a list of { geometry, color, moves }
const ready = new Map(); // id → that list, when it is there

export const lookNow = (id) => ready.get(id) ?? null;

export function loadLook(id) {
  if (!files.has(id)) {
    files.set(id, read(id).then((groups) => { ready.set(id, groups); return groups; }).catch((error) => {
      files.delete(id); // try again next time, for example when there is internet
      throw error;
    }));
  }
  return files.get(id);
}

async function read(id) {
  const answer = await fetch(new URL(`library/${id}.part`, document.baseURI));
  if (!answer.ok) throw new Error(`No picture of ${id}`);
  return unpack(await new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

export function unpack(data) {
  const n = new DataView(data).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, n)));
  const packed = new Uint16Array(data, 4 + n, 3 * head.points);
  const corners = new Uint16Array(data, 4 + n + packed.byteLength, 3 * head.triangles);
  const scale = [0, 1, 2].map((i) => (head.max[i] - head.min[i]) / 65535);
  return head.groups.map(({ start, count, color, moves = false }) => ({ geometry: creased(packed, corners.subarray(start, start + count), head.min, scale), color, moves }));
}

/** Sharp edges stay sharp, round walls look round. */
function creased(packed, corners, min, scale) {
  const triangles = corners.length / 3;
  const position = new Float32Array(9 * triangles);
  corners.forEach((c, k) => { for (let i = 0; i < 3; i++) position[3 * k + i] = min[i] + packed[3 * c + i] * scale[i]; });
  const large = new Float32Array(3 * triangles); // normals, longer for larger triangles
  const size = new Float32Array(triangles);
  const around = new Map(); // place → triangles that meet there
  const places = Float64Array.from(corners, (c) => packed[3 * c] + 65536 * (packed[3 * c + 1] + 65536 * packed[3 * c + 2]));
  for (let t = 0; t < triangles; t++) {
    const p = 9 * t;
    const [ax, ay, az] = [position[p + 3] - position[p], position[p + 4] - position[p + 1], position[p + 5] - position[p + 2]];
    const [bx, by, bz] = [position[p + 6] - position[p], position[p + 7] - position[p + 1], position[p + 8] - position[p + 2]];
    large.set([ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx], 3 * t);
    size[t] = Math.hypot(large[3 * t], large[3 * t + 1], large[3 * t + 2]) || 1;
    for (let k = 0; k < 3; k++) {
      const at = places[3 * t + k];
      if (around.has(at)) around.get(at).push(t);
      else around.set(at, [t]);
    }
  }
  const normal = new Float32Array(9 * triangles);
  for (let t = 0; t < triangles; t++) {
    for (let k = 0; k < 3; k++) {
      let [x, y, z] = [0, 0, 0];
      for (const o of around.get(places[3 * t + k])) {
        const same = large[3 * o] * large[3 * t] + large[3 * o + 1] * large[3 * t + 1] + large[3 * o + 2] * large[3 * t + 2];
        if (same < CREASE * size[o] * size[t]) continue;
        x += large[3 * o]; y += large[3 * o + 1]; z += large[3 * o + 2];
      }
      const far = Math.hypot(x, y, z) || 1;
      normal.set([x / far, y / far, z / far], 9 * t + 3 * k);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.userData.kept = true; // many copies of the part share it: never throw it away
  return geometry;
}

/** Something to put in a picture: a group with two children, the still half and the moving one. */
export function lookGroup(groups) {
  const [still, moving] = [new THREE.Group(), new THREE.Group()];
  for (const { geometry, color, moves } of groups) {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.55, side: THREE.DoubleSide }));
    mesh.castShadow = mesh.receiveShadow = true;
    (moves ? moving : still).add(mesh);
  }
  return new THREE.Group().add(still, moving);
}
