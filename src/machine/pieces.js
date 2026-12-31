// pieces.js — a machine, cut into the things that can move on their own.
//
// The Model page hands over its parts (see record.js). An own part is one piece. A real part can
// be two: a servo has a body (the still half) and a shaft (the moving half); a gripper has three.
//
// Lengths in mm, at the place where the Model page left them.

import { partOf } from '../library/catalogue.js';
import { spotOf, wayOf } from '../library/place.js';
import { limitsOf } from '../library/solids.js';
import { unit } from '../model/vec.js';

/** The space that solids fill, where the part stands now. */
export function boxAt(solids, place) {
  const [min, max] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const solid of solids) {
    const l = limitsOf(solid);
    for (let k = 0; k < 8; k++) {
      const p = spotOf(place, [0, 1, 2].map((i) => ((k >> i) & 1 ? l.max[i] : l.min[i])));
      p.forEach((v, i) => { min[i] = Math.min(min[i], v); max[i] = Math.max(max[i], v); });
    }
  }
  return { min, max };
}

/** Half: 'still', 'moves' or 'twin' (the other jaw). key: names the piece, for example "3 moves". */
export const keyOf = (id, half = 'still') => (half === 'still' ? String(id) : `${id} ${half}`);

export function piecesOf(record) {
  return record.parts.flatMap((part) => {
    if (!part.real) {
      const { vertices, triangles, faces, min, max } = part;
      return [{ key: keyOf(part.id), part, half: 'still', name: part.name, mesh: { vertices, triangles }, faces, box: { min, max } }];
    }
    const card = partOf(part.real);
    const make = (half, solids) => ({ key: keyOf(part.id, half), part, card, half, name: part.name, solids, place: part.place, box: boxAt(solids, part.place) });
    return [make('still', card.solid),
      ...(card.moves ? [make('moves', card.moves.solid)] : []),
      ...(card.moves?.twin ? [make('twin', card.moves.twin)] : [])];
  });
}

/** Round things that can sit in a hole: { at, axis, d, from, to } — from and to along the axis. */
export function pinsOf(piece) {
  if (piece.mesh) return piece.faces.filter((f) => f.kind === 'round' && !f.hole).map(alongAxis);
  if (piece.card.round) return [{ at: piece.place.at, axis: piece.place.z, d: piece.card.round.d, from: 0, to: piece.card.round.length }];
  if (isBearing(piece.card) && piece.half === 'moves') return []; // the ring of a bearing goes around things
  if (piece.card.spring) return []; // it only holds on to what lies against its ends
  const rods = piece.solids.filter((s) => s.kind === 'rod' && (piece.half === 'moves' || piece.card.shaft || piece.card.screw || isBearing(piece.card)));
  return rods.map((s) => {
    const axis = wayOf(piece.place, unit(s.axis));
    return { at: spotOf(piece.place, s.from), axis, d: s.d, from: 0, to: s.length };
  });
}

/** Holes that something round can sit in. */
export function holesOf(piece) {
  if (piece.mesh) return piece.faces.filter((f) => f.kind === 'round' && f.hole).map(alongAxis);
  const inner = piece.card.moves?.free; // of a bearing it is the inner ring that holds the shaft
  if (inner ? piece.half !== 'moves' : piece.half !== 'still') return [];
  return (piece.card.bores ?? []).map(({ at, dir, d, length }) => ({ at: spotOf(piece.place, at), axis: wayOf(piece.place, dir).map((v) => -v), d, from: 0, to: length }));
}

/** Something with an outer ring to press in, and an inner one for a shaft. */
export const isBearing = (card) => Boolean(card?.bearing || card?.oneway);

/** What a moving half is called: "Micro servo SG90 (shaft)". */
export function halfName(piece) {
  if (piece.half === 'still') return '';
  const { moves } = piece.card;
  return moves.ball ? ' (ball)' : isBearing(piece.card) ? ' (inner ring)' : moves.twin ? ' (jaw)' : moves.spring ? ' (top)' : moves.slides ? ' (rod)' : ' (shaft)';
}

const alongAxis = ({ base, axis, diameter, height }) => ({ at: base, axis, d: diameter, from: 0, to: height });
