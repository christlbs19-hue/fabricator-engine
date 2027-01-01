// Flat: what lies behind each other covers each other exactly, and a tap lands where the picture says.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { contourOf } from '../src/model/contours.js';
import { FlatCamera } from '../src/render/flatCamera.js';

function camera(flat) {
  const c = new FlatCamera(35, 4 / 3, 0.1, 30000);
  c.target = new THREE.Vector3(5, 0, 10);
  c.position.set(5, -200, 10);
  c.up.set(0, 0, 1);
  c.lookAt(c.target);
  c.flat = flat;
  c.updateProjectionMatrix();
  c.updateMatrixWorld();
  return c;
}
const seen = (c, ...p) => new THREE.Vector3(...p).project(c);

test('flat: depth makes no difference, and the size at the target stays', () => {
  const [eye, half, flat] = [0, 0.5, 1].map(camera);
  assert.ok(seen(eye, 30, -40, 20).x - seen(eye, 30, 40, 20).x > 0.05, 'an eye sees perspective');
  for (const y of [-190, -40, 40, 300]) assert.ok(Math.hypot(seen(flat, 30, y, 20).x - seen(flat, 30, 0, 20).x, seen(flat, 30, y, 20).y - seen(flat, 30, 0, 20).y) < 1e-9);
  for (const c of [half, flat]) assert.ok(Math.abs(seen(c, 30, 0, 20).x - seen(eye, 30, 0, 20).x) < 1e-9, 'no jump');
  assert.ok(seen(flat, 0, -40, 0).z < seen(flat, 0, 40, 0).z, 'what is in front covers what is behind');
});

test('flat: a tap goes straight into the picture, also for what is behind the camera', () => {
  const c = camera(1);
  for (const p of [[30, 40, 20], [-20, -350, 3]]) {
    const at = seen(c, ...p);
    const { ray } = c.ray(at.x, at.y);
    assert.ok(ray.distanceToPoint(new THREE.Vector3(...p)) < 1e-6);
    assert.ok(new THREE.Vector3(...p).sub(ray.origin).dot(ray.direction) > 0);
  }
});

test('outline: a round rod seen from the side gets its left and right', () => {
  const shape = new THREE.CylinderGeometry(10, 10, 30, 32).rotateX(Math.PI / 2);
  const picture = { vertices: shape.attributes.position.array, triangles: shape.index.array };
  const lines = contourOf(picture, [0, -1, 0]);
  const upright = [];
  for (let i = 0; i < lines.length; i += 6) if (Math.abs(lines[i + 2] - lines[i + 5]) > 29) upright.push(lines[i]);
  assert.deepEqual(upright.map(Math.round).sort((a, b) => a - b), [-10, 10]);
});
