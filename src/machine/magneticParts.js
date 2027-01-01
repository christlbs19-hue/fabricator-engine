// magneticParts.js — what of a piece is magnetic, and where: used by the physics and by the facts of a drive.

import { ownMagnetics, steelMagnetics } from '../library/ownMagnet.js';
import { spotOf } from '../library/place.js';
import { MATERIALS, materialOf } from '../parts/materials.js';

const MOST_STEEL = 8; // parts: every one of them answers every other one
const INSIDE = 0.5;   // mm

export const isMagnetic = (piece) => Boolean(piece.card?.coil || piece.card?.magnet || piece.card?.iron || (piece.mesh && piece.part.magnet));

/** [{ spec: for Magnetic, at: its middle in mm, axis, core: is it the iron in a coil? }]. A coil comes before its core. */
export function magneticsOf(piece) {
  if (piece.mesh) return piece.part.magnet ? ownMagnetics(piece.part, fullOf(piece.part)) : piece.steel ? steelMagnetics(piece.part, piece.steel) : [];
  const { coil, magnet, iron, round } = piece.card ?? {};
  const long = round?.length ?? coil?.length;
  const one = (spec, core = false) => ({ spec, at: spotOf(piece.place, [0, 0, long / 2]), axis: piece.place.z, core });
  if (magnet) return [one({ kind: 'magnet', ...magnet })];
  if (iron) return [one({ kind: 'iron', ...iron })];
  if (!coil) return [];
  // The iron in a hole that isn't round counts as a round rod with just as much of it
  const thick = coil.wide ? Math.sqrt((4 / Math.PI) * (coil.wide * coil.deep - (4 - Math.PI) * coil.corner ** 2)) : coil.hole;
  return [{ ...one({ kind: 'coil', ...coil }), across: piece.place.x }, ...(coil.core ? [one({ kind: 'iron', d: thick, length: coil.length, hole: 0 }, true)] : [])];
}

const fullOf = (part) => { const m = materialOf(part); return m === MATERIALS.iron ? undefined : m.iron; };

/**
 * Parts of steel feel the magnets and coils of a machine: piece.steel says at which field they are full.
 * Only if there are any, because that calculation takes time. Gives what you should know about it.
 */
export function findSteel(pieces, materials) {
  const strong = pieces.filter(isMagnetic);
  if (!strong.length) return [];
  const notes = [];
  const steel = pieces.filter((p) => p.mesh && !p.part.magnet && materialOf(p.part, materials).iron).sort((a, b) => b.part.volume - a.part.volume);
  let count = 0;
  for (const p of steel) {
    // It counts as a solid rod. WHY not if something magnetic is in it: a rod in the same place would pull like mad
    const around = strong.some((s) => s.box.min.every((low, i) => Math.min(s.box.max[i], p.box.max[i]) - Math.max(low, p.box.min[i]) > INSIDE));
    if (around) notes.push(`${p.name ?? p.part.name} is ${materialOf(p.part, materials).name}, with a magnet or coil inside it. In reality it changes their field. That is not in this simulation.`);
    else if (count++ < MOST_STEEL) p.steel = materialOf(p.part, materials).iron;
  }
  return notes;
}
