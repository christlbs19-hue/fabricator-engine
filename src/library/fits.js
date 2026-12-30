// fits.js — what goes on the shaft of a motor, or into the holes of a part.

import { PARTS, partOf, SIZED_CHOICES } from './catalogue.js';

const TIGHTER = 0.3; // mm: a servo's teeth press themselves into a slightly smaller hole
const WIDER = 0.35;

/** How thick the end of the shaft is that turns, or null if nothing turns. */
export function shaftOf({ moves, shaft, bearing }) {
  if (shaft) return shaft.d;
  if (!moves || moves.slides || moves.free || moves.ball || bearing) return null;
  const rods = moves.solid.filter((s) => s.kind === 'rod');
  return rods.length ? Math.min(...rods.map((s) => s.d)) : null;
}

/** The ids of real parts that go on this one: ready ones first, then gears and pulleys in its size. */
export function fitsOn(card) {
  const d = shaftOf(card);
  const found = [];
  if (d !== null) {
    // The teeth of a servo's shaft only fit its own arms, and those fit nothing else.
    const servo = card.spline ?? card.id.startsWith('servo-');
    found.push(...PARTS.filter((p) => p.puts.some((put) => put.kind === 'axis' && !put.into && (put.name === 'On the servo') === servo)
      && (card.shaft || !p.id.startsWith('bearing'))
      && p.bores.some((b) => b.d >= d - TIGHTER && b.d <= d + WIDER)).map((p) => p.id));
    const hole = Math.round(d * 10) / 10;
    found.push(SIZED_CHOICES.gear.write(20, 1, 6, hole), SIZED_CHOICES.pulley.write(40, 7, hole));
  }
  if (card.screw) found.push(SIZED_CHOICES.nut.write(card.screw.size));
  for (const size of new Set(card.holes.map((h) => h.screw))) {
    if (size >= 2) found.push(SIZED_CHOICES.screw.write(size, size >= 4 ? 16 : 10));
  }
  return found.filter((id) => partOf(id));
}

/** Does putting it down like this usually need room in the part below? */
export const wantsRoom = (card, put) => Boolean(put && put.kind !== 'axis' && (card.holes.length || !/Standing|Flat|side|Lying/.test(put.name)));
