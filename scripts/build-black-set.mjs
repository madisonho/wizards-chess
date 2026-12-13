// Derives the black (slate & emerald) set from the hand-drawn white set by
// swapping palette colours, so both sides always share the same line art.
// Run after editing anything in assets/pieces/white:  npm run assets:black
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../assets/pieces/', import.meta.url).pathname;

// white-set colour -> black-set colour
const PALETTE = {
  '#2b1d0e': '#16120d', // ink
  '#f3ead6': '#a2a8b0', // stone highlight
  '#e2d3b3': '#7c838c', // stone
  '#c4ad85': '#596068', // stone shadow
  '#9b2c2c': '#2f6b4f', // crimson -> emerald
  '#6e1d1d': '#1d4836', // deep crimson -> deep emerald
  '#d4a72c': '#c9d2da', // gold -> silver
};

const pattern = new RegExp(Object.keys(PALETTE).join('|'), 'gi');

for (const file of readdirSync(join(root, 'white')).filter((f) => f.endsWith('.svg'))) {
  const src = readFileSync(join(root, 'white', file), 'utf8');
  const out = src
    .replace(pattern, (hex) => PALETTE[hex.toLowerCase()])
    .replace(/<title>White /, '<title>Black ');
  writeFileSync(join(root, 'black', file), out);
  console.log(`black/${file}`);
}
