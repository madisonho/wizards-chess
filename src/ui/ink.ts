// Handwritten ink: lays text out in Hershey's single-stroke script, then moves an
// invisible broad-nib pen along every stroke so the ink grows behind the pen tip.
//
// Pipeline: glyphs → words (strokes joined into continuous pen paths, i-dots, t-bars and
// apostrophes held back until the word is done) → lines → smoothed, densely sampled pen
// paths → a timetable (slower in tight curves, a dwell at cusps, pauses where the pen
// lifts) → per frame, nib quads for everything the pen has passed are appended to SVG
// paths. Freshly laid ink starts darker and settles, spreading a faint bleed.

import { SCRIPT } from './hershey-script';

export interface InkRun {
  text: string;
  /** Size relative to the main text. */
  scale?: number;
  className?: string;
}

interface Pt {
  x: number;
  y: number;
}

interface Glyph {
  w: number;
  s: Pt[][];
  /** Written after the rest of the word (apostrophes). */
  defer?: boolean;
}

const SVG = 'http://www.w3.org/2000/svg';
const LINE = 33; // baseline to baseline, units
const SPACE = 8;
const NIB = 1.7; // broad-nib width, units
const NIB_ANGLE = (38 * Math.PI) / 180;
const HAIR = 0.24; // half-width of the hairline the nib leaves moving along its edge
const STEP = 0.32; // sample spacing along a pen path, units
const CHUNK = 28; // quads per SVG path before it is frozen and a new one started

const parsed = new Map<string, Glyph>();

function glyph(ch: string): Glyph | undefined {
  if (parsed.has(ch)) return parsed.get(ch);
  let g: Glyph | undefined;
  const raw = (c: string) => {
    const src = SCRIPT[c];
    if (!src) return undefined;
    const [w, ...strokes] = src.split(' | ');
    return {
      w: Number(w),
      s: strokes.map((s) => s.split(' ').map((p) => ({ x: Number(p.split(',')[0]), y: Number(p.split(',')[1]) }))),
    };
  };
  const shift = (s: Pt[][], dx: number, skew = 0) => s.map((st) => st.map((p) => ({ x: p.x + dx - p.y * skew, y: p.y })));
  const open = raw('`')!;
  const close = raw("'")!;
  switch (ch) {
    case '“':
      g = { w: 9, s: [...shift(open.s, -3), ...shift(open.s, 1)] };
      break;
    case '”':
      g = { w: 9, s: [...shift(close.s, -2), ...shift(close.s, 2)] };
      break;
    case '‘':
      g = { w: 5, s: shift(open.s, -2) };
      break;
    case '’':
    case "'":
      // Floats over the start of the next letter so the two letters stay joined.
      g = { w: 0, s: shift(close.s, -1), defer: true };
      break;
    case '—':
    case '–':
      g = { w: 17, s: [[{ x: 1, y: -8 }, { x: 5, y: -8.6 }, { x: 11, y: -8.8 }, { x: 16, y: -9.4 }]] };
      break;
    case '!':
    case '?':
    case ':':
    case ';':
      // Hershey's punctuation is upright; lean it with the script.
      g = raw(ch);
      if (g) g = { w: g.w, s: shift(g.s, -1, 0.22) };
      break;
    default:
      g = raw(ch);
  }
  parsed.set(ch, g!);
  return g;
}

// ---- Layout: words of pen paths, wrapped into centred lines ----

