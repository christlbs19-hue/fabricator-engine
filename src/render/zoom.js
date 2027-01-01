// zoom.js — zooming that feels the same everywhere.
//
// WHY: OrbitControls makes every step a share of the distance to its "target", a point that nobody sees. If
// that lies in front of the part, each step gets smaller until nothing happens; if it lies behind, you fly
// through. So before every step the target is put as deep as what is under the mouse or finger. It stays on
// the line of sight, so the picture doesn't change by that.

import * as THREE from 'three';

const WHEEL = 2.7;   // one notch of a mouse wheel makes things 15% bigger; fingers zoom 1 to 1
const SAME = 400;    // ms: notches so close together, without moving the mouse, belong together
const STILL = 6;     // px
const BESIDE = 0.3;  // next to a part, by less than this share of its distance: then you mean that part

/** Where the ray comes closest to a box: { far: along the ray, gap } */
function passing({ origin, direction }, box) {
  const [at, spot] = [new THREE.Vector3(), new THREE.Vector3()];
  let far = Math.max(0, box.getCenter(at).sub(origin).dot(direction));
  for (let n = 0; n < 12; n++) { // back and forth between ray and box: each time a bit closer
    box.clampPoint(spot.copy(origin).addScaledVector(direction, far), at);
    far = Math.max(0, at.clone().sub(origin).dot(direction));
  }
  return { far, gap: spot.copy(origin).addScaledVector(direction, far).distanceTo(at) };
}

/**
 * The point that is meant there, or null. ray: a Raycaster. solids: what can be hit.
 * plane: where things stand, for a place without parts. drawing: something is drawn on that plane now.
 */
export function pointUnder(ray, solids, plane, drawing = false) {
  const hit = ray.intersectObjects(solids, true).find((h) => h.object.isMesh && h.object.visible);
  if (hit) return hit.point;
  const near = solids.map((s) => passing(ray.ray, new THREE.Box3().setFromObject(s))).filter((p) => p.far > 0)
    .sort((a, b) => a.gap / a.far - b.gap / b.far)[0];
  // From below you look through the floor, and mean what stands on it
  const floor = drawing || plane.distanceToPoint(ray.ray.origin) > 0 ? ray.ray.intersectPlane(plane, new THREE.Vector3()) : null;
  const beside = near && ray.ray.at(near.far, new THREE.Vector3());
  if (!floor || !beside || drawing) return floor ?? beside ?? null;
  return near.gap < BESIDE * near.far && near.far < floor.distanceTo(ray.ray.origin) ? beside : floor;
}

/**
 * Zooms to what is under the mouse or fingers, and turns around a pivot.
 * under(event): the point there, see pointUnder(). pivot(): the point to turn around, or null. onTurn(): the view is being turned.
 *
 * WHY turning is special: making the pivot the new target would make the picture jump. Instead it stays where
 * it is on the screen: the controls turn, and then everything is shifted so that it is in the same spot again.
 * If you are so close to a detail that the pivot is out of the picture, it turns around what you point at, or
 * the detail would fly away.
 */
export function steadyView({ camera, controls, canvas, under, pivot, onTurn }) {
  const last = { point: null, at: -Infinity, x: 0, y: 0 };
  let held = null;

  const settle = (event) => {
    const now = event.timeStamp;
    const goesOn = event.type === 'wheel' && last.point && now - last.at < SAME && Math.hypot(event.clientX - last.x, event.clientY - last.y) < STILL;
    camera.updateMatrixWorld();
    if (!goesOn) Object.assign(last, { point: under(event), x: event.clientX, y: event.clientY });
    last.at = now;
    if (!last.point) return;
    const sight = camera.getWorldDirection(new THREE.Vector3());
    const deep = last.point.clone().sub(camera.position).dot(sight);
    if (camera.isFlat) { // it stays as large as it is: the camera goes along with the target
      const step = sight.multiplyScalar(deep - camera.position.distanceTo(controls.target));
      camera.position.add(step);
      controls.target.add(step);
      return;
    }
    if (deep > 0) controls.target.copy(camera.position).addScaledVector(sight, Math.min(controls.maxDistance, Math.max(controls.minDistance, deep)));
  };

  /** Before the controls turn anything: where the pivot is, seen from the camera. */
  const hold = () => {
    camera.updateMatrixWorld();
    const wanted = pivot();
    const seen = wanted && new THREE.Vector3(...wanted).project(camera);
    const outside = !seen || seen.z > 1 || Math.abs(seen.x) > 1 || Math.abs(seen.y) > 1;
    const point = outside ? last.point : new THREE.Vector3(...wanted);
    held = point && { point: point.clone(), seen: camera.worldToLocal(point.clone()) };
  };

  controls.zoomToCursor = true;
  controls.addEventListener('start', hold);
  controls.addEventListener('change', () => {
    if (![0, 3].includes(controls.state)) { held = null; return; } // ROTATE, TOUCH_ROTATE in OrbitControls
    onTurn?.();
    if (!held) { hold(); return; }
    camera.updateMatrixWorld();
    const off = held.point.clone().sub(camera.localToWorld(held.seen.clone()));
    camera.position.add(off);
    controls.target.add(off);
    camera.updateMatrixWorld();
  });
  // "capture": before the controls themselves see it
  canvas.addEventListener('wheel', (event) => { controls.zoomSpeed = WHEEL; settle(event); }, { capture: true, passive: true });
  canvas.addEventListener('pointerdown', (event) => { controls.zoomSpeed = 1; settle(event); }, { capture: true });
  return {
    /** The camera went along with something that moves. */
    shift(step) { held?.point.add(step); last.point?.add(step); },
  };
}
