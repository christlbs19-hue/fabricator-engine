// pattern.js — where the copies of a pattern go: in a row, a grid or a circle.
// The first place is always where the original is.

const MOST = 100;

export class PatternError extends Error {}

function checked(...counts) {
  if (!counts.every((n) => Number.isInteger(n) && n >= 1)) throw new PatternError('How many? Use whole numbers from 1.');
  if (counts.reduce((a, b) => a * b) > MOST) throw new PatternError(`That is more than ${MOST} copies. Use fewer.`);
}

const range = (n) => Array.from({ length: n }, (_, i) => i);

/**
 * For drawings. Returns [{ move: [across, up], angle }].
 * repeat: { kind: 'row', count, apart, direction }
 *       | { kind: 'grid', across, up, apartAcross, apartUp }
 *       | { kind: 'circle', count, x, y }   a full circle around x, y
 */
export function flatPlaces(repeat, [x, y]) {
  if (repeat.kind === 'row') {
    checked(repeat.count);
    const a = (repeat.direction * Math.PI) / 180;
    return range(repeat.count).map((i) => ({ move: [i * repeat.apart * Math.cos(a), i * repeat.apart * Math.sin(a)], angle: 0 }));
  }
  if (repeat.kind === 'grid') {
    checked(repeat.across, repeat.up);
    return range(repeat.up).flatMap((j) => range(repeat.across).map((i) => ({ move: [i * repeat.apartAcross, j * repeat.apartUp], angle: 0 })));
  }
  checked(repeat.count);
  const [dx, dy] = [x - repeat.x, y - repeat.y];
  if (Math.hypot(dx, dy) < 0.01) throw new PatternError('The shape is in the middle of the circle. Move the shape, or the middle.');
  return range(repeat.count).map((i) => {
    const angle = (360 * i) / repeat.count;
    const [c, s] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
    return { move: [dx * c - dy * s - dx, dx * s + dy * c - dy], angle };
  });
}

/**
 * For whole parts. Returns [{ move: [x, y, z] } or { angle }], without the original.
 * pattern: { kind: 'row', axis, count, apart } | { kind: 'grid', countX, countY, apartX, apartY }
 *        | { kind: 'circle', axis, count, centre }
 */
export function partPlaces(pattern) {
  const { kind, axis, count, apart } = pattern;
  if (kind === 'grid') {
    const { countX, countY, apartX, apartY } = pattern;
    checked(countX, countY);
    return range(countY).flatMap((j) => range(countX).map((i) => ({ move: [i * apartX, j * apartY, 0], odd: (i + j) % 2 === 1 }))).slice(1);
  }
  checked(count);
  if (kind === 'row') return range(count).slice(1).map((i) => ({ move: ['x', 'y', 'z'].map((a) => (a === axis ? i * apart : 0)), odd: i % 2 === 1 }));
  return range(count).slice(1).map((i) => ({ angle: (360 * i) / count, odd: i % 2 === 1 }));
}
