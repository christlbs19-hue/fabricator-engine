// lightStudioPage.js — runs in the browser of make_light.mjs. See there.
import * as THREE from 'three';
import { MeshoptSimplifier } from '/meshopt.js';
import { partOf, solidsOf } from '/src/library/catalogue.js';
import { distanceTo } from '/src/library/solids.js';
import { solidGeometry } from '/src/library/solidMesh.js';
import { springMesh } from '/src/library/springLook.js';

await MeshoptSimplifier.ready;
const SIDE = 640;
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
const target = new THREE.WebGLRenderTarget(SIDE, SIDE, { colorSpace: THREE.NoColorSpace });

async function load(id) {
  const data = await (await fetch(`/raw/${id}.raw`)).arrayBuffer();
  const n = new DataView(data).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, n)));
  const rest = data.slice(4 + n);
  return { ...head, position: new Float32Array(rest, 0, 3 * head.points), index: new Uint32Array(rest, 12 * head.points, 3 * head.triangles) };
}

const boxOf = (p) => { const b = new THREE.Box3().setFromArray(p); return { b, middle: b.getCenter(new THREE.Vector3()), r: b.getSize(new THREE.Vector3()).length() / 2 }; };

/** Which triangles can be seen from outside? */
function seen({ position, index }) {
  const count = index.length / 3;
  const flat = new Float32Array(9 * count);
  const color = new Uint8Array(12 * count);
  for (let t = 0; t < count; t++) for (let c = 0; c < 3; c++) {
    flat.set(position.subarray(3 * index[3 * t + c], 3 * index[3 * t + c] + 3), 9 * t + 3 * c);
    color.set([(t + 1) & 255, ((t + 1) >> 8) & 255, ((t + 1) >> 16) & 255, 255], 12 * t + 4 * c);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(flat, 3));
  shape.setAttribute('id', new THREE.BufferAttribute(color, 4, true));
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: 'attribute vec4 id; flat varying vec4 v; void main() { v = id; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'flat varying vec4 v; void main() { gl_FragColor = v; }',
  });
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(shape, material));
  const { middle, r } = boxOf(position);
  const camera = new THREE.OrthographicCamera(-r, r, r, -r, 0, 4 * r);
  const found = new Uint8Array(count);
  const pixels = new Uint8Array(4 * SIDE * SIDE);
  for (let k = 0; k < 60; k++) {
    const z = 1 - (2 * k + 1) / 60;
    const a = k * 2.399963;
    const s = Math.sqrt(1 - z * z);
    const way = k < 6 ? new THREE.Vector3(...[[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][k]) : new THREE.Vector3(s * Math.cos(a), s * Math.sin(a), z);
    camera.up.set(...(Math.abs(way.z) > 0.9 ? [0, 1, 0] : [0, 0, 1]));
    camera.position.copy(middle).addScaledVector(way, 2 * r);
    camera.lookAt(middle);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 0);
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, SIDE, SIDE, pixels);
    for (let i = 0; i < pixels.length; i += 4) {
      const t = pixels[i] + 256 * pixels[i + 1] + 65536 * pixels[i + 2];
      if (t) found[t - 1] = 1;
    }
  }
  renderer.setRenderTarget(null);
  shape.dispose();
  return found;
}

/** Give points at the same place one number, so that neighbours are known. */
function weld(position, corners) {
  const places = new Map();
  const points = [];
  const result = new Uint32Array(corners.length);
  corners.forEach((n, i) => {
    const p = position.subarray(3 * n, 3 * n + 3);
    const key = `${Math.round(p[0] * 500)} ${Math.round(p[1] * 500)} ${Math.round(p[2] * 500)}`;
    if (!places.has(key)) { places.set(key, points.length / 3); points.push(...p); }
    result[i] = places.get(key);
  });
  return { points: new Float32Array(points), corners: result };
}

/** Many files have no colours. Then a triangle gets the colour of the simple solid it lies on. */
function painter(id, paint, { position, index }) {
  if (!paint) return () => null;
  const solids = solidsOf(partOf(id));
  const colors = solids.map((_, i) => new THREE.Color(paint[Math.min(i, paint.length - 1)]).convertLinearToSRGB().toArray());
  return (t) => {
    const p = [0, 1, 2].map((i) => (position[3 * index[3 * t] + i] + position[3 * index[3 * t + 1] + i] + position[3 * index[3 * t + 2] + i]) / 3);
    let best = 0;
    let least = Infinity;
    solids.forEach((s, i) => { const d = Math.abs(distanceTo(s, p)); if (d < least - 0.05) { least = d; best = i; } });
    return colors[best];
  };
}

