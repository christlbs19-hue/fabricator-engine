// holdButtons.js — buttons that count as pressed for as long as you hold them.

/** names: ids of the buttons. onChange gets a Set of the names held right now. */
export function setupHoldButtons(names, onChange) {
  const held = new Set();
  for (const name of names) {
    const button = document.getElementById(name);
    const press = () => {
      held.add(name);
      button.classList.add('held');
      onChange(held);
    };
    const release = () => {
      if (!held.delete(name)) return;
      button.classList.remove('held');
      onChange(held);
    };
    button.addEventListener('pointerdown', (e) => {
      button.setPointerCapture(e.pointerId); // still held if the finger drifts off the button
      press();
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
      button.addEventListener(event, release);
    }
    // Keyboard: hold Enter or Space on the button.
    button.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') press(); });
    button.addEventListener('keyup', release);
    button.addEventListener('contextmenu', (e) => e.preventDefault()); // long press opens a menu on Android
    // Leaving the page must not leave the robot walking.
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', release);
  }
  return held;
}
