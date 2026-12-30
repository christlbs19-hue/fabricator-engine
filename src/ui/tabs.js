// tabs.js — shows one part of the panel at a time.

/** Every button with role="tab" names the part it opens in aria-controls. onOpen: called with that name. */
export function setupTabs(list, onOpen = () => {}) {
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const open = (chosen) => {
    for (const tab of tabs) {
      const on = tab === chosen;
      tab.setAttribute('aria-selected', on);
      tab.tabIndex = on ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !on;
    }
    onOpen(chosen.getAttribute('aria-controls'));
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => open(tab));
    tab.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      const next = tabs[(i + step + tabs.length) % tabs.length];
      open(next);
      next.focus();
    });
  });
  open(tabs[0]);
  return { open: (id) => open(tabs.find((tab) => tab.getAttribute('aria-controls') === id)) };
}
