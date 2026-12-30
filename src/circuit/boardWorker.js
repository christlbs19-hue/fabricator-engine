// boardWorker.js — makes boards next to the page, so that everything keeps moving meanwhile.
import { autoBoard, trackAgain } from './autoBoard.js';

onmessage = ({ data: { id, circuit, board, amps, screws, variant } }) => {
  const progress = (now) => postMessage({ id, progress: now });
  try {
    const { board: made, result } = board ? trackAgain(circuit, board, { amps, progress }) : autoBoard(circuit, { amps, screws, variant, progress });
    postMessage({ id, board: made, result });
  } catch (error) {
    postMessage({ id, error: error.message });
  }
};
