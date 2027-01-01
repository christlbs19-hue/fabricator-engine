// studio.js — light, background and floor: the same "photo studio" for all 3D pictures.

import * as THREE from 'three';
import { mix } from '../ui/themes.js';
import { onPalette, palette } from './palette.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * A floor with a grid that fades out into the background, and that catches shadows.
 * WHY our own drawing program (shader) for the lines: they stay thin and sharp at every distance.
 * It lies flat for z-up; robots turn it.
 */
export class Floor extends THREE.Group {
  /** square: size of one small square. strong: every how many squares a brighter line. */
  constructor({ square, reach, strong = 5 }) {
    super();
    const look = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { square: { value: square }, reach: { value: reach }, strong: { value: strong }, strength: { value: 1 }, ink: { value: new THREE.Color() } },
      vertexShader: `
        uniform float reach;
        varying vec2 place;
        void main() {
          place = position.xy * reach;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(place, 0.0, 1.0);
        }`,
      fragmentShader: `
        uniform float square, reach, strong, strength;
        uniform vec3 ink;
        varying vec2 place;
        float lines(vec2 p) {
          vec2 wide = fwidth(p);
          vec2 near = abs(fract(p - 0.5) - 0.5) / wide;
          // Far away the squares become smaller than a pixel: then no lines, or they would flicker
          return (1.0 - min(min(near.x, near.y), 1.0)) * (1.0 - smoothstep(0.25, 0.6, max(wide.x, wide.y)));
        }
        void main() {
          float thin = lines(place / square);
          float thick = lines(place / square / strong);
          float fade = 1.0 - smoothstep(0.25, 1.0, length(place) / reach);
          vec3 color = ink * mix(0.84, 1.0, thick);
          gl_FragColor = vec4(color, fade * max(0.03, max(thin * 0.13, thick * 0.30)) * strength);
        }`,
    });
    this.look = look;
    const paint = () => look.uniforms.ink.value.setRGB(...(palette.dark ? [0.80, 0.87, 0.95] : [0.16, 0.22, 0.30]));
    paint();
    onPalette(paint);
    this.grid = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), look);
    this.grid.renderOrder = -2; // drawn first and covered by everything, so it never flickers
    this.grid.frustumCulled = false;
    this.shade = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShadowMaterial({ opacity: 0.42, depthWrite: false }));
    this.shade.receiveShadow = true;
    this.shade.renderOrder = -1;
    this.shade.scale.setScalar(reach);
    this.add(this.grid, this.shade);
  }

  /** Put it on another flat place, over everything: while you draw there. */
  layOn(origin, directions) {
    this.quaternion.setFromRotationMatrix(directions);
    this.position.set(...origin);
    this.look.depthTest = false;
    this.look.uniforms.strength.value = 1.8;
    this.grid.renderOrder = 5;
    this.shade.visible = false;
  }

  /** Back to being the floor. */
  layDown() {
    this.quaternion.identity();
    this.position.set(0, 0, 0);
    this.look.depthTest = true;
    this.look.uniforms.strength.value = 1;
    this.grid.renderOrder = -2;
    this.shade.visible = true;
  }

  setReach(reach) {
    this.look.uniforms.reach.value = reach;
    this.shade.scale.setScalar(reach);
  }
}

/** Light and background. Returns the sun, whose shadow has to be aimed with aimSun(). */
export function lightStudio(scene, renderer, { up = 'z' } = {}) {
  renderer.toneMapping = THREE.NoToneMapping; // the colours of a stress map must stay what the legend says
  scene.background = backdrop();
  onPalette(() => { scene.background.dispose(); scene.background = backdrop(); });
  const maker = new THREE.PMREMGenerator(renderer);
  scene.environment = maker.fromScene(new RoomEnvironment(), 0.04).texture; // soft light from all sides
  scene.environmentIntensity = 0.36;
  if (up === 'z') scene.environmentRotation.x = Math.PI / 2;
  maker.dispose();
  const sky = new THREE.HemisphereLight(0xffffff, 0x3a4456, 0.75);
  sky.position.set(0, up === 'y' ? 1 : 0, up === 'z' ? 1 : 0);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 5;
  sun.shadow.intensity = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  scene.add(sky, sun, sun.target);
  return sun;
}

/** Let the sun shine on this place, from this direction. radius: how large the thing is. */
export function aimSun(sun, target, direction, radius) {
  sun.target.position.copy(target);
  sun.position.copy(target).addScaledVector(direction, radius * 4);
  const eye = sun.shadow.camera;
  Object.assign(eye, { left: -radius, right: radius, top: radius, bottom: -radius, near: radius, far: radius * 8 });
  eye.updateProjectionMatrix();
}

/**
 * For pictures that move all the time: no shadow if the device can't keep up with it.
 * A smooth picture helps you more than a nice one.
 */
export function shadowIfFast(sun, slow = 30 /* ms per picture */) {
  let last = 0;
  let count = 0;
  let total = 0;
  return () => {
    if (!sun.castShadow) return;
    const now = performance.now();
    const gap = now - last;
    last = now;
    if (gap > 250) return; // the page was in the background, or is still starting
    total += gap;
    if (++count < 90) return;
    if (total / count > slow) sun.castShadow = false;
    count = total = 0;
  };
}

/** All shapes in a group throw a shadow, except see-through and helper ones. */
export const throwShadows = (group) => group.traverse((o) => { if (o.isMesh && !o.material.transparent && o.material.isMeshStandardMaterial) o.castShadow = true; });

/** A little lighter behind the middle. Usually dark blue-grey. */
function backdrop() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const pen = canvas.getContext('2d');
  const glow = pen.createRadialGradient(128, 110, 0, 128, 110, 200);
  const { picture: middle, usual, dark } = palette;
  const stops = usual ? ['#29313c', '#1a1f27', '#11141a'] : [mix(middle, '#ffffff', dark ? 0.09 : 0.35), middle, mix(middle, '#000000', dark ? 0.3 : 0.08)];
  [0, 0.55, 1].forEach((at, i) => glow.addColorStop(at, stops[i]));
  pen.fillStyle = glow;
  pen.fillRect(0, 0, 256, 256);
  const picture = new THREE.CanvasTexture(canvas);
  picture.colorSpace = THREE.SRGBColorSpace;
  return picture;
}

/**
 * Lets the camera see things right in front of it when it is close to something tiny. WHY not always: with a
 * big range between the nearest and the farthest it can't tell two faces apart that lie close together.
 */
export function seeClose(camera, target, most = 1) {
  const near = Math.max(0.02, Math.min(most, camera.position.distanceTo(target) / 40));
  if (Math.abs(near / camera.near - 1) < 0.2) return;
  camera.near = near;
  camera.updateProjectionMatrix();
}
