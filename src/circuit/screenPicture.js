// screenPicture.js — the dots of a small screen as a picture.

const canvas = typeof document === 'undefined' ? null : Object.assign(document.createElement('canvas'), { width: 128, height: 64 });
const [LIGHT, GLASS] = [[196, 232, 255, 255], [10, 14, 20, 255]];
const drawn = new WeakMap(); // image → what it shows, so that a picture is only made once

/** shown: from pico/chips.js, { on, dark, dots }. dots: eight, one above the other, are one byte. */
export function showScreen(card, shown) {
  const image = card.querySelector('image');
  if (!image || drawn.get(image) === (shown ?? null)) return;
  drawn.set(image, shown ?? null);
  if (!shown?.on) { image.removeAttribute('href'); return; }
  const paper = canvas.getContext('2d');
  const picture = paper.createImageData(128, 64);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 128; x++) {
      const lit = Boolean(shown.dots[(y >> 3) * 128 + x] & (1 << (y & 7))) !== Boolean(shown.dark);
      picture.data.set(lit ? LIGHT : GLASS, (y * 128 + x) * 4);
    }
  }
  paper.putImageData(picture, 0, 0);
  image.setAttribute('href', canvas.toDataURL());
}
