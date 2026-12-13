// Draws the board and pieces, and animates moves. It reads positions from
// game.chess but never changes them: clicks are reported through onSquare, and
// presses on a movable piece through onPress / onTap / onDrop.

import type { Color, Move, PieceSymbol, Square } from 'chess.js';
import { assetUrl, pieceUrl, PIECE_NAMES } from '../assets';
import type { Game } from '../game/game';
import { layDownSword, playCapture, playPromotion, playSurrender, releaseCamera } from './fx';
import { landSound, victimSquare } from './move-sound';

const FILES = 'abcdefgh';

export interface Highlights {
  selected?: Square | null;
  targets?: Move[];
  last?: Move;
  check?: Square | null;
}

export class BoardView {
  onSquare: (sq: Square) => void = () => {};
  canDrag: (sq: Square) => boolean = () => false;
  /** A movable piece was pressed (before any drag), so its moves can show at once. */
  onPress: (sq: Square) => void = () => {};
  /** A movable piece was pressed and let go without dragging. */
  onTap: (sq: Square) => void = () => {};
  /** A piece was dropped on another square. If that makes no move, call render() to put it back. */
  onDrop: (from: Square, to: Square) => void = () => {};
  private grid: HTMLElement;
  private squares = new Map<Square, HTMLElement>();
  private pieces = new Map<Square, HTMLElement>();
  private pieceLayer: HTMLElement;
  private fxLayer: HTMLElement;
  private rankLabels: HTMLElement[] = [];
  private fileLabels: HTMLElement[] = [];
  private flipped = false;
  private epoch = 0; // bumps on render() so stale animations don't touch the new position
  private drag: { from: Square; node: HTMLElement; x: number; y: number; moved: boolean; over: Square | null } | null = null;
  private dropped: { from: Square; to: Square } | null = null; // the next animate() starts from where it was let go
  private suppressClick = false;
  private chain: Promise<void> = Promise.resolve();
  private pending = 0; // moves queued or animating
  private queueGen = 0; // bumps on clearQueue() so queued moves from an old position are dropped
  private swordDown = false; // the mated king has dropped his sword

  constructor(
    private root: HTMLElement,
    private game: Game,
  ) {
    root.style.backgroundImage = `url("${assetUrl('board/board')}")`;
    this.grid = el('div', 'grid');
    this.pieceLayer = el('div', 'pieces');
    this.fxLayer = el('div', 'fx');
    root.append(this.grid);
    this.grid.append(this.pieceLayer, this.fxLayer);

    // Coordinates sit in the margin outside the board so pieces never cover them.
    const ranks = el('div', 'coords coords-ranks');
    const files = el('div', 'coords coords-files');
    for (let i = 0; i < 8; i++) {
      this.rankLabels.push(ranks.appendChild(el('span', 'coord')));
      this.fileLabels.push(files.appendChild(el('span', 'coord')));
    }
    ranks.setAttribute('aria-hidden', 'true');
    files.setAttribute('aria-hidden', 'true');
    root.append(ranks, files);

    for (let rank = 8; rank >= 1; rank--) {
      for (const file of FILES) {
        const sq = `${file}${rank}` as Square;
        const cell = el('button', 'sq');
        cell.type = 'button';
        cell.dataset.sq = sq;
        cell.addEventListener('click', () => {
          if (!this.suppressClick) this.onSquare(sq);
        });
        this.squares.set(sq, cell);
        this.grid.append(cell);
      }
    }
    this.layoutSquares();

    this.grid.addEventListener('pointerdown', (e) => this.dragStart(e));
    this.grid.addEventListener('pointermove', (e) => this.dragMove(e));
    this.grid.addEventListener('pointerup', (e) => this.dragEnd(e));
    this.grid.addEventListener('pointercancel', () => this.dragCancel());
  }

  setFlipped(flipped: boolean) {
    if (flipped === this.flipped) return;
    this.flipped = flipped;
    this.layoutSquares();
    this.render();
  }

  get isFlipped() {
    return this.flipped;
  }

