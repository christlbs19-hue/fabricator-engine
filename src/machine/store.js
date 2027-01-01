// store.js — what the Machine page remembers on this device: the settings that belong to a machine.

const NAME = 'fabricator-machine';
/**
 * joins: { contact: { kind, along? } }, noBelts: { belt: true }, materials: { part: name }, from before parts had their own. floor: see parts/touch.js.
 * circuit: the name of a circuit of the Circuit page, or null. links: { its part: part of the machine }.
 * tip: what to try with a machine that came with the page, until it is read.
 * byHand: the sliders drive, not the circuit. finger: how strong yours is in N, 0 is gentle.
 * measured: versions of a magnet drive to compare (benchPanel.js).
 * rhythm: when the coils of a magnet drive are on (rhythm.js). slow: 'follow', 10 or 1, how slowly time goes there.
 */
const empty = () => ({ joins: {}, noBelts: {}, stand: 'auto', materials: {}, things: [], slope: 0, grip: 1, floor: 'wood', circuit: null, links: {}, rhythm: null, slow: 'follow', measured: [], byHand: false, finger: 0 });

export function loadSettings() {
  try {
    return { ...empty(), ...JSON.parse(localStorage.getItem(NAME) ?? '{}') };
  } catch {
    return empty();
  }
}

export function saveSettings(settings) {
  try { localStorage.setItem(NAME, JSON.stringify(settings)); } catch { /* private window: then it is only for now */ }
}
