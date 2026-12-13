// Asset gallery: both piece sets, then everything else in /assets grouped by
// folder.

import type { Color, PieceSymbol } from 'chess.js';
import { listAssets, pieceUrl, PIECE_NAMES, sourceUrl, type AssetEntry } from './assets';

const ORDER: PieceSymbol[] = ['k', 'q', 'b', 'n', 'r', 'p'];

// Each tile is a card: the picture on the front, the file's source on the
// back with a Copy button. Clicking the tile turns it over and back again.
function tile(label: string, url: string): HTMLElement {
  const fig = document.createElement('figure');
  fig.className = 'tile';
  fig.tabIndex = 0;
  fig.setAttribute('role', 'button');
  fig.setAttribute('aria-pressed', 'false');
  fig.setAttribute('aria-label', `${label}, show code`);

  const card = document.createElement('div');
  card.className = 'card';

  const front = document.createElement('div');
  front.className = 'face face-front';
  const img = document.createElement('img');
  img.src = url;
  img.alt = label;
  img.loading = 'lazy';
  front.append(img);

  const back = document.createElement('div');
  back.className = 'face face-back';
  const pre = document.createElement('pre');
  const code = document.createElement('code');
  pre.append(code);
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'copy';
  copy.textContent = 'Copy';
  back.append(pre, copy);
  back.inert = true;

  card.append(front, back);
  const cap = document.createElement('figcaption');
  cap.textContent = label;
  fig.append(card, cap);

  let source: Promise<string> | null = null;
  const load = (): Promise<string> =>
    (source ??= fetch(sourceUrl(url))
      .then((r) => r.text())
      .then((text) => {
        code.textContent = text;
        return text;
      }));

  const flip = (): void => {
    const on = fig.classList.toggle('flipped');
    fig.setAttribute('aria-pressed', String(on));
    back.inert = !on;
    front.inert = on;
    if (on) void load();
  };

  fig.addEventListener('click', (e) => {
    // Let people select text on the back without the card turning over.
    if (fig.classList.contains('flipped') && String(getSelection() ?? '').length > 0 && pre.contains(e.target as Node)) return;
    flip();
  });
  fig.addEventListener('keydown', (e) => {
    if (e.target !== fig || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    flip();
  });

  copy.addEventListener('click', async (e) => {
    e.stopPropagation();
    const text = await load();
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      // Older browsers or a denied permission: copy the selected text instead.
      const range = document.createRange();
      range.selectNodeContents(code);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(range);
      ok = document.execCommand('copy');
      getSelection()?.removeAllRanges();
    }
    copy.textContent = ok ? 'Copied' : 'Failed';
    setTimeout(() => (copy.textContent = 'Copy'), 1200);
  });

  return fig;
}

function renderPieces(color: Color, containerId: string): void {
  const el = document.getElementById(containerId)!;
  for (const type of ORDER) {
    el.append(tile(PIECE_NAMES[type], pieceUrl(color, type)), tile(`${PIECE_NAMES[type]} attack`, pieceUrl(color, type, 'attack')));
  }
  el.append(tile('king, sword let go', pieceUrl(color, 'k', 'unarmed')), tile("king's sword", pieceUrl(color, 'k', 'sword')));
}

function renderOther(): void {
  const el = document.getElementById('other')!;
  const groups = new Map<string, AssetEntry[]>();
  for (const a of listAssets()) {
    if (a.group.startsWith('pieces') || a.group === 'reference') continue;
    if (!groups.has(a.group)) groups.set(a.group, []);
    groups.get(a.group)!.push(a);
  }
  for (const [group, assets] of groups) {
    const h = document.createElement('h3');
    h.textContent = group;
    const grid = document.createElement('div');
    grid.className = 'grid';
    for (const a of assets) grid.append(tile(a.name, a.url));
    el.append(h, grid);
  }
}

renderPieces('w', 'pieces-white');
renderPieces('b', 'pieces-black');
renderOther();