  /** Redraw every piece from game.chess with no animation. */
  render() {
    this.epoch++;
    this.dropped = null;
    if (!this.game.chess.isCheckmate()) this.swordDown = false;
    const mated = this.game.chess.turn();
    const seen = new Set<Square>();
    for (const row of this.game.chess.board()) {
      for (const p of row) {
        if (!p) continue;
        seen.add(p.square);
        const beaten = this.swordDown && p.type === 'k' && p.color === mated;
        const key = p.color + p.type + (beaten ? '-beaten' : '');
        let node = this.pieces.get(p.square);
        if (node && node.dataset.piece !== key) {
          node.remove();
          node = undefined;
        }
        if (!node) {
          node = this.makePiece(p.color, p.type);
          if (beaten) {
            node.dataset.piece = key;
            layDownSword(node, p.color);
          }
          this.pieces.set(p.square, node);
          this.pieceLayer.append(node);
        }
        node.getAnimations().forEach((a) => a.cancel());
        this.place(node, p.square);
      }
    }
    for (const [sq, node] of this.pieces) {
      if (!seen.has(sq)) {
        node.remove();
        this.pieces.delete(sq);
      }
    }
  }

  /**
   * Animate moves one after another, each in full. game.chess may already be
   * several moves ahead (a quick wizard reply), so the board only settles on it
   * after the last queued move.
   */
  queue(move: Move): Promise<void> {
    const gen = this.queueGen;
    this.pending++;
    this.chain = this.chain
      .then(() => (gen === this.queueGen ? this.animate(move) : undefined))
      .catch(() => {})
      .finally(() => {
        if (gen === this.queueGen) this.pending--;
      });
    return this.chain;
  }

  /** Drop queued animations (undo, new game); call render() after. */
  clearQueue() {
    this.queueGen++;
    this.pending = 0;
    this.chain = Promise.resolve();
  }

  /** Animate one move that game.chess has already made, then settle on the real position. */
  private async animate(move: Move): Promise<void> {
    const epoch = this.epoch;
    const mover = this.pieces.get(move.from);
    if (!mover || document.hidden) {
      landSound(move);
      return this.render();
    }

    const victimSq = victimSquare(move);
    const victim = victimSq ? this.pieces.get(victimSq) : undefined;
    this.pieces.delete(move.from);
    if (victimSq) this.pieces.delete(victimSq);
    this.pieces.set(move.to, mover);

    const dropped = this.dropped?.from === move.from && this.dropped.to === move.to;
    this.dropped = null;
    const jobs: Promise<unknown>[] = [];
    if (victim && victimSq) {
      // The attacker walks up, strikes in its own way, and the victim shatters.
      jobs.push(
        playCapture({
          move,
          attacker: mover,
          victim,
          victimAt: this.center(victimSq),
          landAt: this.center(move.to),
          size: this.grid.clientWidth / 8,
          pieceLayer: this.pieceLayer,
          fxLayer: this.fxLayer,
          shake: this.root,
        }).then(() => {
          mover.style.zIndex = String(this.rc(move.to)[1] + 1);
        }),
      );
    } else {
      // Also a capture whose victim isn't drawn, so it still makes a sound.
      jobs.push((dropped ? this.settle(mover, move.to) : this.slide(mover, move.from, move.to, move.piece === 'n')).then(() => landSound(move)));
    }

    if (move.flags.includes('k') || move.flags.includes('q')) {
      const rank = move.from[1];
      const [rf, rt] = move.flags.includes('k') ? ['h', 'f'] : ['a', 'd'];
      const rook = this.pieces.get(`${rf}${rank}` as Square);
      if (rook) {
        this.pieces.delete(`${rf}${rank}` as Square);
        this.pieces.set(`${rt}${rank}` as Square, rook);
        jobs.push(this.slide(rook, `${rf}${rank}` as Square, `${rt}${rank}` as Square, false, 120));
      }
    }

    await Promise.all(jobs);
    if (epoch !== this.epoch) return releaseCamera(this.root);
    if (move.promotion) {
      // The pawn crumbles to rubble and the new piece rises out of it.
      mover.dataset.piece = move.color + move.promotion;
      await playPromotion({
        piece: mover,
        color: move.color,
        promotion: move.promotion,
        at: this.center(move.to),
        size: this.grid.clientWidth / 8,
        pieceLayer: this.pieceLayer,
        fxLayer: this.fxLayer,
        shake: this.root,
      });
      if (epoch !== this.epoch) return;
    }
    // Settling now would jump the next queued move to its end before it animates.
    if (this.pending <= 1) this.render();
  }

