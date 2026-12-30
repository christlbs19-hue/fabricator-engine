// holesTool.js — holes for screws, in one go: where you tap, in the corners or in the middle.
// Same form as the tools in tools.js.

import { SCREWS } from '../library/mechanics.js';
import { flatFrame, fromFrame, toFrame } from './vec.js';

/** Where a screw with a flat, slanted head needs room: the diameter at the surface (ISO 7046). */
const SLANTED = { 2: 4.4, 2.5: 5.5, 3: 6.3, 4: 9.4, 5: 10.4 };
const AIR = 0.5; // mm around a round head that is sunk in
const tidy = (v) => Math.round(v * 1000) / 1000 || 0;

/** Is this spot of a flat face really on material? spot and corners are in the face's own frame. */
export function onFace(face, { vertices, triangles }, spot) {
  const frame = flatFrame(face.centre, face.normal);
  const at = (k) => toFrame(frame, Array.from(vertices.subarray(3 * triangles[k], 3 * triangles[k] + 3)));
  for (let t = face.start; t < face.start + face.count; t += 3) {
    const [a, b, c] = [at(t), at(t + 1), at(t + 2)];
    const side = (p, q) => (q[0] - p[0]) * (spot[1] - p[1]) - (q[1] - p[1]) * (spot[0] - p[0]);
    const sides = [side(a, b), side(b, c), side(c, a)];
    if (sides.every((s) => s >= -1e-6) || sides.every((s) => s <= 1e-6)) return true;
  }
  return false;
}

/**
 * part, face, picture: where. touched: the point of the room that was tapped, or null.
 * snap(): the step in mm. reach: how many mm away a tap still catches on the middle line.
 */
