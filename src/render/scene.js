// scene.js — draws the robot with Three.js. It only READS the physics.
//
// WHY build the shapes from the MuJoCo model: what you see is then exactly what
// the physics collides with. Change a length in parts.js and the picture follows.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Floor, aimSun, lightStudio, shadowIfFast, throwShadows } from './studio.js';

const MOTOR_OK = 0x3b82f6;
const MOTOR_AT_LIMIT = 0xef4444;
export const GRID_SQUARE = 0.05; // m. The floor slides along in whole squares, so it looks endless
const SUN = new THREE.Vector3(0.45, 1, 0.55).normalize();

export class LegScene {
  constructor(canvas, mujoco, sim) {
    this.canvas = canvas;
    this.sim = sim;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    // WHY cap at 2: tablets report 2-3 pixels per point; above 2 costs speed
    // and you can't see the difference.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.scene = new THREE.Scene();
    this.sun = lightStudio(this.scene, this.renderer, { up: 'y' });
    this.keepPace = shadowIfFast(this.sun);

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.01, 10);
    this.camera.position.set(0.22, 0.27, 0.52);
    this.controls = new OrbitControls(this.camera, canvas); // 1 finger orbits, 2 fingers zoom
    this.controls.target.set(0, 0.1, 0);
    this.controls.minDistance = 0.2;
    this.controls.maxDistance = 2;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02; // don't go under the floor
    this.followX = 0;

    // MuJoCo says "z is up", Three.js says "y is up". Put everything from
    // MuJoCo in one group and turn the whole group, once.
    this.world = new THREE.Group();
    this.world.rotation.x = -Math.PI / 2;
    this.scene.add(this.world);

    this.floor = this.buildFloor();
    this.scene.add(this.floor);

    this.geomMeshes = this.buildGeoms(mujoco);
    this.motorMeshes = this.buildMotors();
  }

  /** One grid square is 5 cm, so you can judge distance. */
  buildFloor() {
    const floor = new Floor({ square: GRID_SQUARE, reach: 2.6, strong: 4 });
    floor.rotation.x = -Math.PI / 2; // lay it flat
    return floor;
  }

  buildGeoms(mujoco) {
    const { model } = this.sim;
    const G = mujoco.mjtGeom;
    const meshes = [];
    for (let i = 0; i < model.ngeom; i++) {
      const [a, b, c] = model.geom_size.slice(3 * i, 3 * i + 3);
      const type = model.geom_type[i];
      let shape;
      if (type === G.mjGEOM_BOX.value) shape = new THREE.BoxGeometry(2 * a, 2 * b, 2 * c);
      else if (type === G.mjGEOM_SPHERE.value) shape = new THREE.SphereGeometry(a, 24, 16);
      else if (type === G.mjGEOM_CAPSULE.value) {
        // MuJoCo capsules point along z, Three.js ones along y.
        shape = new THREE.CapsuleGeometry(a, 2 * b, 8, 16).rotateX(Math.PI / 2);
      } else continue; // the floor is drawn by buildFloor() instead

      const [r, g, bl] = model.geom_rgba.slice(4 * i, 4 * i + 3);
      const color = new THREE.Color().setRGB(r, g, bl, THREE.SRGBColorSpace);
      const mesh = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
      mesh.matrixAutoUpdate = false; // we write the matrix ourselves every frame
      this.world.add(mesh);
      meshes.push({ index: i, mesh });
    }
    return meshes;
  }

  /** Discs at the joints. Decoration only: they turn red at the torque limit. */
  buildMotors() {
    const make = (bodyIndex) => {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.013, 0.013, 0.034, 24), // its axis is y, like our joints
        new THREE.MeshStandardMaterial({ color: MOTOR_OK, roughness: 0.4 }),
      );
      this.world.add(mesh);
      return { mesh, bodyIndex };
    };
    // Each joint sits at the origin of the link it moves.
    return { hip: make(this.sim.ids.thigh), knee: make(this.sim.ids.shin) };
  }

  /** Copy positions from the physics, then draw one frame. */
  draw(state) {
    const { geom_xpos: pos, geom_xmat: rot, xpos } = this.sim.data;
    for (const { index: i, mesh } of this.geomMeshes) {
      const p = 3 * i;
      const m = 9 * i;
      mesh.matrix.set(
        rot[m], rot[m + 1], rot[m + 2], pos[p],
        rot[m + 3], rot[m + 4], rot[m + 5], pos[p + 1],
        rot[m + 6], rot[m + 7], rot[m + 8], pos[p + 2],
        0, 0, 0, 1,
      );
    }
    for (const joint of ['hip', 'knee']) {
      const { mesh, bodyIndex: b } = this.motorMeshes[joint];
      mesh.position.set(xpos[3 * b], xpos[3 * b + 1], xpos[3 * b + 2]);
      mesh.material.color.setHex(state[joint].atLimit ? MOTOR_AT_LIMIT : MOTOR_OK);
    }

    // Slide the camera along with the body so it can't leave the screen.
    const dx = state.bodyX - this.followX;
    this.followX = state.bodyX;
    this.camera.position.x += dx;
    this.controls.target.x += dx;
    this.floor.position.x = Math.round(state.bodyX / GRID_SQUARE) * GRID_SQUARE;
    this.show(0.3);
  }

  /** The last steps of every picture. size: about how large the robot is, in m. */
  show(size) {
    if (!this.shadowsSet) { throwShadows(this.world); this.shadowsSet = true; }
    this.keepPace();
    aimSun(this.sun, this.controls.target, SUN, size);
    this.fitToCanvas();
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  /** Handles rotating the tablet or resizing the window. */
  fitToCanvas() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