interface Word {
  text: string;
  w: number;
  run: number;
  scale: number;
  /** Continuous pen paths in writing order, word-relative units (scaled). */
  paths: Pt[][];
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const last = <T>(a: T[]) => a[a.length - 1];

function layoutWord(text: string, run: number, scale: number): Word {
  const paths: Pt[][] = [];
  const later: Pt[][] = [];
  let pen: Pt[] | null = null;
  let x = 0;
  let bridge = false;
  const chars = [...text];
  chars.forEach((ch, ci) => {
    const g = glyph(ch);
    if (!g) {
      x += SPACE * scale;
      return;
    }
    const place = (s: Pt[]) => s.map((p) => ({ x: x + p.x * scale, y: p.y * scale }));
    const lower = ch >= 'a' && ch <= 'z';
    if (!g.defer && !/\p{L}/u.test(ch)) {
      // Dot the i's and cross the t's before the closing punctuation.
      paths.push(...later.splice(0));
      pen = null;
    }
    let first = true;
    for (const raw of g.s) {
      const s = place(raw);
      if (g.defer) {
        later.push(s);
        continue;
      }
      const small = Math.max(...s.map((p) => dist(p, s[0]))) < 2 * scale;
      if (lower && small) {
        later.push(s); // i and j dots
        continue;
      }
      if (pen && first && bridge) {
        pen.push(...s); // a longer join, past an apostrophe
      } else if (pen && dist(last(pen), s[0]) < 0.75 * scale) {
        pen.push(...s.slice(1)); // letters joined at the baseline
      } else if (pen && !first && continues(pen, s[0], scale)) {
        pen.push(...s); // Hershey splits n, m, u, t, g where a writer retraces
      } else if (pen && !first && lower) {
        later.push(s); // t-bars
      } else {
        pen = [...s];
        paths.push(pen);
      }
      first = false;
    }
    x += g.w * scale;
    // An apostrophe before a tall letter (can’t, I’ll) would sit on its stem; make room.
    bridge = !!g.defer && /[bdfhklt]/.test(chars[ci + 1] ?? '');
    if (bridge) x += 5 * scale;
  });
  return { text, w: x, run, scale, paths: [...paths, ...later] };
}

function continues(pen: Pt[], next: Pt, scale: number): boolean {
  const end = last(pen);
  const gap = dist(end, next);
  if (gap < 4.5 * scale) return true;
  if (gap > 10 * scale || pen.length < 2) return false;
  const prev = pen[pen.length - 2];
  const t = dist(prev, end);
  const cos = ((end.x - prev.x) * (next.x - end.x) + (end.y - prev.y) * (next.y - end.y)) / (t * gap);
  return cos > Math.cos((35 * Math.PI) / 180);
}

interface Placed {
  /** Pen paths in absolute units, in writing order. */
  paths: { pts: Pt[]; run: number; scale: number; word: boolean; runStart: boolean }[];
  /** Where each word sits (left edge, baseline), so selectable text can be laid over it. */
  words: { text: string; x: number; y: number; w: number; scale: number }[];
  width: number;
  height: number;
}

function layout(runs: InkRun[], maxWidth: number): Placed {
  const words = runs.flatMap((r, i) =>
    r.text
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => layoutWord(w, i, r.scale ?? 1)),
  );
  // Greedy wrap; a new run (the attribution) starts after a wider gap.
  const gap = (a: Word, b: Word) => (a.run !== b.run ? SPACE * 2 : SPACE) * b.scale;
  const lineW = (l: Word[]) => l.reduce((sum, w, i) => sum + w.w + (i ? gap(l[i - 1], w) : 0), 0);
  const lines: Word[][] = [[]];
  for (const w of words) {
    const line = last(lines);
    if (line.length && lineW([...line, w]) > maxWidth) lines.push([w]);
    else line.push(w);
  }
  const width = Math.max(...lines.map(lineW)) + 8;
  const paths: Placed['paths'] = [];
  const placedWords: Placed['words'] = [];
  let prevRun = -1;
  lines.forEach((line, li) => {
    let x = (width - lineW(line)) / 2;
    const y = 24 + li * LINE;
    line.forEach((w, i) => {
      if (i) x += gap(line[i - 1], w);
      w.paths.forEach((p, pi) =>
        paths.push({
          pts: p.map((q) => ({ x: q.x + x, y: q.y + y })),
          run: w.run,
          scale: w.scale,
          word: pi === 0,
          runStart: pi === 0 && w.run !== prevRun,
        }),
      );
      placedWords.push({ text: w.text, x, y, w: w.w, scale: w.scale });
      prevRun = w.run;
      x += w.w;
    });
  });
  return { paths, words: placedWords, width, height: 24 + (lines.length - 1) * LINE + 14 };
}

// ---- Smoothing: centripetal Catmull-Rom through Hershey's vertices, split at cusps ----