  /** The mated king lets his sword fall. Call once the checkmating move has played out. */
  async surrender(): Promise<void> {
    const chess = this.game.chess;
    if (!chess.isCheckmate() || this.swordDown) return;
    const color = chess.turn();
    const sq = chess.board().flat().find((p) => p?.type === 'k' && p.color === color)!.square;
    const king = this.pieces.get(sq);
    this.swordDown = true;
    if (!king || document.hidden) return this.render();
    king.dataset.piece = `${color}k-beaten`;
    await playSurrender({
      king,
      color,
      at: this.center(sq),
      size: this.grid.clientWidth / 8,
      pieceLayer: this.pieceLayer,
      fxLayer: this.fxLayer,
      shake: this.root,
    });
  }

  highlight(h: Highlights) {
    const targets = new Map((h.targets ?? []).map((m) => [m.to, m]));
    for (const [sq, cell] of this.squares) {
      const t = targets.get(sq);
      cell.classList.toggle('selected', sq === h.selected);
      cell.classList.toggle('target', !!t && !t.captured);
      cell.classList.toggle('capture', !!t?.captured);
      cell.classList.toggle('last', !!h.last && (sq === h.last.from || sq === h.last.to));
      cell.classList.toggle('check', sq === h.check);
      const occupant = this.game.chess.get(sq);
      cell.setAttribute(
        'aria-label',
        `${sq}${occupant ? `, ${occupant.color === 'w' ? 'white' : 'black'} ${PIECE_NAMES[occupant.type]}` : ''}${t ? ', legal move' : ''}`,
      );
    }
  }

  // ---------------------------------------------------------------------

  private rc(sq: Square): [col: number, row: number] {
    const file = sq.charCodeAt(0) - 97;
    const rank = Number(sq[1]);
    return this.flipped ? [7 - file, rank - 1] : [file, 8 - rank];
  }

  private center(sq: Square): { x: number; y: number } {
    const [c, r] = this.rc(sq);
    const s = this.grid.clientWidth / 8;
    return { x: (c + 0.5) * s, y: (r + 0.5) * s };
  }

  private transform(sq: Square, lift = 0): string {
    const [c, r] = this.rc(sq);
    return `translate(${c * 100}%, ${r * 100 - lift}%)`;
  }

  private place(node: HTMLElement, sq: Square) {
    node.style.transform = this.transform(sq);
    node.style.zIndex = String(this.rc(sq)[1] + 1);
  }

  private slide(node: HTMLElement, from: Square, to: Square, hop: boolean, delay = 0): Promise<unknown> {
    const [c0, r0] = this.rc(from);
    const [c1, r1] = this.rc(to);
    const duration = this.slideMs(from, to, hop);
    const lift = hop ? 55 : 14;
    const mid = `translate(${((c0 + c1) / 2) * 100}%, ${((r0 + r1) / 2) * 100 - lift}%) scale(1.08)`;
    node.style.zIndex = '50';
    node.style.transform = this.transform(to);
    const anim = node.animate(
      [{ transform: this.transform(from) }, { transform: mid, offset: 0.5 }, { transform: this.transform(to) }],
      { duration, delay, easing: 'cubic-bezier(.45,.05,.35,1)', fill: 'backwards' },
    );
    return anim.finished
      .catch(() => {})
      .then(() => {
        node.style.zIndex = String(r1 + 1);
      });
  }

  /** From wherever a dragged piece was let go, ease into its square. */
  private settle(node: HTMLElement, to: Square): Promise<unknown> {
    const start = node.style.transform;
    node.style.transform = this.transform(to);
    const anim = node.animate([{ transform: start }, { transform: this.transform(to) }], { duration: 110, easing: 'ease-out' });
    return anim.finished
      .catch(() => {})
      .then(() => {
        node.style.zIndex = String(this.rc(to)[1] + 1);
      });
  }

