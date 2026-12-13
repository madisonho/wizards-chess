// The game page: wires the board, the details below it and the command palette to Game.

import type { Color, PieceSymbol, Square } from 'chess.js';
import './styles/game.css';
import { assetUrl, pieceUrl, PIECE_NAMES, preloadAnimationArt } from './assets';
import { LEVELS } from './game/ai';
import { Game, type GameSettings, type Outcome } from './game/game';
import { describeMove } from './game/notation';
import { BoardView } from './ui/board';
import { renderCaptured } from './ui/captured';
import { playIntro } from './ui/intro';
import { Palette, shortcutLabel, type PaletteCommand } from './ui/palette';
import { sfx } from './ui/sfx';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const ui = {
  board: $('board'),
  table: document.querySelector('.table') as HTMLElement,
  boardRow: $('board-row'),
  lost: { w: $('lost-w'), b: $('lost-b') },
  banner: $('banner'),
  bannerTitle: $('banner-title'),
  bannerDetail: $('banner-detail'),
  bannerNew: $<HTMLButtonElement>('banner-new'),
  promo: $('promo'),
  promoChoices: $('promo-choices'),
  status: $('status'),
  statusSub: $('status-sub'),
  statusIcon: $<HTMLImageElement>('status-icon'),
  match: $('match'),
  settingsNote: $('settings-note'),
  commands: $<HTMLButtonElement>('btn-commands'),
  full: $<HTMLButtonElement>('btn-full'),
  fullLabel: $('full-label'),
};

document.documentElement.style.setProperty('--parchment', `url("${assetUrl('textures/parchment')}")`);

$('shortcut').textContent = shortcutLabel;

// Settings for the next game; opponent and side only reach `game` on newGame().
let next: GameSettings = { opponent: 'wizard', humanSide: 'w', level: 2 };

const game = new Game({ ...next });
const board = new BoardView(ui.board, game);

sfx.unlock();

let selected: Square | null = null;
let animating: Promise<void> = Promise.resolve();

// --- Game events -------------------------------------------------------

game.on((e) => {
  switch (e.type) {
    case 'move': {
      selected = null;
      // A taken piece's shadow appears once its capture has played out.
      const ply = game.chess.history().length;
      animating = board.queue(e.move).then(() => {
        showCaptured(ply);
        refresh();
      });
      refresh();
      break;
    }
    case 'sync':
      selected = null;
      animating = Promise.resolve();
      board.clearQueue();
      board.render();
      showCaptured();
      refresh();
      break;
    case 'thinking':
      refresh();
      break;
    case 'over':
      // A checkmated king drops his sword before the result comes up.
      void animating.then(() => (e.outcome.reason === 'checkmate' ? board.surrender() : undefined)).then(() => showBanner(e.outcome));
      refresh();
      break;
  }
});

// --- Captured pieces ---------------------------------------------------

/** Draw the pieces lost in the first `ply` moves (all of them by default). */
function showCaptured(ply?: number) {
  renderCaptured(ui.lost, game.chess.history({ verbose: true }).slice(0, ply));
}

// The shadows sit beside the board when there is room, otherwise in a row under it.
function layoutCaptured() {
  const w = ui.board.offsetWidth;
  const room = (ui.table.clientWidth - ui.boardRow.offsetWidth) / 2 - 24;
  const size = Math.min(w * 0.1, (room - 8) / 2);
  const cramped = size < 26;
  ui.boardRow.classList.toggle('cramped', cramped);
  ui.boardRow.style.setProperty('--shadow', `${cramped ? Math.min(w / 9, 48) : size}px`);
}

new ResizeObserver(layoutCaptured).observe(ui.table);

// --- Board input -------------------------------------------------------

/** Play from → to if legal, asking for a promotion piece when needed. False if it isn't a legal move. */
function tryMove(from: Square, to: Square): boolean {
  const moves = game.legalMoves(from).filter((m) => m.to === to);
  if (!moves.length) return false;
  if (moves.some((m) => m.promotion)) {
    void choosePromotion(game.turn).then((p) => {
      if (!p || !game.play(from, to, p)) board.render();
    });
  } else game.play(from, to);
  return true;
}

board.onSquare = (sq) => {
  if (!game.canHumanMove()) return;
  if (selected && tryMove(selected, sq)) return;
  const piece = game.chess.get(sq);
  selected = piece && piece.color === game.turn && sq !== selected ? sq : null;
  refresh();
};

board.canDrag = (sq) => game.canHumanMove() && game.chess.get(sq)?.color === game.turn;

