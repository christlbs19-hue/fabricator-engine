// steady.js — live numbers that you can read: they don't flicker.
//
// WHY: a walking robot pushes and rests about twice a second. The value of one single moment is
// then a different number each time you look, and tells you little.

/** Remembers the last "count" values. */
export class Recent {
  constructor(count = 10) {
    this.count = count;
    this.list = [];
    this.top = null; // name of the winner that is shown now
  }

  add(value, name) {
    this.list.push({ value, name });
    if (this.list.length > this.count) this.list.shift();
    return this;
  }

  average() {
    return this.list.reduce((sum, { value }) => sum + value, 0) / (this.list.length || 1);
  }

  /** { value, name }. If two are about as high, the name stays the one it was. */
  highest() {
    const best = this.list.reduce((a, b) => (b.value > a.value ? b : a), this.list[0] ?? { value: 0, name: '' });
    const same = this.list.some((x) => x.name === this.top && x.value >= 0.93 * best.value);
    if (!same) this.top = best.name;
    return { value: best.value, name: this.top };
  }
}

/**
 * Decides when a shown number may change: not for less than most of its last digit,
 * and not again within "rest" ms.
 */
export function steadyNumber(digits, rest = 450) {
  let shown = null;
  let since = -Infinity;
  const step = 10 ** -digits;
  return (value, now = performance.now()) => {
    if (shown === null || (Math.abs(value - shown) > 0.75 * step && now - since >= rest)) {
      shown = Math.round(value / step) * step + 0; // "+ 0" turns a silly "-0" into "0"
      since = now;
    }
    return shown.toFixed(digits);
  };
}

const numbers = new Map();

/** Write a steady number into the page. Its box never gets narrower, so its neighbours stay put. */
export function writeSteady(id, value, digits, unit = '') {
  const place = document.getElementById(id);
  const key = `${id} ${digits}`;
  if (!numbers.has(key)) numbers.set(key, steadyNumber(digits));
  const text = `${numbers.get(key)(value)}${unit}`;
  if (place.textContent === text) return;
  place.textContent = text;
  const wide = Math.max(Number(place.dataset.wide ?? 0), text.length);
  place.dataset.wide = wide;
  place.style.minWidth = `${wide}ch`;
}
