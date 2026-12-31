// gears.js — the outline of a gear with the tooth shape real gears have (an involute).
//
// WHY not simple triangles: only with this shape does one gear turn the other evenly, and only
// then do printed gears run without jamming. The formulas are in every mechanical handbook.

const PRESSURE = (20 * Math.PI) / 180; // the usual pressure angle
const PLAY = 0.05; // of one tooth's size: room so that printed teeth don't jam

export const pitchDiameter = (teeth, size) => teeth * size;
/** How far apart the middles of two gears must be. */
export const gearDistance = (teethA, teethB, size) => ((teethA + teethB) * size) / 2;

/** Points [x, y] around the gear. size is the "module": the pitch diameter divided by the teeth. */
export function gearOutline(teeth, size) {
  const pitch = (teeth * size) / 2;
  const base = pitch * Math.cos(PRESSURE);
  const tip = pitch + size;
  const root = Math.max(pitch - 1.25 * size, 0.3 * pitch);
  const spread = (r) => { const a = Math.acos(Math.min(1, base / r)); return Math.tan(a) - a; };
  const half = Math.PI / (2 * teeth) - (PLAY * size) / pitch / 2 + spread(pitch); // of a tooth, at the base circle
  const side = [];
  const from = Math.max(base, root);
  for (let i = 0; i <= 3; i++) {
    const r = from + ((tip - from) * i) / 3;
    side.push([r, Math.max(half - spread(r), 0.02 / teeth)]);
  }
  const points = [];
  for (let n = 0; n < teeth; n++) {
    const middle = (2 * Math.PI * n) / teeth;
    const tooth = [...side.map(([r, a]) => [r, middle - a]), ...[...side].reverse().map(([r, a]) => [r, middle + a])];
    const next = middle + Math.PI / teeth;
    points.push(...tooth.map(([r, a]) => [r * Math.cos(a), r * Math.sin(a)]));
    // The bottom between two teeth
    for (const a of [Math.min(middle + half + 0.15 / teeth, next), Math.max(2 * next - middle - half - 0.15 / teeth, next)]) {
      if (root < base) points.push([root * Math.cos(a), root * Math.sin(a)]);
    }
  }
  return points;
}

/**
 * The hole of a ring gear: teeth that point inward. A gap here has the shape of a tooth of a
 * normal gear with as many teeth, a bit wider, so that printed teeth don't jam.
 */
export function ringOutline(teeth, size) {
  const pitch = (teeth * size) / 2;
  const base = pitch * Math.cos(PRESSURE);
  const [tip, root] = [Math.max(pitch - size, base), pitch + 1.25 * size]; // of the ring's own teeth: the tip is inside
  const spread = (r) => { const a = Math.acos(Math.min(1, base / r)); return Math.tan(a) - a; };
  const half = Math.PI / (2 * teeth) + (PLAY * size) / pitch / 2 + spread(pitch);
  const side = [0, 1, 2, 3].map((i) => { const r = tip + ((root - tip) * i) / 3; return [r, half - spread(r)]; });
  const points = [];
  for (let n = 0; n < teeth; n++) {
    const middle = (2 * Math.PI * n) / teeth;
    const gap = [...side.map(([r, a]) => [r, middle - a]), ...[...side].reverse().map(([r, a]) => [r, middle + a])];
    points.push(...gap.map(([r, a]) => [r * Math.cos(a), r * Math.sin(a)]));
  }
  return points;
}

/**
 * How far to turn gear b around its own axis, in degrees, so that its teeth go into the gaps of a.
 * way: angle of the line from the middle of a to that of b, in degrees; turnA, turnB: how both
 * stand now, all seen along the same axis. inside: b turns inside the ring gear a.
 */
export function toothTurn({ teethA, turnA, teethB, turnB = 0, way, inside = false }) {
  const step = 360 / teethB;
  // A gear has a tooth at its angle 0, a ring gear a gap. How far past the middle of a's tooth is the line?
  const past = (((way - turnA) * teethA) / 360) % 1;
  // Outside: b must have a gap there, and turns the other way. Inside, a's gap is where b's tooth goes.
  const wanted = inside ? way - past * step : way + 180 + (past + 0.5) * step;
  const off = (wanted - turnB) % step;
  return off > step / 2 ? off - step : off < -step / 2 ? off + step : off;
}

/** A straight row of teeth. Its pitch line is y = 0; the teeth point up. */
export function rackOutline(teeth, size, back) {
  const step = Math.PI * size;
  const lean = Math.tan(PRESSURE);
  const half = step / 4 - (PLAY * size) / 2;
  const length = teeth * step;
  const points = [[-length / 2, -1.25 * size - back], [length / 2, -1.25 * size - back]];
  for (let n = teeth - 1; n >= 0; n--) {
    const x = -length / 2 + (n + 0.5) * step;
    points.push([x + half + 1.25 * size * lean, -1.25 * size], [x + half - size * lean, size], [x - half + size * lean, size], [x - half - 1.25 * size * lean, -1.25 * size]);
  }
  return points;
}

/** A pulley for the usual toothed belt (GT2, 2 mm between the teeth): round grooves in a drum. */
export function pulleyOutline(teeth) {
  const outside = (teeth * 2) / Math.PI / 2 - 0.254; // the belt's cord runs a little outside the drum
  const groove = 0.6; // half as wide as a tooth of the belt, with room for printing
  const half = groove / outside;
  const points = [];
  for (let n = 0; n < teeth; n++) {
    const middle = (2 * Math.PI * n) / teeth;
    for (const [side, deep] of [[-1, 0], [-0.7, 0.55], [0, 0.8], [0.7, 0.55], [1, 0]]) {
      const [r, a] = [outside - deep, middle + side * half];
      points.push([r * Math.cos(a), r * Math.sin(a)]);
    }
  }
  return points;
}