// Pressing a piece shows its moves straight away; tapping it again hides them.
let pressedSelected = false;
board.onPress = (sq) => {
  pressedSelected = selected === sq;
  selected = sq;
  refresh();
};
board.onTap = () => {
  if (pressedSelected) {
    selected = null;
    refresh();
  }
};

board.onDrop = (from, to) => {
  if (!game.canHumanMove() || !tryMove(from, to)) {
    board.render();
    selected = null;
    refresh();
  }
};

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (isBig() && !document.fullscreenElement) setBig(false); // fallback mode has no browser Esc
    selected = null;
    hidePromotion(null);
    refresh();
  }
});

let promoResolve: ((p: PieceSymbol | null) => void) | null = null;

function choosePromotion(color: Color): Promise<PieceSymbol | null> {
  ui.promoChoices.replaceChildren();
  for (const p of ['q', 'r', 'b', 'n'] as PieceSymbol[]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'promo-choice';
    const img = document.createElement('img');
    img.src = pieceUrl(color, p);
    img.alt = PIECE_NAMES[p];
    btn.append(img);
    btn.addEventListener('click', () => hidePromotion(p));
    ui.promoChoices.append(btn);
  }
  ui.promo.hidden = false;
  (ui.promoChoices.firstElementChild as HTMLElement).focus();
  return new Promise((r) => (promoResolve = r));
}

function hidePromotion(choice: PieceSymbol | null) {
  ui.promo.hidden = true;
  promoResolve?.(choice);
  promoResolve = null;
}

// --- Panel -------------------------------------------------------------

function newGame() {
  hidePromotion(null);
  ui.banner.hidden = true;
  setFlipped(next.opponent === 'wizard' && next.humanSide === 'b');
  game.reset({ ...next });
  renderMatch();
}

/** Before the first move a change restarts at once; mid-game it waits for "New game". Level applies immediately. */
function changeMatch(change: Partial<GameSettings>) {
  next = { ...next, ...change };
  if (change.level) game.settings.level = change.level; // used from the wizard's next move
  if (game.chess.history().length === 0 && (change.opponent || change.humanSide)) newGame();
  else renderMatch();
}

/** The side at the bottom of the board keeps the pieces it has taken on the right. */
function setFlipped(flipped: boolean) {
  board.setFlipped(flipped);
  ui.boardRow.classList.toggle('flipped', flipped);
}

function flip() {
  setFlipped(!board.isFlipped);
  refresh();
}

// Full screen shows only the board. The browser Fullscreen API is used where it
// exists; elsewhere (iPhone Safari) the html.big class alone fills the window.
function isBig() {
  return document.documentElement.classList.contains('big');
}

function setBig(on: boolean) {
  document.documentElement.classList.toggle('big', on);
  ui.full.setAttribute('aria-pressed', String(on));
  ui.fullLabel.textContent = on ? 'Exit full screen' : 'Full screen';
  const root = document.documentElement;
  if (on && !document.fullscreenElement && root.requestFullscreen) root.requestFullscreen().catch(() => {});
  if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && isBig()) setBig(false); // left with Esc
});

function describeMatch(s: GameSettings): string {
  if (s.opponent === 'friend') return 'Two players, one board';
  return `You play ${s.humanSide === 'w' ? 'White' : 'Black'} against the ${LEVELS[s.level].name} wizard`;
}

function renderMatch() {
  ui.match.textContent = describeMatch(game.settings);
  const pending = next.opponent !== game.settings.opponent || (next.opponent === 'wizard' && next.humanSide !== game.settings.humanSide);
  ui.settingsNote.hidden = !pending;
  ui.settingsNote.textContent = `Next game: ${describeMatch(next).toLowerCase()}. Choose New game to start it.`;
}

