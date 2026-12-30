// largest.js — finds the largest size that fits, so a message can say more than "too big".
//
// WHY trying and not calculating: what fits depends on everything around an edge or face.
// The engine can only tell by doing it. Halving the gap each time needs about ten tries.

const STEP = 0.1;       // mm: finer than this doesn't help anyone
const PATIENCE = 2000;  // ms: on a big part a good answer now beats the best one later

/**
 * least: the smallest size worth trying. tooBig: a size that doesn't fit.
 * fits(size): try it. Returns { size, exact }, or null if not even the smallest fits.
 * exact is false if time ran out: then size fits, but a larger one may fit too.
 */
export function largestThatFits(least, tooBig, fits, now = () => performance.now()) {
  const inMm = (n) => Math.round(n * STEP * 10) / 10;
  let good = Math.round(least / STEP);
  let bad = Math.ceil(tooBig / STEP - 1e-6);
  if (bad <= good || !fits(inMm(good))) return null;
  const end = now() + PATIENCE;
  while (bad - good > 1 && now() < end) {
    const middle = Math.floor((good + bad) / 2);
    if (fits(inMm(middle))) good = middle;
    else bad = middle;
  }
  return { size: inMm(good), exact: bad - good <= 1 };
}