function smooth(pts: Pt[]): { pts: Pt[]; cusps: number[] } {
  const p = pts.filter((q, i) => i === 0 || dist(q, pts[i - 1]) > 1e-6);
  if (p.length < 2) return { pts: [p[0], { x: p[0].x + 0.01, y: p[0].y }], cusps: [] };
  const pieces: Pt[][] = [[p[0]]];
  for (let i = 1; i < p.length; i++) {
    last(pieces).push(p[i]);
    if (i < p.length - 1) {
      const a = { x: p[i].x - p[i - 1].x, y: p[i].y - p[i - 1].y };
      const b = { x: p[i + 1].x - p[i].x, y: p[i + 1].y - p[i].y };
      const cos = (a.x * b.x + a.y * b.y) / (Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y));
      if (cos < Math.cos((72 * Math.PI) / 180)) pieces.push([p[i]]);
    }
  }
  const out: Pt[] = [];
  const cusps: number[] = [];
  for (const piece of pieces) {
    if (out.length) cusps.push(out.length - 1);
    const n = piece.length;
    const P = (i: number): Pt =>
      i < 0
        ? { x: 2 * piece[0].x - piece[1].x, y: 2 * piece[0].y - piece[1].y }
        : i >= n
          ? { x: 2 * piece[n - 1].x - piece[n - 2].x, y: 2 * piece[n - 1].y - piece[n - 2].y }
          : piece[i];
    for (let i = 0; i < n - 1; i++) {
      const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
      const t1 = Math.sqrt(dist(p0, p1)) || 1e-4;
      const t2 = t1 + (Math.sqrt(dist(p1, p2)) || 1e-4);
      const t3 = t2 + (Math.sqrt(dist(p2, p3)) || 1e-4);
      const steps = Math.max(2, Math.ceil(dist(p1, p2) / STEP));
      for (let k = out.length ? 1 : 0; k <= steps; k++) {
        const t = t1 + ((t2 - t1) * k) / steps;
        const L = (a: Pt, b: Pt, ta: number, tb: number): Pt => ({
          x: ((tb - t) * a.x + (t - ta) * b.x) / (tb - ta),
          y: ((tb - t) * a.y + (t - ta) * b.y) / (tb - ta),
        });
        const a1 = L(p0, p1, 0, t1);
        const a2 = L(p1, p2, t1, t2);
        const a3 = L(p2, p3, t2, t3);
        out.push(L(L(a1, a2, 0, t2), L(a2, a3, t1, t3), t1, t2));
      }
    }
  }
  return { pts: out, cusps };
}

// ---- Timing and nib geometry ----

interface Sample {
  x: number;
  y: number;
  /** Seconds from the start of the whole piece. */
  t: number;
  /** Nib half-width. */
  h: number;
}

interface PenPath {
  run: number;
  samples: Sample[];
}

function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function schedule(placed: Placed, seconds: number): PenPath[] {
  const rand = rng(7);
  type Raw = { run: number; pts: Pt[]; speed: number[]; dwell: Set<number>; pressure: number[]; air: number; pause: number };
  const raws: Raw[] = [];
  let prevEnd: Pt | null = null;
  for (const path of placed.paths) {
    const { pts, cusps } = smooth(path.pts);
    const jitter = 0.88 + rand() * 0.24;
    const phase = rand() * 6;
    const len: number[] = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + dist(pts[i], pts[i - 1]));
    const total = last(len);
    const speed = pts.map((p, i) => {
      if (i === 0) return 1;
      const a = pts[Math.max(0, i - 2)];
      const b = pts[Math.min(pts.length - 1, i + 2)];
      const turn = Math.abs(
        Math.atan2(b.y - p.y, b.x - p.x) - Math.atan2(p.y - a.y, p.x - a.x),
      );
      const curve = Math.min(turn, 2 * Math.PI - turn) / (dist(a, b) || 1);
      const ease = Math.min(1, 0.35 + len[i] / 2.4, 0.5 + (total - len[i]) / 3);
      return jitter * ease * (0.42 + 0.58 / (1 + 2.4 * curve)) * (1 + 0.1 * Math.sin(len[i] * 0.8 + phase));
    });
    const pressure = len.map((s) => {
      const tip = Math.min(1, 0.45 + s / 2.2, 0.62 + (total - s) / 4);
      return path.scale * tip * (1 + 0.08 * Math.sin(s * 0.55 + phase * 2));
    });
    const air = prevEnd ? dist(prevEnd, pts[0]) : 0;
    const pause = !prevEnd ? 0.05 : path.runStart ? 0.34 : path.word ? 0.11 : 0.06;
    raws.push({ run: path.run, pts, speed, dwell: new Set(cusps), pressure, air, pause: pause * (0.8 + rand() * 0.4) });
    prevEnd = last(pts);
  }
  // Write at a natural pace, then scale the whole timetable so the piece takes `seconds`.
  const V = 110; // ink, units per second; the pen moves through the air at 2.2v
  let t = 0;
  const pens = raws.map((r) => {
    t += r.pause + r.air / (2.2 * V);
    const samples = r.pts.map((p, i) => {
      if (i) t += dist(p, r.pts[i - 1]) / (V * r.speed[i]) + (r.dwell.has(i) ? 0.02 : 0);
      return { x: p.x, y: p.y, t, h: (NIB / 2) * r.pressure[i] };
    });
    return { run: r.run, samples };
  });
  const k = seconds / t;
  for (const pen of pens) for (const s of pen.samples) s.t *= k;
  return pens;
}

