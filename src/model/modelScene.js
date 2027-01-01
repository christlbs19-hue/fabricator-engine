// modelScene.js — the 3D picture of the model: parts, what is chosen, and what a tap hits.
// Units are mm, z is up. It draws only after a change, to save the battery.

import { wholes } from './riders.js';
import * as THREE from 'three';
import { faceColors } from '../render/faceColors.js';
import { onPalette, palette, themed } from '../render/palette.js';
import { lookOf } from '../render/materialLook.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { Floor, aimSun, lightStudio, seeClose } from '../render/studio.js';
import { contourOf } from './contours.js';
import { FlatCamera } from '../render/flatCamera.js';
import { pointUnder, steadyView } from '../render/zoom.js';
import { hasPicture, looksLike, partOf } from '../library/catalogue.js';
import { springMesh } from '../library/springLook.js';
import { loadLook, lookGroup, lookNow } from '../library/look.js';
import { flatFrame } from './vec.js';
import { least, rangeNow, sized } from './range.js';

const EDGE_REACH = { touch: 18, pen: 10, mouse: 8 }; // px: fingers are less exact than a mouse
const SUN = new THREE.Vector3(-0.6, -0.22, 1).normalize();
const VIEWS = { corner: [0.75, -1.2, 0.85], top: [0, -1e-5, 1], bottom: [0, -1e-5, -1], front: [0, -1, 0], back: [0, 1, 0], right: [1, 0, 0], left: [-1, 0, 0] };
const TINY = 70; // pixels: something smaller is hard to see and to tap
const FILLED = 0.66; // how much of the picture "See everything" fills: sizes and arrows need room too
const GLIDE = 260; // ms from one view to the next, so that you keep your bearings

const LOST = 0.15; // something new, this small beside everything else, can't be seen
const around = (boxes) => ({
  min: [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.min[i]))),
  max: [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.max[i]))),
});

/** What to look at when there is nothing yet. */
const emptyRoom = () => ({ min: [-40, -40, 0].map(sized), max: [40, 40, 30].map(sized) });

