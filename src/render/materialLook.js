// materialLook.js — what a part looks like: the colour of its material, and if it shines or lets light through.

import { cardOf } from '../parts/materials.js';

const DULL = ['soft', 'wood'];

/** plain: a MeshStandardMaterial to start from. */
export function lookOf(material, plain) {
  const card = cardOf(material);
  const look = plain.clone();
  look.color.set(card.color);
  if (card.shine) Object.assign(look, { metalness: 0.75, roughness: 0.38 });
  else if (card.clear) Object.assign(look, { roughness: 0.15, transparent: true, opacity: 0.35 + 0.5 * card.clear });
  else if (DULL.includes(card.group)) look.roughness = 0.9;
  return look;
}