const DX = Math.cos(NIB_ANGLE);
const DY = -Math.sin(NIB_ANGLE);
const f = (n: number) => Math.round(n * 100) / 100;

/** The two quads the nib sweeps between samples a and b: the broad edge, and a hairline. */
function quads(a: Sample, b: Sample): string {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const nx = (-(b.y - a.y) / len) * HAIR;
  const ny = ((b.x - a.x) / len) * HAIR;
  const quad = (q: number[]) => {
    // Same winding for every quad, so nonzero fill unions them.
    const area = (q[2] - q[0]) * (q[5] - q[1]) - (q[4] - q[0]) * (q[3] - q[1]) + (q[4] - q[0]) * (q[7] - q[1]) - (q[6] - q[0]) * (q[5] - q[1]);
    const o = area < 0 ? [6, 7, 4, 5, 2, 3, 0, 1] : [0, 1, 2, 3, 4, 5, 6, 7];
    return `M${f(q[o[0]])} ${f(q[o[1]])}L${f(q[o[2]])} ${f(q[o[3]])}L${f(q[o[4]])} ${f(q[o[5]])}L${f(q[o[6]])} ${f(q[o[7]])}Z`;
  };
  return (
    quad([a.x + a.h * DX, a.y + a.h * DY, b.x + b.h * DX, b.y + b.h * DY, b.x - b.h * DX, b.y - b.h * DY, a.x - a.h * DX, a.y - a.h * DY]) +
    quad([a.x + nx, a.y + ny, b.x + nx, b.y + ny, b.x - nx, b.y - ny, a.x - nx, a.y - ny])
  );
}

// ---- Rendering ----

export interface InkOptions {
  /** Total writing time, seconds. */
  seconds?: number;
  /** On-screen x-height; the font's x-height is 9 units. */
  xHeightPx?: number;
  maxWidthPx?: number;
  /** Start writing on the next animation frame (default). Otherwise call `drawTo`. */
  autoplay?: boolean;
}

export interface InkWriting {
  svg: SVGSVGElement;
  /** Seconds until the last stroke is finished. */
  duration: number;
  /** Lays down all ink the pen has written by `t` seconds. Only moves forward. */
  drawTo(t: number): void;
}

/**
 * Writes `runs` into `host` as handwriting. The host's existing content should stay in the
 * DOM (visually hidden) for screen readers; the SVG is decorative.
 */