export class ModelScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.sun = lightStudio(this.scene, this.renderer);
    this.grid = new Floor({ square: 10, reach: 260 }); // One square is 10 mm.
    this.scene.add(this.grid);

    this.camera = new FlatCamera(35, 1, 0.1, 100000);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, canvas);
    this.camera.target = this.controls.target;
    this.alwaysFlat = false; // or only from the front, from above and while drawing
    this.controls.minDistance = 0.2;
    this.controls.maxDistance = 60000;
    steadyView({ camera: this.camera, controls: this.controls, canvas, under: (event) => this.pointUnder(event), pivot: () => this.pivot?.(), onTurn: () => this.seeDepth() });
    this.controls.addEventListener('change', () => this.redraw());
    new ResizeObserver(() => this.fitToCanvas()).observe(canvas);

    this.material = new THREE.MeshStandardMaterial({
      roughness: 0.6, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });
    themed(this.material, 'part');
    this.chosenMaterial = this.material.clone();
    themed(this.chosenMaterial, 'accent');
    this.realMaterial = this.material.clone();
    this.realMaterial.color.set(0xffffff);
    this.realMaterial.vertexColors = true;
    this.edgeMaterial = new THREE.LineBasicMaterial({ color: 0x20262e });
    this.contourMaterial = new LineMaterial({ color: 0x10151b, linewidth: 2.5, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }); // also over what is chosen
    this.looks = new Map(); // material → how it looks
    this.trueColors = false; // chosen parts keep their colour: while you choose a material
    this.rimMaterial = themed(new LineMaterial({ linewidth: 3 }), 'accent');
    this.faceMaterial = new THREE.MeshStandardMaterial({
      roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    themed(this.faceMaterial, 'accent');
    this.lineMaterial = themed(new LineMaterial({ linewidth: 5, depthTest: false }), 'accent');

    // What the finger is on right now, before it is chosen.
    this.touchFace = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.touchLine = themed(new LineMaterial({ linewidth: 7, depthTest: false, transparent: true }), 'strong');
    this.touched = new THREE.Group();
    this.focus = null; // ids of the only parts to show, or null for all
    this.hidden = new Set(); // ids of parts that were hidden one by one
    this.seeThrough = false; // your own parts like glass: to see and tap what is inside
    this.ignored = null; // ids of parts that a tap goes through, because they are being put somewhere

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
    this.scene.add(this.highlight, this.previews, this.extras, this.mirror, this.line, this.touched);
    onPalette(() => { this.looks.clear(); this.dim(Boolean(this.dimmed)); this.redraw(); });
    this.beforeDraw = []; // things to do before every picture
    this.look('corner', emptyRoom());
  }

  redraw() {
    if (this.waiting) return;
    this.waiting = true;
    requestAnimationFrame(() => {
      this.waiting = false;
      this.drawNow();
    });
  }
  /** Gives the canvas. Its picture can only be read in this very moment. */
  drawNow() {
    this.camera.updateMatrixWorld(); // or labels would stand where things were one picture ago
    for (const prepare of this.beforeDraw) prepare();
    this.aim();
    seeClose(this.camera, this.controls.target, Math.max(1, this.camera.position.distanceTo(this.controls.target) / 1000));
    this.drawContours();
    this.sun.shadow.intensity = 1 - this.camera.flat; // a shadow says how high something is, and covers lines
    this.camera.draw(this.renderer, this.scene);
    return this.canvas;
  }

  /** Flat, every part gets a clear outline, or parts in front of each other would melt into one. */
  drawContours() {
    const { isFlat, back } = this.camera;
    // While the view turns, no outlines: working them out anew for every picture would make it stutter
    const still = isFlat && this.contourSide?.distanceTo(back) < 1e-6;
    if (isFlat && !still) this.redraw();
    this.contourSide = isFlat ? back : null;
    for (const group of [...[...this.parts.values()].map((p) => p.group), ...this.previews.children]) {
      const old = group.contour;
      if (still && old?.side.distanceTo(back) < 1e-6) { old.visible = !group.look; continue; }
      if (old) old.visible = false;
      if (!still || group.look) continue;
      if (old) this.remove(old);
      const lines = [...contourOf(group.box, back.toArray()), ...group.box.lines];
      if (!lines.length) continue;
      group.contour = new LineSegments2(new LineSegmentsGeometry().setPositions(lines), this.contourMaterial);
      group.contour.side = back;
      group.contour.raycast = () => {}; // a tap is for the part itself
      group.add(group.contour);
    }
  }

  /** Sun and floor go with the size of what you make. */
  aim() {
    const boxes = [...[...this.parts.values()].map((p) => p.picture), ...this.previews.children.map((g) => g.box)];
    const { min, max } = boxes.length ? around(boxes) : emptyRoom();
    const radius = Math.max(least(5), Math.hypot(...max.map((v, i) => v - min[i])) / 2 + Math.max(0, max[2]) * 0.6);
    const middle = new THREE.Vector3(...max.map((v, i) => (v + min[i]) / 2));
    aimSun(this.sun, middle, SUN, radius);
    this.sun.shadow.normalBias = radius * 0.004; // or round walls would shade themselves in stripes
    const reach = Math.max(sized(260), 3 * (radius + middle.length()));
    this.grid.setReach(reach);
    this.grid.look.uniforms.square.value = rangeNow().square;
    this.camera.reach = 2 * reach;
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
    group.box = picture;
    if (picture.colors) shape.setAttribute('color', new THREE.BufferAttribute(faceColors(picture), 3));
    const solid = new THREE.Mesh(shape, this.lookFor(picture));
    solid.castShadow = solid.receiveShadow = true;
    group.add(solid, new THREE.LineSegments(lines, this.edgeMaterial));
    if (picture.real && (hasPicture(partOf(picture.real)) || partOf(picture.real).spring)) this.addLook(group, picture);
    return group;
  }

  /** A real part looks like the maker's file. The simple shape stays below it, for the finger. */
  addLook(group, { real, place }) {
    const show = (files) => {
      const look = files ? lookGroup(files) : new THREE.Group().add(springMesh(partOf(real).spring));
      look.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(...['x', 'y', 'z'].map((a) => new THREE.Vector3(...place[a]))));
      look.position.set(...place.at);
      group.add(look);
      group.look = look;
      for (const child of group.children.slice(0, 2)) child.visible = false;
      if (group.chosen) this.tint(group, true);
      this.redraw();
    };
    const look = looksLike(real);
    if (partOf(real).spring) show(null);
    else if (lookNow(look)) show(lookNow(look));
    else loadLook(look).then(show).catch(() => {}); // then you see the simple shape, that works too
  }

  /** Real parts keep a bit of their colours when chosen. */
  tint(group, chosen) {
    group.chosen = chosen;
    group.look?.traverse((o) => {
      if (!o.material) return;
      o.userData.color ??= o.material.color.clone();
      o.material.color.copy(o.userData.color).lerp(new THREE.Color(palette.accent), chosen ? 0.85 : 0);
    });
  }

  /** The list from the worker. picture: null means "the same as before". */
  setParts(list) {
    const next = new Map();
    for (const { id, name, on, room, of, was, holds, material, picture } of list) {
      const old = this.parts.get(id);
      if (!picture && old) {
        old.picture.material = material;
        next.set(id, { ...old, name, on, room, of, was, holds, material });
        continue;
      }
      const group = this.build(picture);
      this.scene.add(group);
      next.set(id, { name, on, room, of, was, holds, material, picture, group });
    }
    for (const [id, { group }] of this.parts) if (next.get(id)?.group !== group) this.remove(group);
    this.parts = next;
    this.touched.clear();
    this.focus = this.focus?.filter((id) => next.has(id)) ?? null;
    this.hidden = new Set([...this.hidden].filter((id) => next.has(id)));
    if (!this.focus?.length) this.focus = null;
    this.clearPreview();
  }

  remove(group) {
    group.removeFromParent();
    group.traverse((o) => { if (!o.geometry?.userData.kept) o.geometry?.dispose(); });
  }

  /** Show the result of a step that isn't done yet. */
  showPreview({ hide, pictures }) {
    this.clearPreview();
    for (const id of hide) if (this.parts.has(id)) this.parts.get(id).group.visible = false;
    for (const picture of pictures) this.previews.add(this.build(picture));
    this.redraw();
  }

  /** Where the preview is, or null if there is none. */
  previewBox() {
    return this.previews.children.length ? new THREE.Box3().setFromObject(this.previews) : null;
  }

  clearPreview() {
    for (const group of [...this.previews.children]) this.remove(group);
    for (const [id, { group }] of this.parts) group.visible = this.shows(id);
    this.redraw();
  }

  shows(id) {
    return !this.hidden.has(id) && (this.focus === null || this.focus.includes(id));
  }

  /** What a part looks like: its own colours, those of its material, or plain grey if nobody chose one. */
  lookFor({ colors, material }) {
    if (colors) return this.realMaterial;
    if ((!material && !this.seeThrough) || this.dimmed) return this.material;
    const key = `${this.seeThrough} ${JSON.stringify(material)}`;
    if (!this.looks.has(key)) {
      const look = material ? lookOf(material, this.material) : this.material.clone();
      this.looks.set(key, this.seeThrough ? Object.assign(look, { transparent: true, opacity: 0.22, depthWrite: false }) : look);
    }
    return this.looks.get(key);
  }

  /** Your own parts like glass, or as they are. */
  setSeeThrough(on) {
    this.seeThrough = on;
    Object.assign(this.chosenMaterial, { transparent: on, opacity: on ? 0.45 : 1, depthWrite: !on, needsUpdate: true });
    for (const { group, picture } of this.parts.values()) if (group.children[0].material !== this.chosenMaterial) group.children[0].material = this.lookFor(picture);
    this.redraw();
  }

  /** Hide or show single parts. */
  hide(ids, yes) {
    for (const id of ids) if (yes) this.hidden.add(id); else this.hidden.delete(id);
    if (!yes && this.focus) this.focus = [...new Set([...this.focus, ...ids])];
    this.clearPreview();
  }

  /** Everything again. */
  showAll() {
    this.hidden.clear();
    this.focusOn(null);
  }

  /** The edges of the parts you see, in pixels: [[id, [[a, b], …]], …] */
  linesOnScreen() {
    return [...this.parts].filter(([id]) => this.shows(id)).map(([id, { picture: { lines } }]) => [id, Array.from({ length: lines.length / 6 }, (_, n) =>
      [0, 3].map((k) => this.toScreen(lines.subarray(6 * n + k, 6 * n + k + 3))))]);
  }

  /** An orange rim, so that you see the colour of a chosen part. */
  outline(id) {
    const { picture } = this.parts.get(id) ?? {};
    if (!picture?.lines.length) return;
    const line = new LineSegments2(new LineSegmentsGeometry().setPositions(picture.lines), this.rimMaterial);
    this.highlight.add(line);
  }

  dim(yes) {
    this.material.color.set(yes ? palette.behind : palette.part);
    this.dimmed = yes;
    for (const { group, picture } of this.parts.values()) if (group.children[0].material !== this.chosenMaterial) group.children[0].material = this.lookFor(picture);
  }

  /** Show only these parts, or null for all. */
  focusOn(ids) {
    this.focus = ids;
    this.clearPreview();
  }

  /** Light up what is under the finger. hit: see hit(), or null. whole: the part counts, not the face. */
  showTouched(hit, whole = false) {
    if (!hit && !this.touched.children.length) return;
    for (const child of [...this.touched.children]) this.remove(child);
    if (hit) for (const part of whole ? wholes(this.parts, [hit.part]) : [hit.part]) this.markChoice(whole ? { part, whole } : { part: hit.part, face: hit.face, edges: hit.edge === undefined ? [] : [hit.edge] }, this.touched, this.touchFace, this.touchLine);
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
      const chosen = choices.some((c) => c.parts?.includes(id));
      group.children[0].material = chosen && !this.trueColors ? this.chosenMaterial : this.lookFor(this.parts.get(id).picture);
      this.tint(group, chosen && !this.trueColors);
    }
    for (const { parts } of this.trueColors ? choices : []) for (const id of parts ?? []) this.outline(id);
    for (const choice of choices) this.markChoice(choice, this.highlight, this.faceMaterial, this.lineMaterial);
    this.redraw();
  }

  markChoice(choice, group, faceMaterial, lineMaterial) {
    const picture = this.parts.get(choice.part)?.picture;
    if (picture && (choice.whole || choice.face !== undefined)) {
      const { start, count } = choice.whole ? { start: 0, count: picture.triangles.length } : picture.faces.find((f) => f.id === choice.face);
      const shape = new THREE.BufferGeometry();
      shape.setAttribute('position', new THREE.BufferAttribute(picture.vertices, 3));
      shape.setAttribute('normal', new THREE.BufferAttribute(picture.normals, 3));
      shape.setIndex(new THREE.BufferAttribute(picture.triangles.slice(start, start + count), 1));
      group.add(new THREE.Mesh(shape, faceMaterial));
    }
    for (const id of choice.edges ?? []) {
      const { start, count } = picture.edges.find((e) => e.id === id);
      const shape = new LineSegmentsGeometry().setPositions(picture.lines.slice(3 * start, 3 * (start + count)));
      group.add(new LineSegments2(shape, lineMaterial));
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
      const size = (d) => d.reduce((sum, v, i) => sum + Math.abs(v) * (max[i] - min[i]), 0) + sized(16);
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
    const distance = p.distanceTo(this.camera.eyeFor(this.controls.target));
    p.project(this.camera);
    const { clientWidth: w, clientHeight: h } = this.canvas;
    return { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h, distance, behind: p.z > 1 };
  }

  /** Which way is right on the screen, straight across an axis. */
  rightOf(axis) {
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0).projectOnPlane(new THREE.Vector3(...axis));
    return right.lengthSq() > 1e-6 ? right.normalize().toArray() : new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1).toArray();
  }

  /** How many mm one pixel is, at this point of the model. */
  mmPerPixel(point) {
    return this.camera.heightAt(new THREE.Vector3(...point)) / this.canvas.clientHeight;
  }

  rayAt({ x, y }) {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    return this.camera.ray((x / w) * 2 - 1, 1 - (y / h) * 2);
  }

  /** The point that a mouse or finger means, for zooming there, or null. */
  pointUnder(event) {
    const box = this.canvas.getBoundingClientRect();
    const seen = [...this.parts].filter(([id]) => this.shows(id)).map(([, { group }]) => group);
    const solids = [...seen, ...this.previews.children].map((g) => g.look ?? g.children[0]).filter((o) => o?.visible);
    const { origin, normal } = this.drawnOn?.() ?? { origin: [0, 0, 0], normal: [0, 0, 1] };
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...normal), new THREE.Vector3(...origin));
    return pointUnder(this.rayAt({ x: event.clientX - box.left, y: event.clientY - box.top }), solids, plane, Boolean(this.drawnOn?.()));
  }

  /** Returns { part, face } or { part, edge } or null. An edge wins if it is close enough. */
  hit(spot, pointerType, facesOnly = false) {
    return this.hits(spot, pointerType, facesOnly).best;
  }

  /** The best guess of what is meant, and other: what else it could be, or null. */
  hits(spot, pointerType, facesOnly = false) {
    const meshes = [...this.parts].filter(([id]) => this.shows(id) && !this.ignored?.includes(id)).map(([id, { group }]) => Object.assign(group.children[0], { partId: id }));
    const found = this.rayAt(spot).intersectObjects(meshes);
    // Through glass you mean what is behind it, if there is something
    const first = (this.seeThrough && found.find((f) => this.isReal(f.object.partId))) || found[0];
    let face = null;
    if (first) {
      const part = first.object.partId;
      const corner = 3 * first.faceIndex;
      face = { part, face: this.parts.get(part).picture.faces.find((f) => corner >= f.start && corner < f.start + f.count).id };
    }
    if (facesOnly || this.isWhole(face?.part)) return { best: face, other: null };
    let reach = EDGE_REACH[pointerType] ?? EDGE_REACH.touch;
    // On a face that is small on the screen, its middle must stay a place where you can tap.
    const { size } = face ? this.parts.get(face.part).picture.faces.find((f) => f.id === face.face) : {};
    if (size) reach = Math.min(reach, Math.max(7, (0.12 * Math.min(...size)) / this.mmPerPixel(first.point.toArray())));
    const near = this.nearestEdge(spot, reach, meshes);
    if (!near) return { best: face, other: null };
    const edge = { part: near.part, edge: near.edge };
    if (!face) return { best: edge, other: null };
    // Between two edges, and on neither: then you mean the narrow face between them.
    const between = near.several && near.far > reach / 3;
    const other = pointerType === 'mouse' ? null : between ? edge : face; // a mouse is exact enough
    return { best: between ? face : edge, other };
  }

  /** Only chosen as a whole: a real part, or one of a saved actuator. */
  isWhole(id) {
    return this.isReal(id) || Boolean(this.parts.get(id)?.of);
  }

  isReal(id) {
    return Boolean(this.parts.get(id)?.picture.real);
  }

  /**
   * Everything about the spot under a finger, for putting something there: { hit: { point, normal },
   * face, picture, eye }. Next to all parts it is a spot on the ground. Or null.
   */
  spotAt(spot, pointerType) {
    const ray = this.rayAt(spot);
    const eye = this.camera.eyeFor(this.controls.target).toArray();
    const meshes = [...this.parts].filter(([id]) => this.shows(id) && !this.ignored?.includes(id)).map(([, { group }]) => group.children[0]);
    const [first] = ray.intersectObjects(meshes);
    const hit = this.hit(spot, pointerType);
    if (!hit) {
      const point = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), new THREE.Vector3());
      return point && point.length() < 2000 ? { hit: { point: point.toArray(), normal: [0, 0, 1] }, face: { kind: 'flat', centre: [0, 0, 0], normal: [0, 0, 1] }, picture: null, part: null, eye } : null;
    }
    const { picture } = this.parts.get(hit.part);
    // Small holes are easier to hit at their rim.
    const face = picture.faces.find((f) => (hit.edge === undefined ? f.id === hit.face : f.rims?.includes(hit.edge)))
      ?? (first && picture.faces.find((f) => 3 * first.faceIndex >= f.start && 3 * first.faceIndex < f.start + f.count));
    if (!face) return null;
    const point = first?.point.toArray() ?? face.centre ?? null;
    return point && { hit: { point, normal: first ? first.face.normal.toArray() : face.normal }, face, picture, part: hit.part, eye };
  }

  /** Can you see this point, or does a part stand in front of it? */
  sees(point, meshes) {
    const at = new THREE.Vector3(...point);
    const eye = this.camera.eyeFor(at);
    const way = at.sub(eye);
    const far = way.length();
    const deep = this.camera.isFlat ? this.camera.away : far;
    const [first] = new THREE.Raycaster(eye, way.normalize(), 0, far).intersectObjects(meshes);
    return !first || first.distance > far - 0.002 * deep - 0.1; // the edge lies on the surface itself
  }

  nearestEdge(spot, reach, meshes) {
    const found = [];
    for (const [part, { picture }] of this.parts) {
      if (!this.shows(part) || this.ignored?.includes(part)) continue;
      for (const { id, start, count } of picture.edges) {
        let nearest = null; // the closest point of this edge
        for (let n = start; n < start + count; n += 2) {
          const [a, b] = [n, n + 1].map((k) => this.toScreen(picture.lines.subarray(3 * k, 3 * k + 3)));
          if (a.behind || b.behind) continue;
          const [dx, dy] = [b.x - a.x, b.y - a.y];
          const t = Math.min(1, Math.max(0, ((spot.x - a.x) * dx + (spot.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
          const far = Math.hypot(a.x + t * dx - spot.x, a.y + t * dy - spot.y);
          if (far > reach || far >= nearest?.far) continue;
          const [p, q] = [n, n + 1].map((k) => picture.lines.subarray(3 * k, 3 * k + 3));
          nearest = { far, part, edge: id, at: [0, 1, 2].map((i) => p[i] + t * (q[i] - p[i])) };
        }
        if (nearest) found.push(nearest);
      }
    }
    // WHY look at the ones in front only: through a thin plate the edges of its back are just as close.
    const [best, second] = found.sort((a, b) => a.far - b.far).slice(0, 12).filter(({ at }) => this.sees(at, meshes));
    return best ? { ...best, several: Boolean(second) } : null;
  }

  // ---- Looking around ----------------------------------------------------------------

  bounds(ids = [...this.parts.keys()].filter((id) => this.shows(id))) {
    const boxes = ids.map((id) => this.parts.get(id)?.picture).filter(Boolean);
    if (!boxes.length) return emptyRoom();
    return around(boxes);
  }

  /** A small picture of just these parts, for the library, as a data: address. Without ids: of the preview; box: where that is. */
  portrait(ids, box = null) {
    const { camera, controls: { target }, canvas, renderer } = this;
    const [at, to, aspect, flat, background] = [camera.position.clone(), target.clone(), camera.aspect, camera.flat, this.scene.background];
    const seen = [this.grid, this.highlight, this.touched, ids.length ? this.previews : null, this.line].filter((o) => o?.visible);
    this.showChoices([]);
    for (const o of seen) o.visible = false;
    for (const [id, { group }] of this.parts) group.visible = ids.includes(id);
    const { min, max } = box ?? this.bounds(ids);
    this.look('corner', { min: [...min], max: [...max] });
    camera.updateMatrixWorld();
    camera.draw(renderer, this.scene);
    // Cut out just what is there, so that it fills the small picture
    const seenAt = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => new THREE.Vector3(...[...min].map((v, i) => ((n >> i) & 1 ? [...max][i] : v))).project(camera))
      .map((q) => [(q.x + 1) * canvas.width / 2, (1 - q.y) * canvas.height / 2]);
    const [low, high] = [Math.min, Math.max].map((pick) => [0, 1].map((i) => pick(...seenAt.map((q) => q[i]))));
    const size = 1.04 * Math.max(high[0] - low[0], high[1] - low[1]);
    const small = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
    small.getContext('2d').drawImage(canvas, (low[0] + high[0] - size) / 2, (low[1] + high[1] - size) / 2, size, size, 0, 0, 128, 128);
    for (const o of seen) o.visible = true;
    for (const [id, { group }] of this.parts) group.visible = this.shows(id);
    camera.position.copy(at);
    target.copy(to);
    Object.assign(camera, { aspect, flat });
    camera.updateProjectionMatrix();
    this.scene.background = background;
    this.controls.update();
    this.redraw();
    return small.toDataURL('image/webp', 0.8);
  }

  look(view, box = this.bounds()) {
    const [min, max] = [new THREE.Vector3(...box.min), new THREE.Vector3(...box.max)];
    const middle = min.clone().add(max).multiplyScalar(0.5);
    this.lookAlong(new THREE.Vector3(...VIEWS[view]).normalize(), middle, max.clone().sub(min).multiplyScalar(0.5), view !== 'corner');
  }

  /** The same, but gliding there. A finger on the picture, or the wheel, ends it. */
  glideTo(view, box = this.bounds()) {
    const { camera, controls: { target }, canvas } = this;
    const now = () => ({ target: target.clone(), away: camera.position.clone().sub(target), flat: camera.flat });
    const from = now();
    this.look(view, box);
    const to = now();
    const mine = this.glide = {}; // a newer one ends this one
    const turn = new THREE.Quaternion().setFromUnitVectors(from.away.clone().normalize(), to.away.clone().normalize());
    const start = performance.now();
    let stopped = false;
    for (const sort of ['pointerdown', 'wheel']) canvas.addEventListener(sort, () => { stopped = true; }, { once: true, capture: true, passive: true });
    const step = () => {
      if (this.glide !== mine) return;
      const t = stopped ? 1 : Math.min(1, (performance.now() - start) / GLIDE);
      const s = t * t * (3 - 2 * t);
      const far = from.away.length() + s * (to.away.length() - from.away.length());
      target.lerpVectors(from.target, to.target, s);
      camera.flat = t === 1 ? to.flat : from.flat + s * (to.flat - from.flat);
      camera.updateProjectionMatrix();
      camera.position.copy(target);
      if (t === 1) camera.position.add(to.away);
      else camera.position.addScaledVector(from.away.clone().normalize().applyQuaternion(new THREE.Quaternion().slerp(turn, s)), far);
      this.controls.update();
      this.redraw();
      if (t < 1) requestAnimationFrame(step); else this.glide = null;
    };
    step();
  }

  /** Flat always, or only from the front, from above, and so on. */
  setAlwaysFlat(always) {
    this.alwaysFlat = always;
    this.setFlat(always ? 1 : 0);
  }

  /** As soon as you turn a flat view, you want to see what is in front and what behind. */
  seeDepth() { if (this.camera.flat && !this.alwaysFlat && !this.glide) this.setFlat(0); }

  /** Goes there little by little. What is as deep as the target keeps its size. */
  setFlat(to) {
    const { camera } = this;
    const [from, start, mine] = [camera.flat, performance.now(), {}];
    this.glide = mine;
    const step = () => {
      if (this.glide !== mine) return;
      const t = Math.min(1, (performance.now() - start) / GLIDE);
      camera.flat = t === 1 ? to : from + t * (to - from);
      camera.updateProjectionMatrix();
      this.redraw();
      if (t < 1) requestAnimationFrame(step); else this.glide = null;
    };
    step();
  }

  /**
   * If something new lies outside the picture, step back in the same direction. If all there is looks tiny,
   * come closer: a spring of 3 mm would hide behind its own arrows. onlyTiny: leave it if it is outside.
   * alone: come close to the new thing itself if it is much smaller than the rest.
   */
  keepInView(pictures, onlyTiny = false, alone = false) {
    let box = around([...pictures, ...[...this.parts.values()].map((p) => p.picture)]);
    const size = ({ min, max }) => Math.hypot(...max.map((v, i) => v - min[i]));
    if (alone && pictures.length && size(around(pictures)) < LOST * size(box)) { // next to the rest it would be a dot: look at it alone
      const { min, max } = around(pictures);
      const more = size({ min, max });
      box = { min: min.map((v) => v - more), max: max.map((v) => v + more) };
      const [low, high] = [new THREE.Vector3(...box.min), new THREE.Vector3(...box.max)];
      return void this.lookAlong(this.camera.position.clone().sub(this.controls.target).normalize(), low.clone().add(high).multiplyScalar(0.5), high.sub(low).multiplyScalar(0.5));
    }
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const corners = ({ min, max }) => [0, 1, 2, 3, 4, 5, 6, 7].map((n) => this.toScreen([n & 1 ? min[0] : max[0], n & 2 ? min[1] : max[1], n & 4 ? min[2] : max[2]]));
    const outside = pictures.some((one) => corners(one).some((p) => p.behind || p.x < 0 || p.x > w || p.y < 0 || p.y > h));
    const all = pictures.length ? corners(box) : [];
    const wide = (k) => Math.max(...all.map((p) => p[k])) - Math.min(...all.map((p) => p[k]));
    const tiny = all.length > 0 && !all.some((p) => p.behind) && Math.max(wide('x'), wide('y')) < TINY;
    if (!tiny && (onlyTiny || !outside)) return;
    const [min, max] = [new THREE.Vector3(...box.min), new THREE.Vector3(...box.max)];
    const from = this.camera.position.clone().sub(this.controls.target).normalize();
    this.lookAlong(from, min.clone().add(max).multiplyScalar(0.5), max.clone().sub(min).multiplyScalar(0.5));
  }

  /** half: half the size of the box that must be seen around the middle, or a number for a ball. straight: flat, see FlatCamera. */
  lookAlong(from, middle, half, straight = this.camera.flat > 0) {
    const flat = straight || this.alwaysFlat;
    const up = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * FILLED;
    const right = up * this.camera.aspect;
    const x = new THREE.Vector3(0, 0, 1).cross(from);
    if (x.length() < 1e-6) x.set(1, 0, 0); // straight from above
    x.normalize();
    const y = from.clone().cross(x);
    // As close as possible, so that every corner of the box is still inside.
    let far = Math.max(this.controls.minDistance, half.isVector3 ? 0 : half / Math.min(up, right));
    let front = 0; // of the box, seen from its middle
    for (let n = 0; n < 8 && half.isVector3; n++) {
      const corner = new THREE.Vector3(n & 1 ? half.x : -half.x, n & 2 ? half.y : -half.y, n & 4 ? half.z : -half.z);
      front = Math.max(front, corner.dot(from));
      far = Math.max(far, (flat ? 0 : corner.dot(from)) + Math.max(Math.abs(corner.dot(x)) / right, Math.abs(corner.dot(y)) / up));
    }
    this.glide = null;
    this.camera.flat = flat ? 1 : 0;
    // Flat, it makes no difference how deep the target is. At the front the camera never ends up inside a part
    this.controls.target.copy(middle).addScaledVector(from, flat ? front : 0);
    this.camera.position.copy(this.controls.target).addScaledVector(from, far);
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.redraw();
  }
}
