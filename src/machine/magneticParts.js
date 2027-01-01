// magneticParts.js — what of a piece is magnetic, and where: used by the physics and by the facts of a drive.

import { ownMagnetics } from '../library/ownMagnet.js';
import { spotOf } from '../library/place.js';

export const isMagnetic = (piece) => Boolean(piece.card?.coil || piece.card?.magnet || piece.card?.iron || (piece.mesh && piece.part.magnet));

/** [{ spec: for Magnetic, at: its middle in mm, axis, core: is it the iron in a coil? }]. A coil comes before its core. */
export function magneticsOf(piece) {
  if (piece.mesh) return piece.part.magnet ? ownMagnetics(piece.part) : [];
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
