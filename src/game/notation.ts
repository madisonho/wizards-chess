// Turns moves into plain English for the status line.

import type { Move, PieceSymbol } from 'chess.js';
import { PIECE_NAMES } from '../assets';

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function pieceName(p: PieceSymbol): string {
  return PIECE_NAMES[p];
}

/** "Knight to f3", "Bishop takes pawn on e5", "Castles king side, check". */
export function describeMove(m: Move): string {
  let text: string;
  if (m.flags.includes('k')) text = 'Castles king side';
  else if (m.flags.includes('q')) text = 'Castles queen side';
  else if (m.flags.includes('e')) {
    // The captured pawn sits beside the destination, so name both squares.
    text = `Pawn takes pawn on ${m.to[0]}${m.from[1]} en passant, lands on ${m.to}`;
  } else {
    text = m.captured
      ? `${cap(pieceName(m.piece))} takes ${pieceName(m.captured)} on ${m.to}`
      : `${cap(pieceName(m.piece))} to ${m.to}`;
    if (m.promotion) text += `, promotes to ${pieceName(m.promotion)}`;
  }
  if (m.san.endsWith('#')) text += ', checkmate';
  else if (m.san.endsWith('+')) text += ', check';
  return text;
}
