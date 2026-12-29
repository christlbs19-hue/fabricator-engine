// bracketScene.js — draws the bracket with Three.js. Units here are mm, z is up.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export class BracketScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b2330);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x445066, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(40, -60, 100);
    this.scene.add(sun);

    // One grid square is 10 mm, so you can judge the size by eye.
    const grid = new THREE.GridHelper(200, 20, 0x5f769a, 0x35435a);
    grid.rotation.x = Math.PI / 2; // GridHelper is made for y-up
    grid.position.z = -0.1;        // just below the part, or the two would flicker
    this.scene.add(grid);

    this.part = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshStandardMaterial({ color: 0xd98c33, roughness: 0.6 }),
    );
    this.edges = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x3a2408 }),
    );
    this.scene.add(this.part, this.edges);

    this.camera = new THREE.PerspectiveCamera(40, 1, 1, 2000);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(50, -120, 110);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.minDistance = 40;
    this.controls.maxDistance = 500;

    // WHY not draw 60 times a second like the leg: nothing here moves by itself,
    // so drawing only after a change saves the battery.
    this.controls.addEventListener('change', () => this.draw());
    new ResizeObserver(() => this.fitToCanvas()).observe(canvas);
  }

  showPart({ vertices, normals, triangles }) {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    shape.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    shape.setIndex(triangles);

    // The graphics chip keeps old shapes until told otherwise.
    this.part.geometry.dispose();
    this.edges.geometry.dispose();
    this.part.geometry = shape;
    this.edges.geometry = new THREE.EdgesGeometry(shape, 30); // only corners sharper than 30°
    this.draw();
  }

  draw() {
    this.renderer.render(this.scene, this.camera);
  }

  /** Handles rotating the tablet or resizing the window. */
  fitToCanvas() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // On a narrow screen, widen the view so the longest bracket still fits.
    this.camera.fov = w < h * 1.2 ? 55 : 40;
    this.camera.updateProjectionMatrix();
    this.draw();
  }
}
