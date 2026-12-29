// bracketScene.js — draws the bracket with Three.js. Units here are mm, z is up.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import { StressView } from '../stress/stressView.js';

export class BracketScene {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x14171c);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x445066, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(40, -60, 100);
    this.scene.add(sun);

    // One grid square is 10 mm, so you can judge the size by eye.
    const grid = new THREE.GridHelper(200, 20, 0x566170, 0x2e3640);
    grid.rotation.x = Math.PI / 2; // GridHelper is made for y-up
    grid.position.z = -0.1;        // just below the part, or the two would flicker
    // Draw it first, and let everything cover it: a bent part dips below the grid.
    grid.renderOrder = -1;
    grid.material.depthWrite = false;
    this.scene.add(grid);

    this.part = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshStandardMaterial({ color: 0xd98c33, roughness: 0.6 }),
    );
    this.edges = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x3a2408 }),
    );
    this.stress = new StressView();
    this.stress.group.visible = false;
    this.scene.add(this.part, this.edges, this.stress.group);

    this.camera = new THREE.PerspectiveCamera(40, 1, 1, 2000);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(38, -92, 84);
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

  /** Either the exact shape or the stress map. */
  showStress(yes) {
    this.stress.group.visible = yes;
    this.part.visible = this.edges.visible = !yes;
    this.draw();
  }

  /** Calls onTap(raycaster) for a short tap. Dragging turns the view, so that doesn't count. */
  listenForTaps(onTap) {
    let down = null;
    this.canvas.addEventListener('pointerdown', (e) => { down = e.isPrimary ? [e.clientX, e.clientY] : null; });
    this.canvas.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) return;
      const box = this.canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(
        ((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), this.camera);
      onTap(ray);
    });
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
