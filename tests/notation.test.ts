import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { describeMove } from '../src/game/notation';

/** Play the given SAN moves and describe the last one. */
function describeLast(...sans: string[]) {
  const chess = new Chess();
  const moves = sans.map((san) => chess.move(san));
  return describeMove(moves[moves.length - 1]);
}

describe('describeMove', () => {
  it.each([
    [['e4'], 'Pawn to e4'],
    [['Nf3'], 'Knight to f3'],
    [['e4', 'd5', 'exd5'], 'Pawn takes pawn on d5'],
    [['a3', 'e5', 'a4', 'e4', 'd4', 'exd3'], 'Pawn takes pawn on d4 en passant, lands on d3'],
    [['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'O-O'], 'Castles king side'],
    [['e4', 'f5', 'Qh5+'], 'Queen to h5, check'],
    [['f3', 'e5', 'g4', 'Qh4#'], 'Queen to h4, checkmate'],
  ])('%j → %s', (sans, text) => {
    expect(describeLast(...sans)).toBe(text);
  });

  it('names the promotion piece', () => {
    const chess = new Chess('8/P7/8/8/8/8/8/k6K w - - 0 1');
    expect(describeMove(chess.move('a8=N'))).toBe('Pawn to a8, promotes to knight');
  });
});