export function writeInk(host: HTMLElement, runs: InkRun[], opts: InkOptions = {}): InkWriting {
  const pxPerUnit = (opts.xHeightPx ?? 12.5) / 9;
  const avail = Math.min(opts.maxWidthPx ?? 760, host.clientWidth || 760);
  const placed = layout(runs, avail / pxPerUnit - 8);
  const pens = schedule(placed, opts.seconds ?? 2.8);
  const duration = last(last(pens).samples).t;

  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'ink');
  svg.setAttribute('viewBox', `0 0 ${f(placed.width)} ${f(placed.height)}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.style.width = `${placed.width * pxPerUnit}px`;
  const groups = runs.map((r) => {
    const g = document.createElementNS(SVG, 'g');
    g.setAttribute('class', `ink-run ${r.className ?? ''}`.trim());
    svg.append(g);
    return g;
  });
  const glow = document.createElementNS(SVG, 'circle');
  glow.setAttribute('class', 'ink-glow');
  glow.setAttribute('r', '4.5');
  const tip = document.createElementNS(SVG, 'circle');
  tip.setAttribute('class', 'ink-tip');
  tip.setAttribute('r', '0.75');
  svg.append(glow, tip);

  // Invisible text stretched over each written word, so the quote can be selected and
  // copied. One <text> per line keeps the spaces between words when copying.
  const text = document.createElementNS(SVG, 'g');
  text.setAttribute('class', 'ink-text');
  const lines = new Map<number, Placed['words']>();
  for (const w of placed.words) lines.set(w.y, [...(lines.get(w.y) ?? []), w]);
  for (const [y, words] of lines) {
    const line = document.createElementNS(SVG, 'text');
    line.setAttribute('y', String(f(y + 4)));
    words.forEach((w, i) => {
      if (i) line.append(' ');
      const span = document.createElementNS(SVG, 'tspan');
      span.setAttribute('x', String(f(w.x)));
      span.setAttribute('font-size', String(f(30 * w.scale)));
      span.setAttribute('textLength', String(f(w.w)));
      span.setAttribute('lengthAdjust', 'spacingAndGlyphs');
      span.textContent = w.text;
      line.append(span);
    });
    text.append(line);
  }
  svg.append(text);
  host.append(svg);

  const newPath = (run: number, fresh: boolean) => {
    const p = document.createElementNS(SVG, 'path');
    if (fresh) p.classList.add('fresh');
    groups[run].append(p);
    return p;
  };

  // Which pen path is being written, how many of its samples are inked, the open chunk.
  let current = 0;
  let drawn = 0;
  let chunk: { el: SVGPathElement; d: string; n: number } | null = null;
  const drying: { el: SVGPathElement; at: number }[] = [];

  const drawTo = (t: number) => {
    while (current < pens.length) {
      const s = pens[current].samples;
      let advanced = false;
      while (drawn + 1 < s.length && s[drawn + 1].t <= t) {
        // A new chunk repeats the previous quad so no seam shows between paths.
        if (!chunk) chunk = { el: newPath(pens[current].run, true), d: drawn ? quads(s[drawn - 1], s[drawn]) : '', n: 0 };
        chunk.d += quads(s[drawn], s[drawn + 1]);
        chunk.n++;
        drawn++;
        advanced = true;
        if (chunk.n >= CHUNK) {
          chunk.el.setAttribute('d', chunk.d);
          drying.push({ el: chunk.el, at: s[drawn].t });
          chunk = null;
        }
      }
      if (advanced && chunk) chunk.el.setAttribute('d', chunk.d);
      if (drawn + 1 < s.length) break;
      if (chunk) drying.push({ el: chunk.el, at: s[drawn].t });
      chunk = null;
      current++;
      drawn = 0;
    }
    // Fresh ink settles a moment after it is laid down.
    while (drying.length && t - drying[0].at > 0.09) drying.shift()!.el.classList.remove('fresh');

    // The pen tip rides the wet end of the stroke and fades while the pen is lifted.
    const pen = pens[Math.min(current, pens.length - 1)];
    const at = pen.samples[Math.min(drawn, pen.samples.length - 1)];
    for (const c of [glow, tip]) {
      c.setAttribute('cx', String(f(at.x)));
      c.setAttribute('cy', String(f(at.y)));
    }
    svg.classList.toggle('writing', current < pens.length && t >= pen.samples[0].t);
    svg.classList.toggle('done', current >= pens.length && !drying.length);
  };

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    drawTo(Infinity);
    drawTo(Infinity);
  } else if (opts.autoplay !== false) {
    let start = -1;
    const frame = (now: number) => {
      if (start < 0) start = now;
      drawTo((now - start) / 1000);
      if (!svg.classList.contains('done')) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
  return { svg, duration, drawTo };
}
