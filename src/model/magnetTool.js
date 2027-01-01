// magnetTool.js — turns your own shapes into magnets or iron, or back into plastic.
// What that means for the physics is in library/ownMagnet.js.

import { flatWay } from '../library/ownMagnet.js';
import { GRADES } from '../library/magnetics.js';
import { add, dot, length, sub } from './vec.js';

const WAYS = [['up', 'Up', [0, 0, 1]], ['down', 'Down', [0, 0, -1]], ['left', 'Left', [-1, 0, 0]], ['right', 'Right', [1, 0, 0]], ['front', 'Front', [0, -1, 0]], ['back', 'Back', [0, 1, 0]]];
const NOTES = {
  magnet: 'Red is north, blue is south. You buy it in this size: a strong magnet can’t be printed, and it breaks when you drill it.',
  iron: 'Every magnet and every coil pulls it. Nothing pushes it away.',
  plastic: 'A normal part again. “Material” says what it is made of.',
};

/**
 * The way from a magnet to a coil that looks at it, or null: there its north side belongs. coils: [{ at: its middle,
 * axis, across: how wide it is }]. A magnet can only be pulled and pushed along that line.
 */
export function wayToCoil({ min, max }, coils) {
  const middle = min.map((v, i) => (v + max[i]) / 2);
  let best = null;
  for (const { at, axis, across } of coils) {
    const from = sub(at, middle);
    const along = dot(from, axis);
    const far = length(from);
    if (length(add(from, axis, -along)) > across / 2 || (best && best.far <= far)) continue;
    best = { far, way: axis.map((v) => (along < 0 ? -v : v)) };
  }
  return best?.way ?? null;
}

/** parts: ids. pictures: what describe() gave for each of them. */
export function magnetTool(parts, pictures, coils = []) {
  const [first] = pictures;
  const now = first.magnet ?? null;
  const way = now?.way ?? wayToCoil(first, coils) ?? flatWay(first);
  const straight = WAYS.find(([, , w]) => dot(w, way) > 0.999);
  const ways = [...WAYS, ...(straight ? [] : [['own', 'As it lies', way], ['other', 'Other way', way.map((v) => -v)]])];
  return {
    title: 'Magnet or iron',
    get note() { return NOTES[this.values.kind]; },
    values: { kind: now?.kind ?? 'magnet', side: straight?.[0] ?? 'own', grade: now?.grade ?? 42 },
    choices: [{ key: 'kind', label: 'What it is', options: [['magnet', 'Magnet'], ['iron', 'Iron'], ['plastic', 'Neither']] }],
    get fields() {
      if (this.values.kind !== 'magnet') return [];
      return [
        { key: 'side', label: 'North side looks', options: ways.map(([id, name]) => [id, name]) },
        { key: 'grade', label: 'Strength', options: Object.keys(GRADES).map((g) => [Number(g), `N${g}`]) },
      ];
    },
    step() {
      const { kind, side, grade } = this.values;
      if (kind === 'plastic') return pictures.some((p) => p.magnet) ? { type: 'magnet', parts, magnet: null } : null;
      const magnet = { kind, grade, way: ways.find(([id]) => id === side)[2] };
      const same = pictures.every(({ magnet: m }) => m && m.kind === kind && (kind === 'iron' || (m.grade === grade && dot(m.way, magnet.way) > 0.9999)));
      return same ? null : { type: 'magnet', parts, magnet };
    },
  };
}
