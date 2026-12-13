// Runs the opponent's search off the main thread so animations stay smooth.
import { chooseMove, type Level } from './ai';

export interface AiRequest {
  id: number;
  fen: string;
  level: Level;
}

self.onmessage = (e: MessageEvent<AiRequest>) => {
  const { id, fen, level } = e.data;
  self.postMessage({ id, move: chooseMove(fen, level) });
};
