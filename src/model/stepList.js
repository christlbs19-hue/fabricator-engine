// stepList.js — every step you did, newest first. Tap one to go back to how it was right after it, or forward again.

const make = (tag, more = {}) => Object.assign(document.createElement(tag), { type: 'button', ...more });

/** before, after: names of the steps that can be undone and redone, both oldest first. onGo(by): −2 is two steps back. */
export function showSteps(host, { before, after }, onGo) {
  const row = (text, by) => {
    const b = make('button', { textContent: text, onclick: () => { if (by) onGo(by); } });
    if (by > 0) b.classList.add('later');
    if (!by) { b.setAttribute('aria-current', 'step'); b.append(Object.assign(document.createElement('small'), { textContent: 'Now' })); }
    return b;
  };
  const steps = ['How it was before', ...before, ...after];
  host.replaceChildren(...steps.map((name, i) => row(name, i - before.length)).reverse());
}
