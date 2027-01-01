// themes.js — the looks of the whole program. A theme is five colours and how round corners are. Everything else
// is worked out from those, and made lighter or darker until you can read it: any colours you like still work.

export const USUAL = { id: 'workshop', name: 'Workshop', panel: '#1a1e24', text: '#eceff3', accent: '#f0913a', picture: '#1a1f27', part: '#a9b3c1', round: 6 };
export const THEMES = [
  USUAL,
  { id: 'daylight', name: 'Daylight', panel: '#fbfcfd', text: '#1b2128', accent: '#e0701c', picture: '#dde5ee', part: '#9eabbb', round: 6 },
  { id: 'paper', name: 'Paper', panel: '#f6f1e7', text: '#33291d', accent: '#b3541e', picture: '#e7dfd0', part: '#a59c8c', round: 10 },
  { id: 'midnight', name: 'Midnight', panel: '#111a2e', text: '#e6edfb', accent: '#4da3ff', picture: '#16223d', part: '#a9b8d6', round: 8 },
  { id: 'graphite', name: 'Graphite', panel: '#1c1c1e', text: '#f2f2f3', accent: '#34c77b', picture: '#242426', part: '#b4b4b8', round: 4 },
  { id: 'forest', name: 'Forest', panel: '#15211b', text: '#e6f0e8', accent: '#9bd65a', picture: '#1d2d25', part: '#aebfb0', round: 8 },
  { id: 'grape', name: 'Grape', panel: '#201a2e', text: '#efeaf8', accent: '#c58bff', picture: '#2a2240', part: '#b6adc9', round: 12 },
  { id: 'blueprint', name: 'Blueprint', panel: '#0c2a4d', text: '#e8f2ff', accent: '#ffd24a', picture: '#0f3561', part: '#b8cfe8', round: 2 },
  { id: 'contrast', name: 'High contrast', panel: '#000000', text: '#ffffff', accent: '#ffd400', picture: '#101010', part: '#d0d0d0', round: 4 },
];
export const COLORS = [['panel', 'Panels'], ['text', 'Text'], ['accent', 'Highlight'], ['picture', '3D background'], ['part', 'Your parts']];

// ---- Colours ------------------------------------------------------------------------------------

const split = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const together = (rgb) => `#${rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`;
/** share of b in a. */
export const mix = (a, b, share) => { const [p, q] = [split(a), split(b)]; return together(p.map((v, i) => v + (q[i] - v) * share)); };
const light = (hex) => split(hex).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
/** From 1 (the same) to 21. Normal text needs 4.5 (WCAG). */
export const contrast = (a, b) => { const [p, q] = [light(a), light(b)].sort((x, y) => y - x); return (p + 0.05) / (q + 0.05); };
export const isDark = (hex) => contrast(hex, '#ffffff') > contrast(hex, '#000000');
const clearest = (on) => (isDark(on) ? '#ffffff' : '#000000');

/** The same colour, as much lighter or darker as it takes to read it on all of these. */
export function readable(color, on, least = 4.5) {
  const backs = [on].flat();
  const worst = (c) => Math.min(...backs.map((b) => contrast(c, b)));
  const goal = worst('#ffffff') > worst('#000000') ? '#ffffff' : '#000000';
  for (let share = 0; share < 1; share += 0.04) { const c = mix(color, goal, share); if (worst(c) >= least) return c; }
  return goal;
}

// ---- From five colours to all of them --------------------------------------------------------------

const hex = (v, or) => (/^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : or);

/** Whatever was stored, a theme comes out of it. */
export const cleanTheme = (t) => ({
  id: String(t?.id ?? USUAL.id).slice(0, 40), name: String(t?.name ?? 'My theme').slice(0, 30) || 'My theme',
  ...Object.fromEntries(COLORS.map(([key]) => [key, hex(t?.[key], USUAL[key])])),
  round: Math.min(16, Math.max(0, Number(t?.round ?? 6) || 0)),
});

const TEXT = 5.5; // contrast of text

/** What lies on a panel, and what it lies on. */
const around = (panel, dark) => ({
  raised: mix(panel, dark ? '#ffffff' : '#000000', dark ? 0.06 : 0.075), pressed: mix(panel, dark ? '#ffffff' : '#000000', dark ? 0.14 : 0.15),
  sunken: mix(panel, '#000000', dark ? 0.38 : 0.035), bg: mix(panel, '#000000', dark ? 0.22 : 0.055),
});

/** On a colour halfway between dark and light nothing can be read, not even black or white. Then it moves away from there. */
function panelFor(panel, dark) {
  for (let share = 0; ; share += 0.03) {
    const c = mix(panel, dark ? '#000000' : '#ffffff', Math.min(1, share));
    if (share >= 1 || Math.min(...Object.values(around(c, dark)).map((p) => contrast(p, dark ? '#ffffff' : '#000000'))) >= TEXT + 0.1) return c;
  }
}

/** What goes into the page's style, or {} for the usual look: that is written in style.css. */
export function varsOf(theme) {
  const { accent, round } = theme;
  const same = COLORS.every(([key]) => theme[key] === USUAL[key]);
  if (same) return round === USUAL.round ? {} : { '--round': `${round}px` };
  const dark = isDark(theme.panel);
  const panel = panelFor(theme.panel, dark);
  const { raised, pressed, sunken, bg } = around(panel, dark);
  const all = [panel, raised, pressed, sunken, bg];
  const towards = (share) => mix(panel, dark ? '#ffffff' : '#000000', share);
  const text = readable(theme.text, all, TEXT);
  const see = (color, least) => readable(color, all, least);
  const warm = mix(panel, accent, 0.09);
  return {
    '--bg': bg, '--surface': panel, '--raised': raised, '--pressed': pressed, '--line': towards(dark ? 0.12 : 0.16), '--sunken': sunken,
    '--text': text, '--muted': see(mix(text, panel, 0.38), 4.5), '--accent': see(accent, 3.2), '--on-accent': clearest(see(accent, 3.2)),
    '--data': see('#5b9dff', 3.2), '--good': see('#5fd39a', 3.2), '--careful': see('#f0c552', 4), '--bad': see('#ff7a7a', 4),
    '--edge': mix(panel, see('#5b9dff', 3.2), 0.5), '--label': mix(panel, '#5b9dff', 0.1), '--warm': warm, '--warm-line': mix(panel, accent, 0.38), '--icon': mix(text, panel, 0.2),
    '--ink': mix(text, panel, 0.06), '--chip': raised, '--chip-line': mix(text, panel, 0.45), '--lamp': see('#ffd98a', 4),
    '--py-comment': readable('#8592a3', sunken), '--py-string': readable('#9fd18b', sunken), '--py-keyword': readable('#f2a65e', sunken), '--py-number': readable('#8fbcff', sunken),
    '--round': `${round}px`,
  };
}

/** The colours of the 3D pictures, see render/palette.js. */
export function paletteOf(theme) {
  const dark = isDark(theme.picture);
  return {
    accent: theme.accent, part: theme.part, behind: dark ? mix(theme.part, '#1b212a', 0.65) : mix(theme.part, theme.picture, 0.55),
    picture: theme.picture, dark, strong: dark ? '#ffffff' : '#1b2128', usual: theme.picture === USUAL.picture,
  };
}
