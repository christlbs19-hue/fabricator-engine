// machineScene.js — draws the machine. It only reads the physics; nothing here moves anything.
// Units are mm, z is up, like on the Model page.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Floor, aimSun, lightStudio, shadowIfFast, seeClose } from '../render/studio.js';
import { faceColors } from '../render/faceColors.js';
import { magnetColors } from '../library/ownMagnet.js';
import { onPalette, palette, themed } from '../render/palette.js';
import { lookOf } from '../render/materialLook.js';
import { hasPicture, looksLike } from '../library/catalogue.js';
import { rounded } from '../library/outline.js';
import { pointUnder, steadyView } from '../render/zoom.js';
import { loadLook, lookGroup } from '../library/look.js';
import { beltPath } from './belts.js';
import { linePoints } from './line.js';
import { solidGeometry } from '../library/solidMesh.js';
import { springMesh } from '../library/springLook.js';
import { colorStrip, RAMP_PART, stressMaterial } from '../stress/colors.js';

const SECOND = 0x5aa2ff;
const NORTH = 0xd2473d;
const SOUTH = 0x3f6fc4;
const EACH = 0xe9edf2;
const REST = 0x4a525d; // parts whose load isn't known, while the others show theirs
const SQUARE = 10; // mm
const SUN = new THREE.Vector3(-0.6, -0.22, 1).normalize();
const TAP = 8;     // px: moved less than this, it was a tap

/** How wide and how high something magnetic is, for its arrows: mm. */
const sizeOfThing = ({ things, spec, piece }) => {
  if (!things) return { d: spec.d ?? spec.outside, length: spec.length };
  const sizes = piece.box.max.map((v, i) => v - piece.box.min[i]);
  return { d: Math.max(...sizes), length: Math.min(...sizes) };
};
const matrixOf = ({ at, x, y, z }) => new THREE.Matrix4().makeBasis(...[x, y, z].map((v) => new THREE.Vector3(...v))).setPosition(...at);

