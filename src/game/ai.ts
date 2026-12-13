// A small, readable chess opponent: negamax + alpha-beta, MVV-LVA move
// ordering, a capture-only quiescence search, and piece-square tables.
// It is deliberately modest — strong enough to punish blunders at the top
// level, gentle enough at the bottom to be fun for beginners.

import { Chess, type Move, type PieceSymbol } from 'chess.js';

export type Level = 1 | 2 | 3;

export interface LevelConfig {
  level: Level;
  name: string;
  blurb: string;
  depth: number;
  quiescence: boolean;
  /** Pick randomly among moves within this many centipawns of the best. */
  slackCp: number;
}

export const LEVELS: Record<Level, LevelConfig> = {
  1: { level: 1, name: 'First-year', blurb: 'still learning which end of the wand to hold', depth: 1, quiescence: false, slackCp: 120 },
  2: { level: 2, name: 'Prefect', blurb: 'sees simple tactics, occasionally careless', depth: 2, quiescence: true, slackCp: 25 },
  3: { level: 3, name: 'Headmaster', blurb: 'looks a few moves deep and rarely slips', depth: 3, quiescence: true, slackCp: 0 },
};

export interface AiMove {
  from: string;
  to: string;
  promotion?: PieceSymbol;
}

const VALUE: Record<PieceSymbol, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const MATE = 100_000;

// Piece-square tables from White's point of view, rank 8 first (index 0 = a8).
// Source: the "Simplified Evaluation Function" on the Chess Programming Wiki.
const PST: Record<PieceSymbol, number[]> = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15,
    20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10,
    5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10,
    -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0,
    0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0,
    -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10,
    -20,
  ],
  k: [
    -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40,
    -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20,
    -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20,
  ],
};

/** Static evaluation in centipawns from the side-to-move's perspective. */
export function evaluate(chess: Chess): number {
  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const sq = board[r][f];
      if (!sq) continue;
      const idx = sq.color === 'w' ? r * 8 + f : (7 - r) * 8 + f;
      const v = VALUE[sq.type] + PST[sq.type][idx];
      score += sq.color === 'w' ? v : -v;
    }
  }
  return chess.turn() === 'w' ? score : -score;
}

function orderMoves(moves: Move[]): Move[] {
  const key = (m: Move) =>
    (m.captured ? 10 * VALUE[m.captured] - VALUE[m.piece] + 10_000 : 0) + (m.promotion ? VALUE[m.promotion] : 0);
  return moves.sort((a, b) => key(b) - key(a));
}

class Searcher {
  constructor(
    private chess: Chess,
    private cfg: LevelConfig,
  ) {}

  private quiesce(alpha: number, beta: number, depth: number): number {
    const stand = evaluate(this.chess);
    if (!this.cfg.quiescence || depth <= 0) return stand;
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    const captures = orderMoves(this.chess.moves({ verbose: true }).filter((m) => m.captured));
    for (const m of captures) {
      this.chess.move(m);
      const score = -this.quiesce(-beta, -alpha, depth - 1);
      this.chess.undo();
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  negamax(depth: number, alpha: number, beta: number, ply: number): number {
    const moves = this.chess.moves({ verbose: true });
    if (moves.length === 0) return this.chess.inCheck() ? -MATE + ply : 0;
    if (this.chess.isDraw()) return 0;
    if (depth === 0) return this.quiesce(alpha, beta, 4);
    for (const m of orderMoves(moves)) {
      this.chess.move(m);
      const score = -this.negamax(depth - 1, -beta, -alpha, ply + 1);
      this.chess.undo();
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }
}

export function chooseMove(fen: string, level: Level, random: () => number = Math.random): AiMove | null {
  const chess = new Chess(fen);
  const cfg = LEVELS[level];
  const moves = orderMoves(chess.moves({ verbose: true }));
  if (moves.length === 0) return null;

  const searcher = new Searcher(chess, cfg);
  const scored = moves.map((m) => {
    chess.move(m);
    // Full window at the root so every move gets a true score to pick from.
    const score = -searcher.negamax(cfg.depth - 1, -MATE - 1, MATE + 1, 1);
    chess.undo();
    return { m, score };
  });

  const best = Math.max(...scored.map((s) => s.score));
  const pool = scored.filter((s) => s.score >= best - cfg.slackCp);
  const pick = pool[Math.floor(random() * pool.length)].m;
  return { from: pick.from, to: pick.to, promotion: pick.promotion };
}
