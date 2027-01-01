// toothContact.js — teeth that really push each other, tooth by tooth.
//
// Teeth that fit run as an exact sum (couplings.js). But some can't: teeth of different sizes, a gear that
// nothing holds, a rack that also swings. WHY not leave those out: then one part would glide through the other,
// and you would never find out why. So each tooth gets a shape of its own here. It runs as badly as a real one.

import { gearOutline, rackOutline } from '../library/gears.js';
import { spotOf } from '../library/place.js';

const MOST = 4000; // pairs of teeth: more would make the picture stutter
const RUBS = 0.15; // as in couplings.js

/** One list of points for each tooth, in the room. */
function teethOf({ card, place }) {
  const { teeth, size, width } = card.gear ?? card.rack;
  const flat = card.gear ? gearOutline(teeth, size) : rackOutline(teeth, size, 0).slice(2);
  const each = flat.length / teeth;
  return Array.from({ length: teeth }, (_, n) => {
    // Of a gear also the points at the foot of the tooth before it, so that the tooth stands on something
    const points = flat.slice(n * each, (n + 1) * each);
    const inner = card.gear ? points.slice(0, 8).filter((_p, i) => i === 0 || i === 7).map(([x, y]) => [0.8 * x, 0.8 * y]) : [];
    return [...points.slice(0, card.gear ? 8 : 4), ...inner].flatMap(([x, y]) => [0, width].map((z) => spotOf(place, [x, y, z])));
  });
}

const canTouch = ({ card }) => Boolean(card?.gear || card?.rack);

/**
 * pairs: [{ a, b }], pieces with teeth whose movement no sum passes on. Returns { shapes: Map(piece → lists of points),
 * pairs: [[piece, number, piece, number]] }: which tooth may push which.
 */
export function realTeeth(pairs) {
  const shapes = new Map();
  const found = [];
  for (const { a, b } of pairs) {
    if (!canTouch(a) || !canTouch(b)) continue;
    const [one, two] = [a, b].map((p) => (p.card.gear ?? p.card.rack).teeth);
    if (one * two > MOST) continue;
    for (const p of [a, b]) if (!shapes.has(p)) shapes.set(p, teethOf(p));
    for (let i = 0; i < one; i++) for (let k = 0; k < two; k++) found.push([a, i, b, k]);
  }
  return { shapes, pairs: found };
}

export const toothText = (geoms, step) => `<pair geom1="${geoms[0]}" geom2="${geoms[1]}" condim="3" friction="${RUBS} ${RUBS} 0.001 0.0001 0.0001" solref="${Math.max(0.001, 4 * step)} 1" solimp="0.95 0.99 0.0001"/>`;
