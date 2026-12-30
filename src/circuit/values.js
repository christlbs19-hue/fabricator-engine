// values.js — writes and reads values the way electronics people do: 4.7 kΩ, 100 nF, 20 mA.

const STEPS = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];
const LETTER = { G: 1e9, M: 1e6, k: 1e3, K: 1e3, R: 1, m: 1e-3, u: 1e-6, µ: 1e-6, μ: 1e-6, n: 1e-9, p: 1e-12 };

/** 4700, 'Ω' → "4.7 kΩ". digits: how many that matter. */
export function write(value, unit = '', digits = 3) {
  if (!Number.isFinite(value)) return `– ${unit}`;
  const size = Math.abs(value);
  // 999.7 would become "1000 m", so round first
  const rounded = size === 0 ? 0 : Number(size.toPrecision(digits));
  const [step, letter] = STEPS.find(([s]) => rounded >= s) ?? (rounded === 0 ? [1, ''] : STEPS.at(-1));
  const number = Number((rounded / step).toPrecision(digits));
  return `${value < 0 && number ? '−' : ''}${number} ${letter}${unit}`.trimEnd();
}

/** "4.7k", "4k7", "100 nF", "0,1u" → a number, or null. */
export function read(text) {
  const plain = String(text).trim().replace(',', '.').replace(/\s+/g, '').replace(/(Ω|ohms?|F|H|V|A|Hz|W)$/i, '');
  const inside = plain.match(/^(\d+)([GMkKRmuµμnp])(\d+)$/); // 4k7 means 4.7 k
  if (inside) return Number(`${inside[1]}.${inside[3]}`) * LETTER[inside[2]];
  const usual = plain.match(/^(-?\d*\.?\d+(?:e-?\d+)?)([GMkKRmuµμnp]?)$/);
  if (!usual) return null;
  return Number(usual[1]) * (LETTER[usual[2]] ?? 1);
}

// Shops sell these steps (the "E12 series"), so + and − go along them.
const SOLD = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];

/** The next value that is for sale. way: 1 up, -1 down. */
export function nextSold(value, way) {
  const tens = Math.floor(Math.log10(value) + 1e-9);
  const all = [tens - 1, tens, tens + 1].flatMap((t) => SOLD.map((s) => Number((s * 10 ** t).toPrecision(2))));
  return way > 0 ? all.find((v) => v > value * 1.001) : all.findLast((v) => v < value * 0.999);
}

export const isSold = (value) => {
  const tens = Math.floor(Math.log10(value) + 1e-9);
  return SOLD.some((s) => Math.abs(s * 10 ** tens - value) < value * 1e-3);
};