  // --- Dragging ----------------------------------------------------------

  private squareAt(x: number, y: number): Square | null {
    const r = this.grid.getBoundingClientRect();
    const c = Math.floor(((x - r.left) / r.width) * 8);
    const row = Math.floor(((y - r.top) / r.height) * 8);
    if (c < 0 || c > 7 || row < 0 || row > 7) return null;
    const file = this.flipped ? 7 - c : c;
    const rank = this.flipped ? row + 1 : 8 - row;
    return `${FILES[file]}${rank}` as Square;
  }

  private dragStart(e: PointerEvent) {
    if (e.button !== 0 || this.drag) return;
    const sq = this.squareAt(e.clientX, e.clientY);
    const node = sq && this.pieces.get(sq);
    if (!sq || !node || !this.canDrag(sq)) return;
    this.drag = { from: sq, node, x: e.clientX, y: e.clientY, moved: false, over: null };
    this.grid.setPointerCapture(e.pointerId);
    this.onPress(sq);
  }

  private dragMove(e: PointerEvent) {
    const d = this.drag;
    if (!d) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
      d.moved = true;
      d.node.getAnimations().forEach((a) => a.cancel());
      d.node.classList.add('dragging');
      d.node.style.zIndex = '90';
      this.grid.classList.add('dragging');
    }
    const r = this.grid.getBoundingClientRect();
    const size = r.width / 8;
    // Hold the piece by its middle, a little above the pointer so a finger doesn't hide it.
    d.node.style.transform = `translate(${e.clientX - r.left - size / 2}px, ${e.clientY - r.top - size * 0.75}px)`;
    const over = this.squareAt(e.clientX, e.clientY);
    if (over !== d.over) {
      if (d.over) this.squares.get(d.over)?.classList.remove('drag-over');
      if (over) this.squares.get(over)?.classList.add('drag-over');
      d.over = over;
    }
  }

  private dragEnd(e: PointerEvent) {
    const d = this.drag;
    if (!d) return;
    this.endDrag();
    // Pointer capture sends the click to the grid, not the square, so taps are handled here.
    this.suppressClick = true;
    setTimeout(() => (this.suppressClick = false));
    if (!d.moved) {
      this.onTap(d.from);
      return;
    }
    const to = this.squareAt(e.clientX, e.clientY);
    if (to && to !== d.from) {
      this.dropped = { from: d.from, to };
      this.onDrop(d.from, to);
    } else {
      this.render();
    }
  }

  private dragCancel() {
    if (!this.drag) return;
    this.endDrag();
    this.render();
  }

  private endDrag() {
    const d = this.drag!;
    d.node.classList.remove('dragging');
    if (d.over) this.squares.get(d.over)?.classList.remove('drag-over');
    this.grid.classList.remove('dragging');
    this.drag = null;
  }

  private slideMs(from: Square, to: Square, hop: boolean): number {
    const [c0, r0] = this.rc(from);
    const [c1, r1] = this.rc(to);
    return 260 + Math.hypot(c1 - c0, r1 - r0) * 45 + (hop ? 80 : 0);
  }

  private makePiece(color: Color, type: PieceSymbol): HTMLElement {
    const node = el('div', `piece piece-${color}`);
    node.dataset.piece = color + type;
    const img = document.createElement('img');
    img.src = pieceUrl(color, type);
    img.alt = '';
    img.draggable = false;
    node.append(img);
    return node;
  }

  private layoutSquares() {
    for (const [sq, cell] of this.squares) {
      const [c, r] = this.rc(sq);
      cell.style.gridColumn = String(c + 1);
      cell.style.gridRow = String(r + 1);
    }
    for (let i = 0; i < 8; i++) {
      this.rankLabels[i].textContent = String(this.flipped ? i + 1 : 8 - i);
      this.fileLabels[i].textContent = FILES[this.flipped ? 7 - i : i];
    }
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = cls;
  return node;
}
