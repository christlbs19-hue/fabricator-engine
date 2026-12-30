// store.js — what the Machine page remembers on this device: the settings that belong to a machine.

const NAME = 'fabricator-machine';
/** joins: { contact: { kind, along? } }, noBelts: { belt: true }, materials: { part: name }. */
const empty = () => ({ joins: {}, noBelts: {}, stand: 'auto', materials: {}, things: [], slope: 0, grip: 1 });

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
