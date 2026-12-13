// Which square a move takes a piece from, and the sound a move makes when it
// lands without a capture scene (fx.ts voices the full choreography itself).

import type { Move, Square } from 'chess.js';
import { sfx } from './sfx';

/** The square of the piece a move takes: en passant takes beside the landing square. */
export function victimSquare(move: Move): Square | null {
  if (move.flags.includes('e')) return `${move.to[0]}${move.from[1]}` as Square;
  return move.captured ? move.to : null;
}

/** A tap for a quiet move, a crack for a capture that skipped its scene. */
export function landSound(move: Move) {
  if (move.captured) sfx.crack();
  else sfx.tap();
}
