// The pieces each side has lost, drawn beside the board as faded ink shadows in the
// style of the Marauder's Map footprints: White's losses on the left, Black's on the right.

import type { Color, Move, PieceSymbol } from 'chess.js';
import { pieceUrl, PIECE_NAMES } from '../assets';

// A pair of small shoe prints under each shadow (the opening scene's sole and heel).
const PRINTS = `<svg class="lost-prints" viewBox="-12 -13 24 26" aria-hidden="true">
  <g transform="translate(-4.5 1) rotate(-8) scale(.55)"><path d="M0 -11C4 -11 5.2 -6.5 4.4 -2.4C3.8 0.6 2.4 1.8 0 1.8C-2.4 1.8 -3.8 0.6 -4.4 -2.4C-5.2 -6.5 -4 -11 0 -11Z"/><path d="M0 4.2C2.8 4.2 3.4 6.4 3.1 8.2C2.8 10.2 1.6 11 0 11C-1.6 11 -2.8 10.2 -3.1 8.2C-3.4 6.4 -2.8 4.2 0 4.2Z"/></g>
  <g transform="translate(4.5 -2) rotate(6) scale(.55)"><path d="M0 -11C4 -11 5.2 -6.5 4.4 -2.4C3.8 0.6 2.4 1.8 0 1.8C-2.4 1.8 -3.8 0.6 -4.4 -2.4C-5.2 -6.5 -4 -11 0 -11Z"/><path d="M0 4.2C2.8 4.2 3.4 6.4 3.1 8.2C2.8 10.2 1.6 11 0 11C-1.6 11 -2.8 10.2 -3.1 8.2C-3.4 6.4 -2.8 4.2 0 4.2Z"/></g>
</svg>`;

/** Redraw the trays from the moves played so far; new shadows soak in, undone ones are lifted off. */
export function renderCaptured(trays: Record<Color, HTMLElement>, history: Move[]) {
  const lost: Record<Color, PieceSymbol[]> = { w: [], b: [] };
  for (const m of history) if (m.captured) lost[m.color === 'w' ? 'b' : 'w'].push(m.captured);
  for (const color of ['w', 'b'] as Color[]) {
    const tray = trays[color];
    const pieces = lost[color];
    // Captures only ever add to or drop from the end, so the shadows already there stay put.
    while (tray.childElementCount > pieces.length) tray.lastElementChild!.remove();
    for (let i = tray.childElementCount; i < pieces.length; i++) tray.append(shadow(color, pieces[i], i));
  }
}

function shadow(color: Color, type: PieceSymbol, i: number): HTMLElement {
  const el = document.createElement('div');
  el.className = 'lost-piece';
  el.title = `${color === 'w' ? 'White' : 'Black'} ${PIECE_NAMES[type]}`;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', el.title);
  // A little hand-placed wobble, the same for a given slot every time.
  el.style.setProperty('--tilt', `${((i * 37) % 11) - 5}deg`);
  el.style.setProperty('--nudge', `${((i * 53) % 7) - 3}px`);
  const ink = document.createElement('div');
  ink.className = 'lost-ink';
  // The piece's outline, grained by the paper texture (--grain in game.css).
  const url = `url("${pieceUrl(color, type)}"), var(--grain)`;
  ink.style.setProperty('-webkit-mask-image', url);
  ink.style.setProperty('mask-image', url);
  el.append(ink);
  el.insertAdjacentHTML('beforeend', PRINTS);
  return el;
}