const palette = new Palette(() => {
  const wizard = next.opponent === 'wizard';
  const cmds: PaletteCommand[] = [
    { id: 'new', group: 'Game', label: 'New game', keywords: 'restart reset start', run: newGame },
    { id: 'full', group: 'Game', label: isBig() ? 'Exit full screen' : 'Full screen', hint: 'show only the board', keywords: 'enlarge bigger maximize zoom', run: () => setBig(!isBig()) },
    { id: 'flip', group: 'Game', label: 'Flip board', keywords: 'rotate turn around', run: flip },
    { id: 'resign', group: 'Game', label: 'Resign', keywords: 'give up concede', disabled: game.outcome().over, run: () => game.resign() },
  ];
  if (wizard) {
    cmds.push(
      { id: 'side-w', group: 'Your side', label: 'Play as White', checked: next.humanSide === 'w', keywords: 'color colour', run: () => changeMatch({ humanSide: 'w' }) },
      { id: 'side-b', group: 'Your side', label: 'Play as Black', checked: next.humanSide === 'b', keywords: 'color colour', run: () => changeMatch({ humanSide: 'b' }) },
    );
  }
  cmds.push(
    { id: 'opp-wizard', group: 'Opponent', label: 'Play the wizard', checked: wizard, keywords: 'ai computer', run: () => changeMatch({ opponent: 'wizard' }) },
    { id: 'opp-friend', group: 'Opponent', label: 'Play a friend on this screen', checked: !wizard, keywords: 'two player human', run: () => changeMatch({ opponent: 'friend' }) },
  );
  if (wizard) {
    for (const cfg of Object.values(LEVELS)) {
      cmds.push({
        id: `level-${cfg.level}`,
        group: 'Wizard',
        label: cfg.name,
        hint: cfg.blurb,
        checked: next.level === cfg.level,
        keywords: 'difficulty level strength',
        run: () => changeMatch({ level: cfg.level }),
      });
    }
  }
  cmds.push(
    { id: 'intro', group: 'More', label: 'Watch the opening scene', keywords: 'intro scroll ron harry hermione', run: () => playIntro() },
    { id: 'gallery', group: 'More', label: 'Open the asset gallery', keywords: 'art pieces', run: () => location.assign('./gallery.html') },
  );
  return cmds;
});

ui.bannerNew.addEventListener('click', newGame);
ui.commands.addEventListener('click', () => palette.open());
ui.full.addEventListener('click', () => setBig(!isBig()));

function refresh() {
  const out = game.outcome();
  const last = game.lastMove();
  const inCheck = game.chess.inCheck() && !out.over;
  const king = inCheck ? findKing(game.turn) : null;
  const targets = selected && game.canHumanMove() ? game.legalMoves(selected) : [];
  board.highlight({ selected, targets, last, check: king ?? (out.over && out.reason === 'checkmate' ? findKing(game.turn) : null) });

  const vsWizard = game.settings.opponent === 'wizard';
  const sideName = game.turn === 'w' ? 'White' : 'Black';
  let status: string;
  if (out.over) status = outcomeTitle(out);
  else if (game.thinking) status = 'The wizard is thinking…';
  else if (vsWizard) status = inCheck ? 'Check! Protect your king.' : 'Your move.';
  else status = inCheck ? `${sideName} is in check.` : `${sideName} to move.`;
  ui.status.textContent = status;
  ui.statusSub.textContent = last ? `${last.color === 'w' ? 'White' : 'Black'}: ${describeMove(last)}` : 'The pieces await your command.';
  ui.statusIcon.src = assetUrl(game.thinking ? 'decor/hourglass' : out.over ? 'decor/moon' : 'decor/owl');
  ui.statusIcon.classList.toggle('spin', game.thinking);
}

function findKing(color: Color): Square | null {
  for (const row of game.chess.board()) for (const p of row) if (p && p.type === 'k' && p.color === color) return p.square;
  return null;
}

function outcomeTitle(out: Outcome & { over: true }): string {
  const vsWizard = game.settings.opponent === 'wizard';
  const name = (c: Color) => (vsWizard ? (c === game.settings.humanSide ? 'You' : 'The wizard') : c === 'w' ? 'White' : 'Black');
  if (!out.winner) return 'A draw.';
  const winner = name(out.winner);
  const verb = winner === 'You' ? 'win' : 'wins';
  return out.reason === 'checkmate' ? `Checkmate. ${winner} ${verb}!` : `${winner} ${verb} by resignation.`;
}

function outcomeDetail(out: Outcome & { over: true }): string {
  switch (out.reason) {
    case 'checkmate':
      return 'The king has nowhere left to run.';
    case 'resignation':
      return 'A wise wizard knows when to bow.';
    case 'stalemate':
      return 'Stalemate: no legal moves, but no check.';
    case 'repetition':
      return 'The same position came up three times.';
    case 'insufficient material':
      return 'Neither side has enough left to force mate.';
    case 'fifty-move rule':
      return 'Fifty moves without a capture or pawn move.';
  }
}

function showBanner(out: Outcome & { over: true }) {
  if (!game.outcome().over) return; // undone before the animation finished
  ui.bannerTitle.textContent = outcomeTitle(out);
  ui.bannerDetail.textContent = outcomeDetail(out);
  ui.banner.hidden = false;
}

// --- Start -------------------------------------------------------------

renderMatch();
board.render();
refresh();

// Handy from the console while developing.
if (import.meta.env.DEV) Object.assign(window, { __wizard: { game, board } });

// The opening scene plays over the board.
preloadAnimationArt();
playIntro();