export function holesTool(part, face, picture, touched, snap, reach = 1) {
  const frame = flatFrame(face.centre, face.normal);
  const [w, h] = face.size.map((v) => v / 2); // from the middle to the sides
  const other = (n, spots) => spots.filter((_, i) => i !== n);

  /** On whole steps from the side, or lined up with the middle or another hole if that is close. */
  const settled = (spot, others, reach) => spot.map((v, i) => {
    const half = [w, h][i];
    const lined = [0, ...others.map((o) => o[i])].filter((x) => Math.abs(x - v) <= reach).sort((a, b) => Math.abs(a - v) - Math.abs(b - v))[0];
    if (lined !== undefined) return lined;
    const step = snap();
    return tidy(Math.sign(v || 1) * (half - Math.max(0, Math.round((half - Math.abs(v)) / step) * step)));
  });

  const tool = {
    title: 'Holes',
    part,
    face: face.id,
    hidesChoice: true,
    limit: null,
    active: 0, // the hole whose distances are shown
    values: {
      where: 'taps', size: '3', fit: 'free', head: 'none', through: true, diameter: 5, depth: 10,
      inset: Math.max(1, Math.min(5, Math.floor(Math.min(w, h) / 2))),
      spots: [settled(touched ? toFrame(frame, touched) : [0, 0], [], reach)],
    },
    get note() {
      if (this.head) return this.head.kind === 'sunk' ? 'Sunk: a round head disappears in the part.' : 'Slanted: for a screw with a flat, cone-shaped head.';
      if (this.values.where !== 'taps') return 'Tap a size on the model to change it.';
      return 'Tap the face again for more holes. Tap a hole to take it away, or drag its ring.';
    },
    get choices() {
      const { size } = this.values;
      return [
        { key: 'where', label: 'Where', options: [['taps', 'Where I tap'], ['corners', 'In the corners'], ['middle', 'Middle']] },
        { key: 'size', label: 'For which screw', options: [...Object.keys(SLANTED).sort((a, b) => a - b).map((m) => [m, `M${m}`]), ['own', 'Own']] },
        ...(size === 'own' ? [] : [
          { key: 'fit', label: 'How the screw fits', options: [['free', 'Slides through'], ['bite', 'Screw bites']] },
          { key: 'head', label: 'Room for its head', options: [['none', 'Plain'], ['sunk', 'Sunk'], ['slanted', 'Slanted']] },
        ]),
        { key: 'through', label: 'How deep', options: [[true, 'All the way'], [false, 'Not through']] },
      ];
    },
    get fields() {
      const { where, size, through } = this.values;
      return [
        ...(size === 'own' ? [{ key: 'diameter', label: 'Diameter', min: 0.2, step: 0.5 }] : []),
        ...(through ? [] : [{ key: 'depth', label: 'Depth', min: 0.1 }]),
        ...(where === 'corners' ? [{ key: 'inset', label: 'From the sides', min: 0.1 }] : []),
      ];
    },
    get hole() {
      const { size, fit, diameter } = this.values;
      return size === 'own' ? diameter : SCREWS[size][fit];
    },
    get head() {
      const { size, head } = this.values;
      if (size === 'own' || head === 'none') return null;
      if (head === 'slanted') return { kind: 'slanted', diameter: SLANTED[size] };
      return { kind: 'sunk', diameter: SCREWS[size].head + AIR, depth: SCREWS[size].high + AIR / 2 };
    },
    get spots() {
      const { where, inset, spots } = this.values;
      if (where === 'taps') return spots;
      if (where === 'middle') return [[0, 0]];
      const [x, y] = [w - inset, h - inset];
      if (x <= 0 || y <= 0) return [];
      return [[-x, -y], [x, -y], [x, y], [-x, y]].map((p) => p.map(tidy)).filter((p) => onFace(face, picture, p));
    },
    /** A tap on the same face. reach: how many mm still count as "the same place". */
    useTap(point, reach) {
      const spot = toFrame(frame, point);
      if (this.values.where !== 'taps') Object.assign(this.values, { where: 'taps', spots: [...this.spots] });
      const { spots } = this.values;
      const n = spots.findIndex((s) => Math.hypot(s[0] - spot[0], s[1] - spot[1]) < Math.max(this.hole / 2, reach));
      if (n >= 0 && spots.length > 1) this.values.spots = other(n, spots);
      else if (n < 0) this.values.spots = [...spots, settled(spot, spots, reach / 2)];
      this.active = this.values.spots.length - 1;
    },
    arrows() {
      if (this.head) return this.head.kind === 'sunk' ? 'Sunk: a round head disappears in the part.' : 'Slanted: for a screw with a flat, cone-shaped head.';
      if (this.values.where !== 'taps') return [];
      return this.values.spots.map((_, n) => ({
        slide: true,
        quiet: true,
        normal: frame.normal,
        at: () => fromFrame(frame, this.values.spots[n] ?? [0, 0]),
        value: () => fromFrame(frame, this.values.spots[n]),
        onDrag: (point, reach) => {
          this.active = n;
          const { spots } = this.values;
          return { spots: spots.map((s, i) => (i === n ? settled(toFrame(frame, point), other(n, spots), reach) : s)) };
        },
      }));
    },
    sizes() {
      const { values } = this;
      if (values.where === 'corners') {
        return [{
          label: 'From the sides', min: 0.1, value: () => values.inset, set: (inset) => ({ inset }),
          lines: () => this.spots.flatMap((s) => [0, 1].map((i) => toSide(s, i))),
        }];
      }
      if (values.where === 'middle') return [];
      return [0, 1].map((i) => ({
        label: 'From the side',
        min: 0,
        value: () => tidy([w, h][i] - Math.abs(this.last[i])),
        set: (v) => ({ spots: values.spots.map((s) => (s === this.last ? s.map((x, k) => (k === i ? tidy(Math.sign(x || 1) * ([w, h][i] - v)) : x)) : s)) }),
        lines: () => [toSide(this.last, i)],
      }));
    },
    get last() { return this.values.spots[this.active] ?? this.values.spots.at(-1); },
    step() {
      const { spots, hole, head } = this;
      const { through, depth } = this.values;
      return spots.length ? { type: 'holes', part, face: face.id, spots, diameter: hole, head, depth: through ? null : depth } : null;
    },
  };
  /** From a spot straight to the nearest side. */
  function toSide(spot, i) {
    const end = [...spot];
    end[i] = (spot[i] < 0 ? -1 : 1) * [w, h][i];
    return { from: fromFrame(frame, spot), to: fromFrame(frame, end), out: null };
  }
  return tool;
}
