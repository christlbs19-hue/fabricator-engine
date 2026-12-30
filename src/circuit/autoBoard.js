// autoBoard.js — makes a whole board: places, tracks and a check. If it doesn't fit, a larger one.

import { check, listParts, makeBoard } from './board.js';
import { route } from './router.js';

/** Returns { board, list, result: { problems, open, failed, narrow } }. */
export function autoBoard(circuit, { amps, screws = true, variant = 0, progress } = {}) {
  const list = listParts(circuit, amps);
  if (!list.parts.length) return null;
  let best = null;
  // First a tight board, then more and more room. Each size gets a few different starts.
  const plans = [1, 1.15, 1.35, 1.6, 2, 2.6].flatMap((room) => [1, 2, 3].map((seed) => ({ room, seed: seed + variant * 10 })));
  let tries = 0;
  for (const [i, { room, seed }] of plans.entries()) {
    progress?.({ step: `Finding places${i ? `, try ${i + 1}` : ''}`, part: 0 });
    const board = makeBoard(list, { room, seed, screws });
    if (board.crowded && i < plans.length - 1) continue;
    const outcome = route(board, list, { progress: (part) => progress?.({ step: `Drawing tracks${i ? `, try ${i + 1}` : ''}`, part }) });
    const result = { ...check(board, list), ...outcome };
    const score = result.open.length * 10 + result.problems.length;
    if (!best || score < best.score) best = { board, list, result, score };
    if (!score || ++tries >= 6) break;
  }
  return best;
}

/** New tracks for parts that you moved yourself. */
export function trackAgain(circuit, board, { amps, progress } = {}) {
  const list = listParts(circuit, amps);
  const outcome = route(board, list, { progress: (part) => progress?.({ step: 'Drawing tracks', part }) });
  return { board, list, result: { ...check(board, list), ...outcome } };
}