function simplify(part, id, { most = 5000, error = 0.08, moving = {}, paint }) {
  const painted = painter(id, paint, part);
  const visible = seen(part);
  const { position, index } = part;
  const inBox = (t) => moving.box && [0, 1, 2].every((c) => [0, 1, 2].every((i) => {
    const v = position[3 * index[3 * t + c] + i];
    return v >= moving.box[0][i] - 0.01 && v <= moving.box[1][i] + 0.01;
  }));
  // One group for each solid and colour. Solids that nobody can see go away completely.
  const groups = new Map();
  for (const g of part.groups) {
    for (let t = g.start / 3; t < (g.start + g.count) / 3; t++) {
      if (!visible[t]) continue;
      const moves = Boolean(moving.solids?.includes(g.solid) || inBox(t));
      const color = painted(t) ?? g.color;
      const key = `${g.solid} ${color} ${moves}`;
      if (!groups.has(key)) groups.set(key, { color, moves, corners: [] });
      groups.get(key).corners.push(...index.subarray(3 * t, 3 * t + 3));
    }
  }
  const all = [...groups.values()].map((g) => ({ ...g, ...weld(position, g.corners) }));
  const count = () => all.reduce((n, g) => n + g.corners.length / 3, 0);
  // First without a visible difference, then coarser until it is light enough
  for (let e = error / 4; count() > most && e < 6 * error; e *= 1.5) {
    for (const g of all) {
      const [smaller] = MeshoptSimplifier.simplify(g.corners, g.points, 3, 3 * Math.min(g.corners.length / 3, Math.max(8, Math.floor(g.corners.length / 9))), e, ['LockBorder', 'ErrorAbsolute', 'Prune']);
      if (smaller.length) g.corners = smaller;
      else g.gone = true;
    }
    for (let i = all.length - 1; i >= 0; i--) if (all[i].gone) all.splice(i, 1);
  }
  // Same colour and movement: one group
  const joined = new Map();
  for (const g of all) {
    const key = `${g.color} ${g.moves}`;
    if (!joined.has(key)) joined.set(key, { color: g.color, moves: g.moves, points: [], corners: [] });
    const j = joined.get(key);
    const base = j.points.length / 3;
    const used = new Map();
    for (const c of g.corners) {
      if (!used.has(c)) { used.set(c, base + used.size); j.points.push(...g.points.subarray(3 * c, 3 * c + 3)); }
      j.corners.push(used.get(c));
    }
  }
  return [...joined.values()];
}

/** Sharp edges stay sharp, round walls look round. The app does the same (src/library/look.js). */
export function creased(points, corners, angle = 0.6) {
  const n = corners.length / 3;
  const flat = [];
  const around = new Map();
  const key = (c) => `${points[3 * c].toFixed(2)} ${points[3 * c + 1].toFixed(2)} ${points[3 * c + 2].toFixed(2)}`;
  for (let t = 0; t < n; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromArray(points, 3 * corners[3 * t + k]));
    const normal = b.clone().sub(a).cross(c.clone().sub(a)); // longer for larger triangles
    flat.push(normal);
    for (let k = 0; k < 3; k++) { const id = key(corners[3 * t + k]); if (!around.has(id)) around.set(id, []); around.get(id).push(t); }
  }
  const unit = flat.map((v) => v.clone().normalize());
  const position = new Float32Array(9 * n);
  const normals = new Float32Array(9 * n);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const c = corners[3 * t + k];
    const sum = new THREE.Vector3();
    for (const o of around.get(key(c))) if (unit[o].dot(unit[t]) > Math.cos(angle)) sum.add(flat[o]);
    sum.normalize();
    position.set([points[3 * c], points[3 * c + 1], points[3 * c + 2]], 9 * t + 3 * k);
    normals.set(sum.toArray(), 9 * t + 3 * k);
  }
  return { position, normals };
}

function sceneOf(groups, floor = false) {
  const scene = new THREE.Scene();
  for (const g of groups) {
    const { position, normals } = creased(g.points, g.corners);
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.BufferAttribute(position, 3));
    shape.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    const color = new THREE.Color().setRGB(...g.color, THREE.SRGBColorSpace);
    scene.add(new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color, roughness: 0.55, side: THREE.DoubleSide })));
  }
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(-0.5, -1, 1.6);
  scene.add(sun);
  return scene;
}

