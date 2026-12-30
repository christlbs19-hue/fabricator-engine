// align.js — while you drag a part, it catches on places that line up with other parts:
// side to side, middle to middle, or side against side.

const middle = (box, i) => (box.min[i] + box.max[i]) / 2;
const places = (box, i) => [box.min[i], middle(box, i), box.max[i]];

/**
 * box: the part before moving. moved: how far, [x, y, z]. axes: which of these may still change.
 * others: boxes of the other parts. reach: mm that still catch.
 * Returns { at: { axis: how far }, lines }: only the axes that line up, and pairs of points that show it.
 */
export function align(box, moved, axes, others, reach) {
  const better = [...moved];
  const at = {};
  const found = [];
  for (const i of axes) {
    let best = null;
    for (const other of others) {
      for (const [k, from] of places(box, i).entries()) {
        for (const [n, to] of places(other, i).entries()) {
          if ((k === 1) !== (n === 1)) continue; // a middle only fits a middle
          const off = to - (from + moved[i]);
          if (Math.abs(off) <= reach && (!best || Math.abs(off) < Math.abs(best.off) - 1e-9)) best = { off, to, other };
        }
      }
    }
    if (!best) continue;
    at[i] = better[i] = Math.round((moved[i] + best.off) * 1e4) / 1e4;
    found.push({ i, ...best });
  }
  const lines = found.flatMap(({ i, to, other }) => {
    const mine = [0, 1, 2].map((k) => (k === i ? to : middle(box, k) + better[k]));
    return [mine, [0, 1, 2].map((k) => (k === i ? to : middle(other, k)))];
  });
  return { at, lines };
}
