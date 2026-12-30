// modelScene.js — the 3D picture of the model: parts, what is chosen, and what a tap hits.
// Units are mm, z is up. It draws only after a change, to save the battery.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { flatFrame } from './vec.js';

const ACCENT = 0xf0913a;
const EDGE_REACH = { touch: 18, pen: 10, mouse: 8 }; // px: fingers are less exact than a mouse
const VIEWS = { corner: [0.75, -1.2, 0.85], top: [0, -0.001, 1], front: [0, -1, 0], right: [1, 0, 0] };

export class ModelScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x14171c);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x3a4456, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(60, -90, 140);
    this.scene.add(sun);

    // One square is 10 mm. Drawn first and covered by everything, so it never flickers.
    this.grid = new THREE.GridHelper(400, 40, 0x566170, 0x2a313b);
    this.grid.rotation.x = Math.PI / 2; // GridHelper is made for y-up
    this.grid.material.depthWrite = false;
    this.grid.renderOrder = -1;
    this.scene.add(this.grid);

    this.camera = new THREE.PerspectiveCamera(35, 1, 0.5, 20000);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.minDistance = 5;
    this.controls.maxDistance = 5000;
    this.controls.addEventListener('change', () => this.redraw());
    new ResizeObserver(() => this.fitToCanvas()).observe(canvas);

    this.material = new THREE.MeshStandardMaterial({
      color: 0xb4bdc9, roughness: 0.65, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });
    this.chosenMaterial = this.material.clone();
    this.chosenMaterial.color.set(ACCENT);
    this.edgeMaterial = new THREE.LineBasicMaterial({ color: 0x20262e });
    this.faceMaterial = new THREE.MeshStandardMaterial({
      color: ACCENT, roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    this.lineMaterial = new LineMaterial({ color: ACCENT, linewidth: 5, depthTest: false });

    this.parts = new Map(); // id → { name, picture, group }
    this.highlight = new THREE.Group();
    this.previews = new THREE.Group();
    this.extras = new THREE.Group(); // handles and drawings add themselves here
    this.mirror = new THREE.Group();
    this.mirrorMaterial = new THREE.MeshBasicMaterial({
      color: 0x5aa2ff, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false,
    });
    this.mirrorEdge = new THREE.LineBasicMaterial({ color: 0x5aa2ff });
    this.line = new THREE.Group();
    this.guideMaterial = new LineMaterial({ color: 0x5aa2ff, linewidth: 3, depthTest: false, transparent: true });
    this.scene.add(this.highlight, this.previews, this.extras, this.mirror, this.line);
    this.beforeDraw = []; // things to do before every picture
    this.look('corner', { min: [-40, -40, 0], max: [40, 40, 30] });
  }

  redraw() {
    if (this.waiting) return;
    this.waiting = true;
    requestAnimationFrame(() => {
      this.waiting = false;
      for (const prepare of this.beforeDraw) prepare();
      this.renderer.render(this.scene, this.camera);
    });
  }

  fitToCanvas() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.redraw();
  }

  // ---- Parts ------------------------------------------------------------------

  build(picture) {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.BufferAttribute(picture.vertices, 3));
    shape.setAttribute('normal', new THREE.BufferAttribute(picture.normals, 3));
    shape.setIndex(new THREE.BufferAttribute(picture.triangles, 1));
    const lines = new THREE.BufferGeometry();
    lines.setAttribute('position', new THREE.BufferAttribute(picture.lines, 3));
    const group = new THREE.Group();
    group.add(new THREE.Mesh(shape, this.material), new THREE.LineSegments(lines, this.edgeMaterial));
    return group;
  }

  /** The list from the worker. picture: null means "the same as before". */
  setParts(list) {
    const next = new Map();
    for (const { id, name, picture } of list) {
      const old = this.parts.get(id);
      if (!picture && old) {
        next.set(id, { ...old, name });
        continue;
      }
      const group = this.build(picture);
      this.scene.add(group);
      next.set(id, { name, picture, group });
    }
    for (const [id, { group }] of this.parts) if (next.get(id)?.group !== group) this.remove(group);
    this.parts = next;
    this.clearPreview();
  }

  remove(group) {
    group.removeFromParent();
    group.traverse((o) => o.geometry?.dispose());
  }

  /** Show the result of a step that isn't done yet. */
  showPreview({ hide, pictures }) {
    this.clearPreview();
    for (const id of hide) if (this.parts.has(id)) this.parts.get(id).group.visible = false;
    for (const picture of pictures) this.previews.add(this.build(picture));
    this.redraw();
  }

  clearPreview() {
    for (const group of [...this.previews.children]) this.remove(group);
    for (const { group } of this.parts.values()) group.visible = true;
    this.redraw();
  }

  /** choice: { parts: [...] } or { part, face } or { part, edges: [...] } or null */
  showChoice(choice) {
    this.showChoices(choice ? [choice] : []);
  }

  showChoices(choices) {
    for (const child of [...this.highlight.children]) this.remove(child);
    this.highlight.position.set(0, 0, 0);
    for (const [id, { group }] of this.parts) {
      group.children[0].material = choices.some((c) => c.parts?.includes(id)) ? this.chosenMaterial : this.material;
    }
    for (const choice of choices) this.markChoice(choice);
    this.redraw();
  }

  markChoice(choice) {
    const picture = this.parts.get(choice.part)?.picture;
    if (picture && choice.face !== undefined) {
      const { start, count } = picture.faces.find((f) => f.id === choice.face);
      const shape = new THREE.BufferGeometry();
      shape.setAttribute('position', new THREE.BufferAttribute(picture.vertices, 3));
      shape.setAttribute('normal', new THREE.BufferAttribute(picture.normals, 3));
      shape.setIndex(new THREE.BufferAttribute(picture.triangles.slice(start, start + count), 1));
      this.highlight.add(new THREE.Mesh(shape, this.faceMaterial));
    }
    for (const id of choice.edges ?? []) {
      const { start, count } = picture.edges.find((e) => e.id === id);
      const shape = new LineSegmentsGeometry().setPositions(picture.lines.slice(3 * start, 3 * (start + count)));
      this.highlight.add(new LineSegments2(shape, this.lineMaterial));
    }
  }

  /** A blue line through everything: what a drawing spins around, or a measured distance. */
  showLine(points) {
    for (const child of [...this.line.children]) this.remove(child);
    if (points) {
      const shape = new LineSegmentsGeometry().setPositions(points.flat());
      const line = new LineSegments2(shape, this.guideMaterial);
      line.renderOrder = 9;
      this.line.add(line);
    }
    this.redraw();
  }

  /** A see-through sheet where the mirror stands, a bit larger than the model. Or null. */
  showMirror(plane) {
    for (const child of [...this.mirror.children]) this.remove(child);
    if (plane) {
      const { min, max } = this.bounds();
      const middle = new THREE.Vector3(...min).add(new THREE.Vector3(...max)).multiplyScalar(0.5);
      const normal = new THREE.Vector3(...plane.normal);
      middle.addScaledVector(normal, -middle.clone().sub(new THREE.Vector3(...plane.origin)).dot(normal));
      const { x, y } = flatFrame(plane.origin, plane.normal);
      const size = (d) => d.reduce((sum, v, i) => sum + Math.abs(v) * (max[i] - min[i]), 0) + 16;
      const shape = new THREE.PlaneGeometry(size(x), size(y));
      const sheet = new THREE.Group();
      sheet.add(new THREE.Mesh(shape, this.mirrorMaterial), new THREE.LineSegments(new THREE.EdgesGeometry(shape), this.mirrorEdge));
      sheet.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), normal));
      sheet.position.copy(middle);
      this.mirror.add(sheet);
    }
    this.redraw();
  }

  // ---- What is under the finger? --------------------------------------------------

  /** Where a point of the model is on the canvas, in pixels. z is the distance to the eye. */
  toScreen(point) {
    const p = new THREE.Vector3(...point);
    const distance = p.distanceTo(this.camera.position);
    p.project(this.camera);
    const { clientWidth: w, clientHeight: h } = this.canvas;
    return { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h, distance, behind: p.z > 1 };
  }

  /** How many mm one pixel is, at this point of the model. */
  mmPerPixel(point) {
    const depth = this.camera.position.distanceTo(new THREE.Vector3(...point));
    return (2 * depth * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / this.canvas.clientHeight;
  }

  rayAt({ x, y }) {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, 1 - (y / h) * 2), this.camera);
    return ray;
  }

  /** Returns { part, face } or { part, edge } or null. An edge wins if it is close enough. */
  hit(spot, pointerType, facesOnly = false) {
    const meshes = [...this.parts].map(([id, { group }]) => Object.assign(group.children[0], { partId: id }));
    const [first] = this.rayAt(spot).intersectObjects(meshes);
    if (!facesOnly) {
      const edge = this.nearestEdge(spot, EDGE_REACH[pointerType] ?? EDGE_REACH.touch, first?.distance ?? Infinity);
      if (edge) return edge;
    }
    if (!first) return null;
    const part = first.object.partId;
    const corner = 3 * first.faceIndex;
    const face = this.parts.get(part).picture.faces.find((f) => corner >= f.start && corner < f.start + f.count);
    return { part, face: face.id };
  }

  nearestEdge(spot, reach, surface) {
    let best = null;
    const inReach = new Set();
    for (const [part, { picture }] of this.parts) {
      for (const { id, start, count } of picture.edges) {
        for (let n = start; n < start + count; n += 2) {
          const [a, b] = [n, n + 1].map((k) => this.toScreen(picture.lines.subarray(3 * k, 3 * k + 3)));
          if (a.behind || b.behind) continue;
          const [dx, dy] = [b.x - a.x, b.y - a.y];
          const t = Math.min(1, Math.max(0, ((spot.x - a.x) * dx + (spot.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
          const far = Math.hypot(a.x + t * dx - spot.x, a.y + t * dy - spot.y);
          if (far > reach) continue;
          // Hidden behind the surface under the finger? Then you can't mean this one.
          const depth = a.distance + t * (b.distance - a.distance);
          if (depth > surface * 1.03 + 0.5) continue;
          inReach.add(`${part} ${id}`);
          if (!best || far < best.far) best = { far, part, edge: id };
        }
      }
    }
    // Between two edges, and on neither: then you mean the narrow face between them.
    if (surface < Infinity && inReach.size > 1 && best.far > reach / 3) return null;
    return best && { part: best.part, edge: best.edge };
  }

  // ---- Looking around ----------------------------------------------------------------

  bounds(ids = [...this.parts.keys()]) {
    const boxes = ids.map((id) => this.parts.get(id)?.picture).filter(Boolean);
    if (!boxes.length) return { min: [-40, -40, 0], max: [40, 40, 30] };
    return {
      min: [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.min[i]))),
      max: [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.max[i]))),
    };
  }

  look(view, box = this.bounds()) {
    const [min, max] = [new THREE.Vector3(...box.min), new THREE.Vector3(...box.max)];
    const middle = min.clone().add(max).multiplyScalar(0.5);
    this.lookAlong(new THREE.Vector3(...VIEWS[view]).normalize(), middle, max.distanceTo(min) / 2);
  }

  /** If something new lies outside the picture, step back in the same direction. */
  keepInView(pictures) {
    const all = [...pictures, ...[...this.parts.values()].map((p) => p.picture)];
    const box = {
      min: [0, 1, 2].map((i) => Math.min(...all.map((p) => p.min[i]))),
      max: [0, 1, 2].map((i) => Math.max(...all.map((p) => p.max[i]))),
    };
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const outside = pictures.some(({ min, max }) => [0, 1, 2, 3, 4, 5, 6, 7].some((n) => {
      const p = this.toScreen([n & 1 ? min[0] : max[0], n & 2 ? min[1] : max[1], n & 4 ? min[2] : max[2]]);
      return p.behind || p.x < 0 || p.x > w || p.y < 0 || p.y > h;
    }));
    if (!outside) return;
    const [min, max] = [new THREE.Vector3(...box.min), new THREE.Vector3(...box.max)];
    const from = this.camera.position.clone().sub(this.controls.target).normalize();
    this.lookAlong(from, min.clone().add(max).multiplyScalar(0.5), max.distanceTo(min) / 2);
  }

  lookAlong(from, middle, radius) {
    const half = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const narrow = Math.atan(Math.tan(half) * Math.min(1, this.camera.aspect));
    this.controls.target.copy(middle);
    this.camera.position.copy(middle).addScaledVector(from, (1.35 * radius) / Math.sin(narrow));
    this.controls.update();
    this.redraw();
  }
}