export class MachineScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.sun = lightStudio(this.scene, this.renderer);
    this.checkSpeed = shadowIfFast(this.sun);
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.2, 100000);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.minDistance = 0.2;
    this.controls.maxDistance = 60000;
    this.controls.maxPolarAngle = Math.PI * 0.6;
    this.view = steadyView({ camera: this.camera, controls: this.controls, canvas, under: (event) => this.pointUnder(event), pivot: () => (this.sim ? this.middle().toArray() : null) });
    this.world = new THREE.Group(); // leans over with the slope
    this.floor = new Floor({ square: SQUARE, reach: 600 });
    onPalette(() => {
      for (const item of this.items) {
        item.shape.traverse((o) => { if (o.userData.plain) (o.userData.color ?? o.material.color).set(palette.part); });
        if (!item.stress) this.paint(item, item.color ?? null, item.much);
      }
      this.dirty = true;
    });
    this.world.add(this.floor);
    this.scene.add(this.world);
    this.edge = new THREE.LineBasicMaterial({ color: 0x20262e });
    this.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), themed(new THREE.LineBasicMaterial({ depthTest: false }), 'accent'));
    this.line.frustumCulled = false;
    this.line.visible = false;
    this.marks = new THREE.Group();
    this.arrows = new THREE.Group();
    this.world.add(this.line, this.marks, this.arrows);
    this.items = [];
    this.things = [];
    this.belts = [];
    this.strip = colorStrip(); // share of the limit → colour, for all stress maps
    this.strip.repeat.x = RAMP_PART;
    this.loads = null;         // while the load is shown: share → colour
    this.seen = new THREE.Vector3();
    new ResizeObserver(() => this.fit()).observe(canvas);
    this.fit();
  }

  fit() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  // ---- Building -------------------------------------------------------------------------------

  /** Show this machine. Call again after the simulation was built anew. */
  setMachine(sim) {
    this.clear(this.items);
    this.frame = null;
    this.marked = null;
    this.marks.clear();
    this.sim = sim;
    const looks = new Map(); // part id → its pieces
    this.items = sim.assembled.pieces.map((piece) => {
      const holder = new THREE.Group(); // gets the movement
      const inside = new THREE.Group(); // the shape, seen from the body's middle
      holder.matrixAutoUpdate = false;
      const { centre } = sim.built.mass.get(piece);
      inside.position.set(...centre.map((v) => -v));
      const shape = new THREE.Group();
      inside.add(shape);
      holder.add(inside);
      this.world.add(holder);
      const item = { share: null, piece, holder, shape, body: sim.bodies.get(piece) };
      if (piece.mesh) this.addOwn(shape, piece.part);
      else {
        shape.applyMatrix4(matrixOf(piece.place));
        this.addSolids(shape, piece);
        if (hasPicture(piece.card)) looks.set(piece.part.id, [...(looks.get(piece.part.id) ?? []), item]);
      }
      return item;
    });
    for (const items of looks.values()) this.addLook(items);
    this.addSprings();
    for (const belt of sim.assembled.belts) if (belt.works) this.addBelt(belt);
    this.setThings(sim.settings.things ?? []);
    this.dirty = true;
  }

  /** A spring hangs on both its halves: it is drawn from the foot of one to the head of the other. */
  addSprings() {
    for (const { mesh } of this.springs ?? []) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); }
    const { sim } = this;
    this.springs = this.items.filter(({ piece }) => piece.card?.spring && piece.half === 'still').map((foot) => {
      const head = this.items.find(({ piece }) => piece.part === foot.piece.part && piece.half === 'moves');
      const { length } = foot.piece.card.spring;
      const spot = ({ piece, body }, z) => { const { centre } = sim.built.mass.get(piece); return { body, point: piece.place.at.map((v, i) => (v + piece.place.z[i] * z - centre[i]) / 1000) }; };
      const mesh = springMesh(foot.piece.card.spring);
      this.world.add(mesh);
      return { mesh, foot: spot(foot, 0), head: spot(head, length) };
    });
  }

  placeSprings() {
    for (const { mesh, foot, head } of this.springs) {
      const [a, b] = [foot, head].map(({ body, point }) => new THREE.Vector3(...this.sim.pointOf(body, point)).multiplyScalar(1000));
      const way = b.sub(a);
      mesh.position.copy(a);
      mesh.stretch(way.length());
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), way.normalize());
    }
  }

  /** Belts stand still in the picture: they hang on the part that holds both pulleys. */
  addBelt(belt) {
    const points = beltPath(belt).map((p) => new THREE.Vector3(...p));
    const wide = Math.min(belt.a.card.pulley.width, belt.b.card.pulley.width) - 1;
    const flat = new THREE.Shape([[-wide / 2, 0], [wide / 2, 0], [wide / 2, 1], [-wide / 2, 1]].map(([x, y]) => new THREE.Vector2(x, y)));
    const axis = new THREE.Vector3(...belt.a.place.z);
    const [position, index] = [[], []];
    points.forEach((p, i) => { // a ribbon: four corners at every point
      const along = points[(i + 1) % points.length].clone().sub(points[(i + points.length - 1) % points.length]).normalize();
      const out = along.cross(axis).normalize();
      for (const { x, y } of flat.getPoints().slice(0, 4)) position.push(...p.clone().addScaledVector(axis, x).addScaledVector(out, y));
      const [a, b] = [4 * i, 4 * ((i + 1) % points.length)];
      for (let k = 0; k < 4; k++) index.push(a + k, b + k, a + ((k + 1) % 4), b + k, b + ((k + 1) % 4), a + ((k + 1) % 4));
    });
    const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(position, 3)).setIndex(index).toNonIndexed();
    shape.computeVertexNormals();
    const mesh = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.8, side: THREE.DoubleSide }));
    mesh.castShadow = true;
    this.items.find((i) => i.piece === belt.base).holder.children[0].add(mesh);
  }

  addOwn(shape, { vertices, normals, triangles, lines, faces, magnet, material }) {
    const body = new THREE.BufferGeometry();
    body.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    body.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    body.setIndex(new THREE.BufferAttribute(triangles, 1));
    if (magnet) body.setAttribute('color', new THREE.BufferAttribute(faceColors({ vertices, triangles, faces, colors: magnetColors(magnet, faces) }), 3));
    const plain = new THREE.MeshStandardMaterial({ color: magnet ? 0xffffff : palette.part, vertexColors: Boolean(magnet), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const mesh = new THREE.Mesh(body, material && !magnet ? lookOf(material, plain) : plain);
    mesh.userData.plain = !material && !magnet;
    mesh.castShadow = mesh.receiveShadow = true;
    const edges = new THREE.BufferGeometry();
    edges.setAttribute('position', new THREE.BufferAttribute(lines, 3));
    shape.add(mesh, new THREE.LineSegments(edges, this.edge));
  }

  addSolids(shape, piece) {
    if (piece.card.spring) return; // see addSprings
    const own = piece.half === 'still' && piece.card.picture; // some look better than they collide
    for (const solid of own || piece.solids) {
      const mesh = new THREE.Mesh(solidGeometry(solid), new THREE.MeshStandardMaterial({ color: solid.color ?? 0x8b929c, roughness: 0.55, side: THREE.DoubleSide }));
      mesh.castShadow = mesh.receiveShadow = true;
      shape.add(mesh);
    }
  }

  addLook(items) {
    const { sim } = this;
    loadLook(looksLike(items[0].piece.part.real)).then((files) => {
      if (this.sim !== sim) return;
      const [still, moving] = lookGroup(files).children;
      for (const item of items) {
        const half = item.piece.half === 'still' ? still : moving;
        if (!half.children.length) continue;
        item.shape.clear();
        item.shape.add(half);
        if (item.color !== undefined) this.paint(item, item.color, item.much);
      }
      this.dirty = true;
    }).catch(() => {}); // then you see the simple shape, that works too
  }

  setThings(list) {
    this.clear(this.things);
    this.things = list.map((thing) => {
      if (thing.kind === 'line') return { thing, holder: this.addLine(thing) };
      const [x, y, z] = thing.size;
      const geometry = { box: () => new THREE.BoxGeometry(x, y, z), ball: () => new THREE.SphereGeometry(x / 2, 32, 20), rod: () => new THREE.CylinderGeometry(x / 2, x / 2, z, 40).rotateX(Math.PI / 2) }[thing.kind]();
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: thing.color ?? 0xc78a4a, roughness: 0.7 }));
      mesh.castShadow = mesh.receiveShadow = true;
      const holder = new THREE.Group().add(mesh);
      holder.matrixAutoUpdate = false;
      this.world.add(holder);
      return { thing, holder, body: this.sim.things.get(thing.id) };
    });
  }

  /** Black on a white strip, like tape on paper. */
  addLine(thing) {
    const holder = new THREE.Group();
    const points = linePoints(thing);
    const ribbon = (wide, color, z) => {
      const position = points.flatMap((p, i) => {
        const [a, b] = [points[(i + points.length - 1) % points.length], points[(i + 1) % points.length]];
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const [nx, ny] = [((b[1] - a[1]) / long) * (wide / 2), (-(b[0] - a[0]) / long) * (wide / 2)];
        return [p[0] + nx, p[1] + ny, z, p[0] - nx, p[1] - ny, z];
      });
      const index = points.flatMap((_, i) => { const [a, b] = [2 * i, 2 * ((i + 1) % points.length)]; return [a, b, a + 1, b, b + 1, a + 1]; });
      const shape = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(position, 3)).setIndex(index);
      shape.computeVertexNormals();
      const mesh = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -z * 4, polygonOffsetUnits: -z * 4 }));
      mesh.receiveShadow = true;
      return mesh;
    };
    holder.add(ribbon(thing.thick + 44, 0xdfe3e8, 0.2), ribbon(thing.thick, 0x0c0d10, 0.4));
    this.world.add(holder);
    return holder;
  }

  clear(items) {
    for (const { holder } of items) {
      holder.removeFromParent();
      holder.traverse((o) => { if (!o.geometry?.userData.kept) o.geometry?.dispose(); o.material?.dispose?.(); });
    }
  }

  // ---- Colours and marks ----------------------------------------------------------------------

  /** much: how much of the new colour. A load has to look like its legend, so then it is all of it. */
  paint(item, color, much = 0.8) {
    Object.assign(item, { color, much });
    item.shape.traverse((o) => {
      if (!o.isMesh) return;
      o.userData.color ??= o.material.color.clone();
      o.material.color.copy(o.userData.color);
      if (color !== null) o.material.color.lerp(new THREE.Color(color), much);
    });
  }

  /** Light up two sides of a joint, and show around which line it turns. */
  showJoint(joint) {
    const sides = joint ? [joint.a, joint.b] : [];
    for (const item of this.items) this.paint(item, item.piece === sides[0] ? palette.accent : item.piece === sides[1] ? SECOND : null);
    this.marked = joint?.at ? joint : null;
    this.marks.clear();
    if (this.marked?.axis && (joint.kind === 'turns' || joint.kind === 'slides')) {
      const long = 0.35 * this.size;
      const axis = new THREE.Vector3(...joint.axis);
      const look = new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false });
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([axis.clone().multiplyScalar(-long), axis.clone().multiplyScalar(long)]), look);
      line.renderOrder = 9;
      this.marks.add(line);
    }
    this.dirty = true;
  }

  // ---- Magnets ----------------------------------------------------------------------------------

  /** see: { arrows, inside } or null. inside: what lies around a sliding magnet becomes like glass. */
  showMagnets(see) {
    this.magnets = see;
    const around = new Set(see?.inside ? this.sim.assembled.joints.filter((j) => j.glides).map((j) => (j.a === j.glides ? j.b : j.a)) : []);
    for (const p of (see?.inside && this.sim.magnets?.circle?.group) || []) if (p.mesh) around.add(p); // the disc of a rotor
    for (const item of this.items) item.shape.traverse((o) => {
      const glass = around.has(item.piece);
      if (o.isMesh && o !== item.stress) Object.assign(o.material, { transparent: glass, opacity: glass ? 0.22 : 1, depthWrite: !glass, needsUpdate: true });
    });
    this.arrows.clear();
    this.most = 0;
    this.dirty = true;
  }

  /** The poles of the coils as colours, and arrows for the forces of this moment. */
  drawMagnets() {
    const { sim: { magnets }, arrows } = this;
    for (const { coil, piece } of magnets.coils) {
      const item = this.items.find((i) => i.piece === piece);
      item.poles ??= this.newPoles(item, piece.card);
      const strong = Math.min(1, Math.abs(coil.amps) / (0.4 * coil.spec.mostAmps));
      item.poles.forEach((pole, top) => {
        pole.material.color.set((coil.amps > 0) === Boolean(top) ? NORTH : SOUTH);
        pole.material.opacity = this.loads ? 0 : 0.9 * strong; // red and blue mean something else on the Load tab
      });
    }
    const wanted = [];
    if (this.magnets.arrows) for (const { thing } of magnets.sliders) {
      if (!thing) continue;
      const own = magnets.coils.map((c) => ({ from: c.coil.at, force: magnets.pushOf(c, thing), color: EACH, thing }));
      wanted.push({ from: thing.at, force: thing.force, color: palette.accent, thing }, ...own);
    }
    if (this.magnets.arrows && magnets.circle) for (const thing of magnets.circle.rotor) { // only what turns it: the rest is held by its bearings
      const { at, joint: { axis } } = magnets.circle;
      const out = new THREE.Vector3(...thing.at.map((v, i) => v - at[i]));
      const round = new THREE.Vector3(...axis).cross(out).normalize();
      wanted.push({ from: thing.at, force: round.multiplyScalar(round.dot(new THREE.Vector3(...thing.force))).toArray(), color: palette.accent, thing, above: out.lengthSq() ? axis.map((v) => v * Math.sign(axis.reduce((s, a, i) => s + a * (thing.at[i] - magnets.coils[0].coil.at[i]), 0) || 1)) : null });
    }
    this.most = Math.max(...wanted.map((w) => Math.hypot(...w.force)), 0.985 * this.most, 1e-9); // the longest arrow is the strongest force lately
    while (arrows.children.length < wanted.length) arrows.add(this.newArrow());
    arrows.children.forEach((arrow, i) => {
      const w = wanted[i];
      const size = w ? Math.hypot(...w.force) : 0;
      const share = size / this.most;
      arrow.visible = share > 0.03;
      if (!arrow.visible) return;
      const { d, length } = sizeOfThing(w.thing);
      // Beside the piece, or it would hide them. The one of a coil starts at the end that looks at it
      const side = new THREE.Vector3().crossVectors(new THREE.Vector3(...w.thing.axis), this.camera.position.clone().sub(this.controls.target)).normalize();
      const at = new THREE.Vector3(...w.thing.at).multiplyScalar(1000);
      if (w.above) at.addScaledVector(new THREE.Vector3(...w.above), 0.5 * length + 0.3 * d); // on the side without coils
      else if (w.color === EACH) {
        const way = Math.sign(w.from.reduce((s, v, k) => s + (v - w.thing.at[k]) * w.thing.axis[k], 0));
        at.addScaledVector(new THREE.Vector3(...w.thing.axis), (way * length) / 2.6).addScaledVector(side, 0.85 * d);
      } else at.addScaledVector(side, -0.9 * d);
      arrow.position.copy(at);
      arrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...w.force).normalize());
      const long = (0.35 + 0.65 * share) * 1.5 * Math.max(d, length);
      arrow.scale.setScalar(long);
      for (const part of arrow.children) part.material.color.set(w.color);
    });
  }

  /** A sleeve around each end of a coil: red where its north side is now, blue where its south side is. */
  newPoles(item, { round, coil }) {
    const length = coil.length;
    return [0, 1].map((top) => {
      const skin = Math.min(0.03, 0.01 * length); // just outside the copper
      const high = length / 2 - 2 * skin;
      const shape = round ? new THREE.CylinderGeometry(round.d / 2 + skin, round.d / 2 + skin, high, 40, 1, true).rotateX(Math.PI / 2).translate(0, 0, length * (top ? 0.75 : 0.25))
        : solidGeometry({ kind: 'prism', outline: rounded(coil.outside + 2 * skin, coil.deep + 2 * coil.build + 2 * skin, coil.corner + coil.build + skin, 6), hole: rounded(coil.outside, coil.deep + 2 * coil.build, coil.corner + coil.build, 6), from: (top ? length / 2 : 0) + skin, length: high });
      const mesh = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ transparent: true, opacity: 0, roughness: 0.55 }));
      mesh.applyMatrix4(matrixOf(item.piece.place));
      item.holder.children[0].add(mesh);
      return mesh;
    });
  }

  newArrow() {
    const look = () => new THREE.MeshBasicMaterial({ depthTest: false, transparent: true });
    const [bar, tip] = [new THREE.CylinderGeometry(0.035, 0.035, 0.7, 12), new THREE.ConeGeometry(0.12, 0.3, 16)].map((g, i) => new THREE.Mesh(g.rotateX(Math.PI / 2).translate(0, 0, i ? 0.85 : 0.35), look()));
    const arrow = new THREE.Group().add(bar, tip);
    for (const part of arrow.children) part.renderOrder = 10;
    return arrow;
  }

  // ---- How hard everything works ------------------------------------------------------------------

  /** colorAt(share of the limit): shows the load on every part. Off: the parts look normal again. */
  showLoad(on, colorAt) {
    this.loads = on ? colorAt : null;
    for (const item of this.items) {
      item.share = null;
      this.showStress(item);
      if (!item.stress) this.paint(item, on ? REST : null, 1);
    }
    this.dirty = true;
  }

  /** The finer triangles of an own part, that get the colours. */
  addStress(piece, { vertices, triangles }) {
    const item = this.items.find((i) => i.piece === piece);
    if (!item || item.stress) return;
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(vertices), 3));
    shape.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((vertices.length / 3) * 2).fill(0), 2));
    shape.setIndex(new THREE.BufferAttribute(Uint32Array.from(triangles), 1));
    item.stress = new THREE.Mesh(shape, stressMaterial(this.strip, { flatShading: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    item.stress.castShadow = true;
    item.shape.add(item.stress);
    this.paint(item, null);
    this.showStress(item);
  }

  showStress({ stress, shape }) {
    if (!stress) return;
    stress.visible = Boolean(this.loads);
    shape.children[0].visible = !stress.visible;
  }

  /** values: for every point the share of the limit. times: makes the colours stronger, to find weak spots. */
  colorStress(piece, values, times = 1) {
    const item = this.items.find((i) => i.piece === piece);
    if (!item?.stress) return;
    const { uv } = item.stress.geometry.attributes;
    for (let n = 0; n < values.length; n++) uv.array[2 * n] = values[n] * times;
    uv.needsUpdate = true;
    item.values = values;
    this.dirty = true;
  }

  /** A real part gets one colour, for the hardest thing it has to do now. */
  tint(id, share) {
    if (!this.loads) return;
    for (const item of this.items) {
      if (item.piece.part.id !== id || (item.share !== null && Math.abs(item.share - share) < 0.015)) continue;
      item.share = share;
      this.paint(item, this.loads(share), 1);
      this.dirty = true;
    }
  }

  /** The share of the limit where a finger touched an own part, or null. */
  shareAt({ item, face }) { return this.loads && item?.values && face ? Math.max(...[face.a, face.b, face.c].map((n) => item.values[n])) : null; }

  /** A frame around one part, so that you find it. id: null for none. */
  pointAt(id) {
    this.frame?.removeFromParent();
    this.frame?.geometry.dispose();
    this.frame = null;
    const mine = this.items.filter((i) => i.piece.part.id === id);
    if (mine.length) {
      const [min, max] = [Math.min, Math.max].map((pick) => [0, 1, 2].map((i) => pick(...mine.map(({ piece }) => piece.box[pick === Math.min ? 'min' : 'max'][i]))));
      const size = max.map((v, i) => v - min[i] + 3);
      this.frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(...size)), this.frameLook ??= themed(new THREE.LineBasicMaterial({ depthTest: false }), 'accent'));
      this.frame.position.set(...max.map((v, i) => (v + min[i]) / 2));
      this.frame.renderOrder = 8;
      mine[0].holder.children[0].add(this.frame);
    }
    this.dirty = true;
  }

  // ---- Every picture --------------------------------------------------------------------------

  get size() {
    const boxes = this.sim.assembled.pieces.map((p) => p.box);
    return Math.max(12, Math.hypot(...[0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.max[i])) - Math.min(...boxes.map((b) => b.min[i])))));
  }

  /** Where the camera looks: the middle of the machine now, on the screen. */
  middle() {
    const { data, model } = this.sim;
    let [mass, x, y, z] = [0, 0, 0, 0];
    for (const b of this.sim.bodies.values()) { const m = model.body_mass[b]; mass += m; x += m * data.xipos[3 * b]; y += m * data.xipos[3 * b + 1]; z += m * data.xipos[3 * b + 2]; }
    return new THREE.Vector3(x, y, z).multiplyScalar(1000 / mass).applyQuaternion(this.world.quaternion);
  }

  look(from = [0.8, -1.25, 0.75]) {
    this.lean();
    this.place();
    const at = this.middle();
    this.seen.copy(at);
    this.controls.target.copy(at);
    const far = (1.25 * this.size) / Math.min(1, this.camera.aspect) / (2 * Math.tan(THREE.MathUtils.degToRad(17.5)));
    this.camera.position.copy(at).addScaledVector(new THREE.Vector3(...from).normalize(), far);
    this.dirty = true;
  }

  lean() { this.world.rotation.set(0, (this.sim.slope * Math.PI) / 180, 0); }

  place() {
    const { xpos, xmat } = this.sim.data;
    for (const { holder, body } of [...this.items, ...this.things]) {
      if (body === undefined) continue; // paint on the floor
      const [p, m] = [3 * body, 9 * body];
      holder.matrix.set(
        xmat[m], xmat[m + 1], xmat[m + 2], 1000 * xpos[p],
        xmat[m + 3], xmat[m + 4], xmat[m + 5], 1000 * xpos[p + 1],
        xmat[m + 6], xmat[m + 7], xmat[m + 8], 1000 * xpos[p + 2],
        0, 0, 0, 1,
      );
      holder.matrixWorldNeedsUpdate = true;
    }
    this.placeSprings();
    this.world.updateMatrixWorld();
  }

  draw() {
    const { sim } = this;
    if (!sim) return;
    this.lean();
    this.place();
    // The camera goes along with the machine
    const at = this.middle();
    const step = at.clone().sub(this.seen);
    if (step.length() > 0.001 && step.length() < 1e5) {
      this.camera.position.add(step);
      this.controls.target.add(step);
      this.view.shift(step);
      this.seen.copy(at);
    }
    const local = at.clone().applyQuaternion(this.world.quaternion.clone().invert());
    const strong = SQUARE * 5;
    this.floor.position.set(Math.round(local.x / strong) * strong, Math.round(local.y / strong) * strong, 0);
    if (this.marked) {
      const b = sim.bodies.get(this.marked.a);
      const { centre } = sim.built.mass.get(this.marked.a);
      this.marks.position.set(...sim.pointOf(b, this.marked.at.map((v, i) => (v - centre[i]) / 1000)).map((v) => v * 1000));
      this.marks.quaternion.setFromRotationMatrix(this.items.find((i) => i.body === b).holder.matrix);
    }
    if (this.magnets) this.drawMagnets();
    const { pull } = sim;
    this.line.visible = Boolean(pull?.goal);
    if (pull?.goal) {
      const from = sim.pointOf(pull.body, pull.point);
      this.line.geometry.setFromPoints([from, pull.goal].map((p) => new THREE.Vector3(...p).multiplyScalar(1000)));
    }
    aimSun(this.sun, at, SUN.clone().applyQuaternion(this.world.quaternion), Math.max(40, 0.75 * this.size));
    this.controls.update();
    seeClose(this.camera, this.controls.target, Math.max(1, this.camera.position.distanceTo(this.controls.target) / 1000));
    this.renderer.render(this.scene, this.camera);
    this.checkSpeed();
    this.dirty = false;
  }

  // ---- Fingers ----------------------------------------------------------------------------------

  rayAt(event) {
    const box = this.canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2), this.camera);
    return ray;
  }

  /** The point that a mouse or finger means, for zooming there, or null. */
  pointUnder(event) {
    const solids = [...this.items, ...this.things].map((i) => i.holder);
    const up = new THREE.Vector3(0, 0, 1).applyQuaternion(this.world.quaternion);
    return pointUnder(this.rayAt(event), solids, new THREE.Plane(up, 0));
  }

  /** What is under the finger: { item, point (mm, on the screen) } or null. */
  hit(event) {
    const all = [...this.items, ...this.things.filter((t) => !t.thing.still)];
    const [found] = this.rayAt(event).intersectObjects(all.map((i) => i.holder)).filter((h) => h.object.isMesh && h.object.visible);
    if (!found) return null;
    let o = found.object;
    while (o && !all.some((i) => i.holder === o)) o = o.parent;
    return { item: all.find((i) => i.holder === o), point: found.point, face: found.face };
  }

  /**
   * A finger on the machine pulls it; next to it, it turns the view. onTap: called with the piece
   * that was tapped, or null. canPull: may the finger pull now?
   */
  listen({ onTap, canPull, onPull }) {
    let down = null;
    this.canvas.addEventListener('pointerdown', (event) => {
      if (down) { this.sim.letGo(); down.plane = null; this.controls.enabled = true; down.many = true; return; } // a second finger: zoom
      const hit = this.hit(event);
      down = { id: event.pointerId, x: event.clientX, y: event.clientY, hit, plane: null };
      if (!hit || !canPull()) return;
      this.controls.enabled = false;
      this.canvas.setPointerCapture(event.pointerId);
      const inside = hit.item.holder.worldToLocal(hit.point.clone()).multiplyScalar(0.001);
      down.point = inside.toArray();
    }, { capture: true });
    this.canvas.addEventListener('pointermove', (event) => {
      if (!down || event.pointerId !== down.id || !down.point || down.many) return;
      if (!down.plane) {
        if (Math.hypot(event.clientX - down.x, event.clientY - down.y) < TAP) return;
        down.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(this.camera.getWorldDirection(new THREE.Vector3()), down.hit.point);
        this.sim.grab(down.hit.item.body, down.point);
        onPull?.();
      }
      // The camera may move along; the finger stays where it is on the screen.
      down.last = event;
      this.follow(down);
    });
    const up = (event) => {
      if (!down || event.pointerId !== down.id) return;
      const tapped = !down.many && Math.hypot(event.clientX - down.x, event.clientY - down.y) < TAP && event.type === 'pointerup';
      this.sim?.letGo();
      this.controls.enabled = true;
      const { hit } = down;
      down = null;
      this.dirty = true;
      if (tapped) onTap(hit?.item.piece ?? null, hit?.item.thing ?? null, hit);
    };
    this.canvas.addEventListener('pointerup', up);
    this.canvas.addEventListener('pointercancel', up);
    this.finger = () => { if (down?.plane && down.last) this.follow(down); };
    this.controls.addEventListener('change', () => { this.dirty = true; });
  }

  follow(down) {
    const goal = this.rayAt(down.last).ray.intersectPlane(down.plane, new THREE.Vector3());
    if (goal) this.sim.moveFinger(this.world.worldToLocal(goal).multiplyScalar(0.001).toArray());
  }
}
