// colors.js — the colours of every stress map.

import * as THREE from 'three';

// Dark = relaxed, light = highly stressed. Red only appears above the limit.
export const COLORS = ['#1f3a68', '#2f62b5', '#5b9dff', '#b3d3ff', '#f5f9ff'];
export const OVER = '#ff4d4d';
export const RAMP_PART = 0.8;     // the rest of the picture strip is red

/** One colour of the map. share: of the limit. */
export function colorAt(share) {
  if (share > 1) return new THREE.Color(OVER);
  const at = Math.max(0, share) * (COLORS.length - 1);
  const from = Math.min(Math.floor(at), COLORS.length - 2);
  return new THREE.Color().lerpColors(new THREE.Color(COLORS[from]), new THREE.Color(COLORS[from + 1]), at - from);
}

/** The colours as a strip of 256 pixels. Every spot of the part points at one of them. */
export function colorStrip() {
  const pixels = new Uint8Array(256 * 4);
  const steps = COLORS.map((c) => new THREE.Color(c).convertLinearToSRGB());
  const over = new THREE.Color(OVER).convertLinearToSRGB();
  for (let i = 0; i < 256; i++) {
    const at = Math.min(i / 255 / RAMP_PART, 1) * (steps.length - 1);
    const from = Math.min(Math.floor(at), steps.length - 2);
    // A little later than the limit itself, or exactly the limit would already look pink.
    const color = i / 255 > RAMP_PART + 0.01 ? over : steps[from].clone().lerp(steps[from + 1], at - from);
    pixels.set([color.r * 255, color.g * 255, color.b * 255, 255], 4 * i);
  }
  const strip = new THREE.DataTexture(pixels, 256, 1);
  strip.colorSpace = THREE.SRGBColorSpace;
  strip.magFilter = strip.minFilter = THREE.LinearFilter;
  strip.needsUpdate = true;
  return strip;
}

/** Mostly glowing, only a little shaded, so the colours stay close to the legend's. */
export function stressMaterial(strip, options) {
  return new THREE.MeshStandardMaterial({
    map: strip, color: 0x484848, emissiveMap: strip, emissive: 0xd4d4d4, roughness: 0.9, ...options,
  });
}

/** Paints the legend's two bars. */
export function paintLegend(ramp, over) {
  ramp.style.background = `linear-gradient(to right, ${COLORS.join(', ')})`;
  over.style.background = OVER;
}
