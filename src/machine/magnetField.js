// magnetField.js — the magnetic field of coils and round magnets, from exact formulas. SI units.
//
// Around it, a round magnet looks exactly like a coil of the same size without thickness: a current
// that runs around its side. And such a coil is two ends: a coil that starts at one place and never
// stops, minus one that starts where the first should end. So everything here comes down to the
// field of ONE such end. The formula is that of N. Derby and S. Olbert, "Cylindrical magnets and
// ideal solenoids", American Journal of Physics 78, 229 (2010); it needs a complete elliptic
// integral, found with R. Bulirsch's method (1965): a few square roots, and it is exact.

export const MU0 = 4e-7 * Math.PI;
const EXACT = 1e-4; // the error is about the square of this

/**
 * The field of one end with radius a, at "out" from its axis and "along" beyond it, for a current of
 * 1 A for each metre of length. Writes [outwards, along] into "to", in A/m.
 */
export function endField(a, out, along, to) {
  const sum = a + out;
  const gap = a - out;
  const far = Math.sqrt(along * along + sum * sum);
  let k = Math.sqrt(along * along + gap * gap) / far;
  if (k < 1e-4) k = 1e-4; // on the edge itself the field has no end
  let turn = gap / sum;
  if (Math.abs(turn) < 1e-7) turn = out < a ? 1e-7 : -1e-7; // just inside or just outside: never both
  // Both integrals in one go: they share the row of means (em, k)
  let [em, kk] = [1, k];
  // outwards: p = 1, c = 1, s = −1
  let [p1, c1, s1] = [1, 1, -1];
  let f = c1; c1 += s1 / p1; let g = k / p1; s1 = 2 * (s1 + f * g); p1 += g;
  // along: p = turn², c = 1, s = turn
  let [p2, c2, s2] = [Math.abs(turn), 1, turn / Math.abs(turn)];
  f = c2; c2 += s2 / p2; g = k / p2; s2 = 2 * (s2 + f * g); p2 += g;
  let last = em;
  em += k;
  while (Math.abs(last - k) > last * EXACT) {
    k = 2 * Math.sqrt(kk);
    kk = k * em;
    f = c1; c1 += s1 / p1; g = kk / p1; s1 = 2 * (s1 + f * g); p1 += g;
    f = c2; c2 += s2 / p2; g = kk / p2; s2 = 2 * (s2 + f * g); p2 += g;
    last = em;
    em += k;
  }
  to[0] = ((a / far) * 0.5 * (s1 + c1 * em)) / (em * (em + p1));
  to[1] = ((a / sum) * (along / far) * 0.5 * (s2 + c2 * em)) / (em * (em + p2));
}

/** The two complete elliptic integrals K and E of m = k², from means that meet after a few rounds. */
function elliptic(m, to) {
  let [a, b, c, two, sum] = [1, Math.sqrt(1 - m), Math.sqrt(m), 1, m / 2];
  while (c > EXACT * a) {
    c = (a - b) / 2;
    const next = Math.sqrt(a * b);
    a = (a + b) / 2;
    b = next;
    sum += two * c * c;
    two *= 2;
  }
  to[0] = Math.PI / (2 * a);
  to[1] = to[0] * (1 - sum);
}
const KE = [0, 0];

/** The field of a ring with radius a that carries a magnetic charge of 1 A·m. Writes [outwards, along], in A/m. */
export function ringField(a, out, along, to) {
  const far = (a + out) ** 2 + along * along;
  const near = Math.max(1e-12 * far, (a - out) ** 2 + along * along);
  elliptic(Math.min(1 - 1e-12, (4 * a * out) / far), KE);
  const size = 1 / (2 * Math.PI * Math.PI * Math.sqrt(far));
  to[1] = (size * along * KE[1]) / near;
  to[0] = out < 1e-9 * a ? 0 : (size * (KE[0] - ((a * a - out * out + along * along) / near) * KE[1])) / (2 * out);
}

/** The potential of such a ring, in A. thick: its own thickness, for a point on the ring itself. */
export function ringPotential(a, out, along, thick) {
  if (out === a && Math.abs(along) < 1e-12) return (Math.log((16 * a) / thick) + 1) / (4 * Math.PI * Math.PI * a);
  const far = (a + out) ** 2 + along * along;
  elliptic((4 * a * out) / far, KE);
  return KE[0] / (2 * Math.PI * Math.PI * Math.sqrt(far));
}
