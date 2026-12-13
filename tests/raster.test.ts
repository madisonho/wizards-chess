import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const assets = join(import.meta.dirname, '..', 'assets');
const manifest = JSON.parse(readFileSync(join(assets, 'raster-manifest.json'), 'utf8')) as Record<string, string>;

const filtered = ['board', 'pieces', 'decor', 'fx'].flatMap((dir) =>
  readdirSync(join(assets, dir), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.svg'))
    .map((f) => join(dir, f))
    .filter((f) => readFileSync(join(assets, f), 'utf8').includes('filter="url(')),
);

describe('rendered art', () => {
  it.each(filtered)('%s has a current WebP (else run npm run assets:raster)', (file) => {
    const hash = createHash('sha256').update(readFileSync(join(assets, file), 'utf8')).digest('hex').slice(0, 16);
    expect(manifest[file]).toBe(hash);
    expect(existsSync(join(assets, file.replace(/\.svg$/, '.webp')))).toBe(true);
  });
});
