// Single source of truth for every image in /assets.
// Each asset is looked up by its path *without* extension, so an artist can
// replace e.g. assets/pieces/white/knight.svg with knight.png and nothing else
// needs to change.

import type { Color, PieceSymbol } from 'chess.js';

const files = import.meta.glob('/assets/**/*.{svg,png,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const byKey = new Map<string, string>();
for (const [path, url] of Object.entries(files)) {
  const key = path.replace(/^\/assets\//, '').replace(/\.(svg|png|webp)$/, '');
  // Prefer raster art over the SVG placeholder when both exist.
  if (!byKey.has(key) || !path.endsWith('.svg')) byKey.set(key, url);
}

/** The SVG a rendered image was made from (the image itself if there is none). */
export function sourceUrl(url: string): string {
  for (const [path, u] of Object.entries(files))
    if (u === url) return files[path.replace(/\.(png|webp)$/, '.svg')] ?? url;
  return url;
}

/** Fetches the art that first appears mid-animation (attack poses, shards), so it can't arrive late. */
export function preloadAnimationArt(): void {
  for (const [key, url] of byKey) if (key.startsWith('pieces/') || key.startsWith('fx/')) new Image().src = url;
}

export function assetUrl(key: string): string {
  const url = byKey.get(key);
  if (!url) throw new Error(`Missing asset: assets/${key}.(svg|png|webp)`);
  return url;
}

export const PIECE_NAMES: Record<PieceSymbol, string> = {
  k: 'king',
  q: 'queen',
  r: 'rook',
  b: 'bishop',
  n: 'knight',
  p: 'pawn',
};

export type Pose = 'idle' | 'attack' | 'unarmed' | 'sword';

/** A piece drawing; 'attack' is the strike pose used in captures, and 'unarmed' and 'sword' are the mated king and his dropped sword. */
export function pieceUrl(color: Color, type: PieceSymbol, pose: Pose = 'idle'): string {
  return assetUrl(`pieces/${color === 'w' ? 'white' : 'black'}/${PIECE_NAMES[type]}${pose === 'idle' ? '' : `-${pose}`}`);
}

export interface AssetEntry {
  key: string;
  group: string;
  name: string;
  url: string;
  file: string;
}

/** Every asset on disk, grouped by folder — used by the gallery page. */
export function listAssets(): AssetEntry[] {
  return Object.entries(files)
    .filter(([path, url]) => byKey.get(path.replace(/^\/assets\//, '').replace(/\.(svg|png|webp)$/, '')) === url)
    .map(([path, url]) => {
      const key = path.replace(/^\/assets\//, '').replace(/\.(svg|png|webp)$/, '');
      const parts = key.split('/');
      return {
        key,
        group: parts.slice(0, -1).join(' / '),
        name: parts[parts.length - 1],
        url,
        file: path.slice(1),
      };
    })
    .sort((a, b) => a.key.localeCompare(b.key));
}
