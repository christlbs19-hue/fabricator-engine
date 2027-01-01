// palette.js — the colours of the 3D pictures that go with the theme. They change while you look.

import { onTheme, paletteNow } from '../ui/theme.js';

/** accent, part, behind, strong (arrows: clear on the background), picture, dark */
export const palette = { ...paletteNow() };
const worn = []; // [material, name of its colour]

/** This material gets a colour of the theme, now and after each change. */
export function themed(material, name) {
  material.color.set(palette[name]);
  worn.push([material, name]);
  return material;
}

const after = [];
/** fn(): when the colours have changed. */
export const onPalette = (fn) => { after.push(fn); };

onTheme(() => {
  Object.assign(palette, paletteNow());
  for (const [material, name] of worn) material.color.set(palette[name]);
  for (const tell of after) tell();
});
