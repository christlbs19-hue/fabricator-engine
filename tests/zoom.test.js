// Every notch of the wheel must come closer by the same share, wherever the controls think their middle is.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { pointUnder, steadyView } from '../src/render/zoom.js';

const FLOOR = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const block = (size, at) => { const m = new THREE.Mesh(new THREE.BoxGeometry(...size)); m.position.set(...at); m.updateMatrixWorld(); return m; };

/** Like the canvas of a browser: who listens with "capture" hears it first. Node doesn't do that. */
class Canvas extends EventTarget {
  heard = [];
  addEventListener(type, call, options) { this.heard.push({ type, call, first: Boolean(options?.capture) }); }
  removeEventListener(type, call) { this.heard = this.heard.filter((h) => h.type !== type || h.call !== call); }
  dispatchEvent(event) { for (const { call } of this.heard.filter((h) => h.type === event.type).sort((a, b) => b.first - a.first)) call(event); return true; }
}

function view(solids, target) {
  const canvas = Object.assign(new Canvas(), { style: {}, clientWidth: 800, clientHeight: 600, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }), getRootNode: () => canvas, ownerDocument: new EventTarget() });
  const camera = new THREE.PerspectiveCamera(35, 800 / 600, 0.1, 30000);
  camera.up.set(0, 0, 1);
  camera.position.set(100, -150, 100);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { minDistance: 0.2, maxDistance: 20000 });
  controls.target.set(...target);
  controls.update();
  const ray = new THREE.Raycaster();
  const under = ({ clientX, clientY }) => { camera.updateMatrixWorld(); ray.setFromCamera(new THREE.Vector2(clientX / 400 - 1, 1 - clientY / 300), camera); return pointUnder(ray, solids, FLOOR); };
  steadyView({ camera, controls, canvas, under, pivot: () => null });
  const wheel = (x, y, deltaY) => canvas.dispatchEvent(Object.assign(new Event('wheel', { cancelable: true }), { clientX: x, clientY: y, deltaY, deltaMode: 0, ctrlKey: false }));
  return { camera, under, wheel };
}

test('zoom: the same share with every notch, in front of, on and behind the old middle', () => {
  for (const target of [[0, 0, 10], [50, -75, 55], [-100, 150, -80]]) for (const [x, y] of [[400, 300], [415, 290]]) {
    const { camera, under, wheel } = view([block([60, 60, 20], [0, 0, 10])], target);
    const point = under({ clientX: x, clientY: y });
    let far = camera.position.distanceTo(point);
    const spot = point.clone().project(camera);
    for (let n = 0; n < 40; n++) {
      wheel(x, y, -100);
      const now = camera.position.distanceTo(point);
      assert.ok(Math.abs(now / far - 0.871) < 0.005, `${target}, notch ${n}: ${now / far}`);
      far = now;
    }
    assert.ok(far < 1, `so close: ${far} mm`);
    camera.updateMatrixWorld();
    assert.ok(point.clone().project(camera).sub(spot).setZ(0).length() < 0.01, 'it stays under the mouse');
  }
});

test('zoom: beside a part it goes as deep as the part, far from it to the floor, from below to the part', () => {
  const part = block([20, 20, 20], [0, 0, 10]);
  const from = (origin, to) => pointUnder(new THREE.Raycaster(new THREE.Vector3(...origin), new THREE.Vector3(...to).sub(new THREE.Vector3(...origin)).normalize()), [part], FLOOR);
  assert.ok(Math.abs(from([0, -200, 20], [0, 0, 22]).y) < 12);
  assert.ok(Math.abs(from([0, -200, 100], [150, 0, 0]).z) < 1e-6);
  assert.ok(from([0, -100, -60], [14, 0, 5]).z > -5);
});
