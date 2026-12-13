// Owns the rules (chess.js), whose turn it is, and the opponent. The UI only
// ever talks to this class, and listens to its events.

import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Level } from './ai';
import { AiClient } from './aiClient';

export type Opponent = 'wizard' | 'friend';

export interface GameSettings {
  opponent: Opponent;
  humanSide: Color;
  level: Level;
}

export type Outcome =
  | { over: false }
  | { over: true; winner: Color | null; reason: 'checkmate' | 'stalemate' | 'repetition' | 'insufficient material' | 'fifty-move rule' | 'resignation' };

export type GameEvent =
  | { type: 'move'; move: Move; by: 'human' | 'wizard' }
  | { type: 'sync' } // position changed without a single animatable move (undo, new game)
  | { type: 'thinking'; on: boolean }
  | { type: 'over'; outcome: Outcome & { over: true } };

const MIN_THINK_MS = 650; // keeps the wizard from replying unnaturally fast

export class Game {
  readonly chess = new Chess();
  private ai = new AiClient();
  private listeners = new Set<(e: GameEvent) => void>();
  private generation = 0; // bumps on undo/new game so late AI replies are ignored
  private resigned: Color | null = null;
  thinking = false;

  constructor(public settings: GameSettings) {}

  on(fn: (e: GameEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: GameEvent) {
    for (const fn of this.listeners) fn(e);
  }

  get turn(): Color {
    return this.chess.turn();
  }

  /** True when the person at the screen may move right now. */
  canHumanMove(): boolean {
    if (this.outcome().over || this.thinking) return false;
    return this.settings.opponent === 'friend' || this.turn === this.settings.humanSide;
  }

  legalMoves(from?: Square): Move[] {
    return from ? this.chess.moves({ square: from, verbose: true }) : this.chess.moves({ verbose: true });
  }

  lastMove(): Move | undefined {
    const h = this.chess.history({ verbose: true });
    return h[h.length - 1];
  }

  outcome(): Outcome {
    const c = this.chess;
    if (this.resigned) return { over: true, winner: this.resigned === 'w' ? 'b' : 'w', reason: 'resignation' };
    if (c.isCheckmate()) return { over: true, winner: c.turn() === 'w' ? 'b' : 'w', reason: 'checkmate' };
    if (c.isStalemate()) return { over: true, winner: null, reason: 'stalemate' };
    if (c.isThreefoldRepetition()) return { over: true, winner: null, reason: 'repetition' };
    if (c.isInsufficientMaterial()) return { over: true, winner: null, reason: 'insufficient material' };
    if (c.isDraw()) return { over: true, winner: null, reason: 'fifty-move rule' };
    return { over: false };
  }

  /** Attempt a move for the human. Returns the move, or null if it isn't allowed. */
  play(from: Square, to: Square, promotion: PieceSymbol = 'q'): Move | null {
    if (!this.canHumanMove()) return null;
    const legal = this.legalMoves(from).find((m) => m.to === to && (!m.promotion || m.promotion === promotion));
    if (!legal) return null;
    const move = this.chess.move(legal);
    this.emit({ type: 'move', move, by: 'human' });
    this.afterMove();
    return move;
  }

  private afterMove() {
    const out = this.outcome();
    if (out.over) {
      this.emit({ type: 'over', outcome: out });
      return;
    }
    if (this.settings.opponent === 'wizard' && this.turn !== this.settings.humanSide) void this.wizardMove();
  }

  private async wizardMove() {
    const gen = this.generation;
    this.thinking = true;
    this.emit({ type: 'thinking', on: true });
    const [reply] = await Promise.all([
      this.ai.think(this.chess.fen(), this.settings.level),
      new Promise((r) => setTimeout(r, MIN_THINK_MS)),
    ]);
    if (gen !== this.generation) return;
    this.thinking = false;
    this.emit({ type: 'thinking', on: false });
    if (!reply) return;
    const move = this.chess.move(reply);
    this.emit({ type: 'move', move, by: 'wizard' });
    this.afterMove();
  }

  /** Take back the last move — or the last full turn when playing the wizard. */
  undo(): boolean {
    if (this.chess.history().length === 0) return false;
    this.generation++;
    this.thinking = false;
    this.resigned = null;
    this.chess.undo();
    if (this.settings.opponent === 'wizard') {
      while (this.chess.history().length > 0 && this.turn !== this.settings.humanSide) this.chess.undo();
    }
    this.emit({ type: 'thinking', on: false });
    this.emit({ type: 'sync' });
    // Playing black and we undid back to the start: the wizard opens again.
    this.afterMove();
    return true;
  }

  resign() {
    if (this.outcome().over) return;
    this.resigned = this.settings.opponent === 'wizard' ? this.settings.humanSide : this.turn;
    this.emit({ type: 'over', outcome: this.outcome() as Outcome & { over: true } });
  }

  reset(settings: GameSettings = this.settings) {
    this.settings = settings;
    this.generation++;
    this.thinking = false;
    this.resigned = null;
    this.chess.reset();
    this.emit({ type: 'thinking', on: false });
    this.emit({ type: 'sync' });
    this.afterMove();
  }
}