function draw(scene, position, width, height, way = [0.8, -1.25, 0.95]) {
  const { middle, r } = boxOf(position);
  const camera = new THREE.PerspectiveCamera(22, width / height, r / 10, 40 * r);
  camera.up.set(0, 0, 1);
  const from = new THREE.Vector3(...way).normalize();
  camera.position.copy(middle).addScaledVector(from, (0.93 * r) / Math.sin(THREE.MathUtils.degToRad(11)));
  camera.lookAt(middle);
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.setClearColor(0, 0);
  renderer.render(scene, camera);
  return renderer.domElement;
}

const base64 = (array) => {
  const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  let text = '';
  for (let i = 0; i < bytes.length; i += 30000) text += String.fromCharCode(...bytes.subarray(i, i + 30000));
  return btoa(text);
};

window.lighten = async (id, settings) => {
  const part = await load(id);
  const groups = simplify(part, id, settings);
  const { b } = boxOf(part.position);
  const total = groups.reduce((n, g) => n + g.points.length / 3, 0);
  if (total > 65535) throw new Error(`${id} is still too heavy`);
  const points = new Uint16Array(3 * total);
  const corners = [];
  const head = { groups: [], min: b.min.toArray().map((v) => +v.toFixed(3)), max: b.max.toArray().map((v) => +v.toFixed(3)), points: total, triangles: 0 };
  let base = 0;
  for (const g of groups) {
    head.groups.push({ color: `#${new THREE.Color().setRGB(...g.color, THREE.SRGBColorSpace).getHexString()}`, start: corners.length, count: g.corners.length, ...(g.moves && { moves: true }) });
    g.points.forEach((v, i) => { const k = i % 3; const [lo, hi] = [head.min[k], head.max[k]]; points[3 * base + i] = Math.max(0, Math.min(65535, Math.round(((v - lo) / (hi - lo || 1)) * 65535))); });
    for (const c of g.corners) corners.push(c + base);
    base += g.points.length / 3;
  }
  head.triangles = corners.length / 3;
  draw(sceneOf(groups), part.position, 320, 320, settings.look);
  return { head, points: base64(points), corners: base64(Uint16Array.from(corners)), picture: smallPicture(), before: part.triangles };
};

function smallPicture() {
  const small = Object.assign(document.createElement('canvas'), { width: 160, height: 160 });
  const pen = small.getContext('2d');
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(renderer.domElement, 0, 0, 160, 160);
  return small.toDataURL('image/webp', 0.86);
}

/** The preview of a part that we drew ourselves: its simple solids. */
window.drawOwn = (id) => {
  const scene = sceneOf([]);
  const points = [];
  const { spring } = partOf(id);
  if (spring) scene.add(springMesh(spring));
  for (const solid of solidsOf(partOf(id))) {
    const shape = solidGeometry(solid);
    points.push(...shape.attributes.position.array);
    if (!spring) scene.add(new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color: solid.color ?? '#9aa3ae', roughness: 0.55 })));
  }
  draw(scene, points, 320, 320);
  return smallPicture();
};

/** All parts on one picture with their axes: red x, green y, blue z. To check how they stand. */
window.drawSheet = async (ids) => {
  const [w, h, columns] = [230, 230, 8];
  const canvas = Object.assign(document.createElement('canvas'), { width: columns * w, height: Math.ceil(ids.length / columns) * h });
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#e8ecf2';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  for (const [n, id] of ids.entries()) {
    const part = await load(id);
    const groups = part.groups.map((g) => ({ color: g.color, points: part.position, corners: part.index.subarray(g.start, g.start + g.count) }));
    const scene = new THREE.Scene();
    for (const g of groups) {
      const shape = new THREE.BufferGeometry();
      shape.setAttribute('position', new THREE.BufferAttribute(part.position, 3));
      shape.setIndex(new THREE.BufferAttribute(Uint32Array.from(g.corners), 1));
      scene.add(new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...g.color, THREE.SRGBColorSpace), flatShading: true, side: THREE.DoubleSide })));
    }
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 2.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(-0.5, -1, 1.6);
    const { r } = boxOf(part.position);
    const axes = new THREE.AxesHelper(1.1 * r);
    axes.material.depthTest = false;
    axes.renderOrder = 9;
    scene.add(sun, axes);
    const [x, y] = [(n % columns) * w, Math.floor(n / columns) * h];
    pen.drawImage(draw(scene, part.position, w, h - 16), x, y + 14);
    pen.fillStyle = '#111';
    pen.font = '13px sans-serif';
    pen.fillText(`${id}`, x + 4, y + 13);
  }
  return canvas.toDataURL('image/png');
};
window.ready = true;
