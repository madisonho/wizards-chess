// Renders the SVGs that use an SVG filter (the ink wobble) to WebP beside them, using
// Chromium. Safari, and so every iPhone, draws filtered SVGs at 1x and blurs them; assets.ts
// prefers these images. The hashes in raster-manifest.json let tests/raster.test.ts notice
// an SVG edited without running this again (npm run assets:raster).

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const assets = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const manifestPath = join(assets, 'raster-manifest.json');

// How many image pixels per SVG unit. Pieces get the most: the camera closes in on them.
const SCALES = { board: 2.5, pieces: 4, decor: 3, fx: 3 };

const files = Object.keys(SCALES).flatMap((dir) =>
  readdirSync(join(assets, dir), { recursive: true })
    .filter((f) => f.endsWith('.svg'))
    .map((f) => ({ path: join(assets, dir, f), scale: SCALES[dir] })),
);

const browser = await chromium.launch();
const manifest = {};
for (const { path, scale } of files) {
  const svg = readFileSync(path, 'utf8');
  if (!svg.includes('filter="url(')) continue;
  const [, w, h] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  const context = await browser.newContext({
    viewport: { width: Math.ceil(w), height: Math.ceil(h) },
    deviceScaleFactor: scale,
  });
  const page = await context.newPage();
  await page.goto(`file://${path}`);
  const png = await page.screenshot({ omitBackground: true });
  // Encoded from a blank page: an SVG document can't make a canvas.
  await page.goto('about:blank');
  const data = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d').drawImage(img, 0, 0);
    return canvas.toDataURL('image/webp', 0.92);
  }, png.toString('base64'));
  writeFileSync(path.replace(/\.svg$/, '.webp'), Buffer.from(data.split(',')[1], 'base64'));
  manifest[relative(assets, path)] = createHash('sha256').update(svg).digest('hex').slice(0, 16);
  await context.close();
}
await browser.close();
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Rendered ${Object.keys(manifest).length} images`);
