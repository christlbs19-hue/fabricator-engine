// icons.js — all small pictures, drawn for this project on a field of 24 × 24.
// In HTML: <button data-icon="copy">Copy</button>. vite.config.js uses them for the menu too.

export const ICONS = {
  model: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
  circuit: '<path d="M7 8h10v8H7zM10 8V4M14 8V4M10 16v4M14 16v4M3 12h4M17 12h4"/>',
  program: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 4.5l-3 15"/>',
  robot: '<path d="M8 9h8v6H8zM8 10L4 8l-1 5M16 10l4-2 1 5M9.5 15L6 17l-1 3M14.5 15l3.5 2 1 3M11 12h2"/>',
  leg: '<path d="M7 4l9 7-7 9"/><circle cx="7" cy="4" r="2"/><circle cx="16" cy="11" r="2"/><circle cx="9" cy="20" r="2"/>',
  bracket: '<path d="M3 9h18v5H3z"/><circle cx="7" cy="11.5" r="0.6"/><path d="M17 2v5M14.5 5L17 7.5 19.5 5"/>',

  full: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>',
  side: '<path d="M3 5h18v14H3zM14.5 5v14M17 9h1.5M17 12h1.5"/>',
  fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  cylinder: '<path d="M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/>',
  pencil: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>',
  spin: '<path d="M12 2v3M12 8v3M12 14v3M12 20v2M7 6.5C4.5 7.5 3 9 3 11c0 2.8 4 5 9 5s9-2.2 9-5c0-2-1.5-3.5-4-4.5M20.5 5L17 6.5l1.5 3.5"/>',
  path: '<path d="M6.5 18c7 0 3.5-12 10.5-12"/><circle cx="4.5" cy="18" r="2"/><path d="M17 3v6"/>',
  blend: '<path d="M9 4h6l4 14c0 1.7-3.1 3-7 3s-7-1.3-7-3zM5 18c0-1.7 3.1-3 7-3s7 1.3 7 3"/>',
  graph: '<path d="M4 4v16h16M7 15l4-6 4 4 5-7"/>',
  ruler: '<path d="M3 16L16 3l5 5L8 21zM7.5 11.5l2 2M10.5 8.5l2 2M13.5 5.5l2 2"/>',
  strength: '<path d="M3 16c6 4.5 12 4.5 18 0M12 3v10M8 9.5l4 4 4-4"/>',
  hollow: '<path d="M4 5v15h16V5h-4v11H8V5z"/>',
  lid: '<path d="M3 4h18v4H3zM5 11v9h14v-9M12 8v5M9.5 11l2.5 2.5 2.5-2.5"/>',
  inset: '<path d="M4 4h16v16H4zM8.5 8.5h7v7h-7z"/>',
  slope: '<path d="M3 20h18L16 4H8z"/>',
  diameter: '<circle cx="12" cy="12" r="8.5"/><path d="M6 18L18 6"/>',
  hole: '<path d="M3 8l9-4 9 4-9 4zM3 8v7l9 4 9-4V8"/><ellipse class="solid" cx="12" cy="8" rx="3" ry="1.5"/>',
  round: '<path d="M4 20V12a8 8 0 018-8h8"/><path d="M4 8V4h4" opacity="0.5"/>',
  alike: '<path d="M5 5v14M10 5v14M15 5v14M20 5v14"/>',
  fill: '<circle cx="12" cy="12" r="8.5"/><path d="M9 9l6 6M15 9l-6 6"/>',

  theme: '<path d="M12 3a9 9 0 100 18c1.5 0 2-1 1.6-2.2-.5-1.6.5-2.8 2.2-2.8H18a3 3 0 003-3c0-5.5-4-10-9-10z"/><circle class="solid" cx="7.5" cy="11" r="1.4"/><circle class="solid" cx="11" cy="7.3" r="1.4"/><circle class="solid" cx="15.7" cy="8.5" r="1.4"/>',
  shut: '<path d="M2 10c2.5 4 6 6 10 6s7.5-2 10-6M6 15l-2 3M12 16v3.5M18 15l2 3"/>',
  glass: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" stroke-dasharray="3 2.6"/><path class="solid" d="M12 9l2.6 1.5v3L12 15l-2.6-1.5v-3z"/>',
  material: '<circle cx="8" cy="8" r="4.5"/><circle class="solid" cx="16.5" cy="9.5" r="4"/><path d="M6.5 15h7v5.5h-7z"/>',
  magnet: '<path d="M5 4v8a7 7 0 0014 0V4h-4.5v8a2.5 2.5 0 01-5 0V4zM5 8h4.5M14.5 8H19"/>',
  poles: '<rect x="8" y="3" width="8" height="18" rx="1"/><path d="M8 12h8M4 8V5l-2 2M4 5l2 2M20 16v3l-2-2M20 19l2-2"/>',
  gear: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/><path d="M12 2.5V6M12 18v3.5M2.5 12H6M18 12h3.5M5.3 5.3l2.5 2.5M16.2 16.2l2.5 2.5M18.7 5.3l-2.5 2.5M7.8 16.2l-2.5 2.5"/>',
  servo: '<path d="M4 9h13v11H4zM2 12h2M17 12h2M7 9V6.5h6V9M10 6.5V3.5M6 3.5h8"/>',
  tune: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  puton: '<path d="M3 20h18M7 14h10v6H7zM12 3v8M9 8.5l3 3 3-3"/>',
  room: '<path d="M3 8h4v9h10V8h4v13H3zM10 3h4v10h-4z"/>',
  machine: '<circle cx="8" cy="15" r="5"/><circle cx="8" cy="15" r="1.4"/><path d="M8 10l8-6 4 4-7 7M18 3.5l2.5 2.5"/>',

  move: '<path d="M12 3v18M3 12h18M9.5 5.5L12 3l2.5 2.5M9.5 18.5L12 21l2.5-2.5M5.5 9.5L3 12l2.5 2.5M18.5 9.5L21 12l-2.5 2.5"/>',
  size: '<path d="M6 6h12v12H6z"/><path class="solid" d="M4 4h4v4H4zM16 4h4v4h-4zM4 16h4v4H4zM16 16h4v4h-4z"/>',
  copy: '<path d="M9 9h11v11H9zM6 15H4V4h11v2"/>',
  turn: '<path d="M20 11a8 8 0 10-2 6M20 4.5V11h-6.5"/>',
  mirror: '<path d="M12 3v3M12 9v2.5M12 14.5V17M12 20v1.5M9 7L3 17h6zM15 7l6 10h-6z"/>',
  repeat: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>',
  bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
  join: '<path d="M4 4h11v5h5v11H9v-5H4z"/>',
  attach: '<circle cx="6" cy="18" r="3"/><circle cx="18" cy="6" r="3"/><path d="M8.2 15.8l7.6-7.6"/>',
  detach: '<circle cx="6" cy="18" r="3"/><circle cx="18" cy="6" r="3"/><path d="M8.2 15.8l2-2M13.8 10.2l2-2"/>',
  cut: '<path d="M4 4h11v5H9v6H4z"/><path d="M18 9h2v2M20 14v3M20 20h-3M14 20h-2" opacity="0.6"/>',
  overlap: '<path class="solid" d="M9 9h6v6H9z"/><path d="M4 4h11v11H4zM9 9h11v11H9z"/>',
  split: '<path d="M4 6h5v12H4zM15 6h5v12h-5zM12 3v18"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.5"/>',

  save: '<path d="M12 3v12M7 10.5l5 5 5-5M4 20h16"/>',
  open: '<path d="M3 19V5h6l2 3h10v11z"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  power: '<path d="M12 3v9M7 6.5a8 8 0 1010 0"/>',
  play: '<path class="solid" d="M7 4l13 8-13 8z"/>',
  stop: '<path class="solid" d="M6 6h12v12H6z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  again: '<path d="M4 12a8 8 0 108-8c-3 0-5.5 1.5-7 4M4 3v5.5h5.5"/>',
  up: '<path d="M12 20V5M5 12l7-7 7 7"/>',
  tidy: '<path d="M4 6h9M4 12h16M4 18h6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3"/>',
  several: '<path d="M4 4h9v9H4zM17 13v8M13 17h8"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
};

export const svgOf = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

/** Put the pictures in the buttons of this page. */
export function putIcons(root = document) {
  for (const place of root.querySelectorAll('[data-icon]')) {
    place.insertAdjacentHTML('afterbegin', svgOf(place.dataset.icon));
    place.removeAttribute('data-icon');
  }
}
