// Hand-drawn pieces for the opening scene's unfurl: rolls of parchment outlined in wobbly
// ink, with a spiral curl at each end and hatching along the shadowed side, and the map's
// inked double border. Drawn at the size they will show, so nothing is stretched.
//
// `frame` only changes how each pen line wavers, not what is drawn: cycling through a few
// frames gives the "boiling" line of hand-drawn animation without a costly SVG filter.

const SVG = 'http://www.w3.org/2000/svg';
const INK = '#3a2312';

function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

type Pt = [number, number];

/** A smooth path through `pts`, each nudged by up to `j` so the line wavers like a pen. */
function wobble(pts: Pt[], j: number, rand: () => number, close = false, steady?: (pt: Pt) => boolean): string {
  const p = pts.map((pt) => {
    const [dx, dy] = [(rand() - 0.5) * j, (rand() - 0.5) * j];
    return (steady?.(pt) ? pt : [pt[0] + dx, pt[1] + dy]) as Pt;
  });
  const f = (n: number) => n.toFixed(1);
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 1; i < p.length - 1; i++) {
    const mx = (p[i][0] + p[i + 1][0]) / 2;
    const my = (p[i][1] + p[i + 1][1]) / 2;
    d += `Q${f(p[i][0])} ${f(p[i][1])} ${f(mx)} ${f(my)}`;
  }
  const end = p[p.length - 1];
  return d + `L${f(end[0])} ${f(end[1])}` + (close ? 'Z' : '');
}

/** Points along a straight run, every `step` units. */
function run(x0: number, y0: number, x1: number, y1: number, step: number): Pt[] {
  const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
  return Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n] as Pt);
}

function el<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number>) {
  const e = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

/** A rolled scroll `width` × `height` px. The shaded side faces `shade` (where the light isn't). */
export function drawRoll(width: number, height: number, seed: number, shade: 'up' | 'down', frame = 0): SVGSVGElement {
  const rand = rng(seed);
  const jit = rng(seed * 7919 + frame * 104729 + 1);
  const W = width;
  const H = height;
  const top = 4;
  const bot = H - 4;
  const cy = H / 2;
  const ry = (bot - top) / 2;
  const rx = ry * 0.46; // the end faces, seen nearly edge-on
  const x0 = rx + 3;
  const x1 = W - rx - 3;

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'roll' });
  svg.setAttribute('aria-hidden', 'true');
  const gid = `roll-shade-${seed}-${frame}`;
  const defs = el('defs', {});
  const grad = el('linearGradient', { id: gid, x1: 0, y1: shade === 'down' ? 0 : 1, x2: 0, y2: shade === 'down' ? 1 : 0 });
  for (const [o, c] of [
    [0, '#f4e7c4'],
    [0.38, '#e6d09c'],
    [0.8, '#b7955c'],
    [1, '#8e6c3b'],
  ] as const)
    grad.append(el('stop', { offset: o, 'stop-color': c }));
  defs.append(grad);
  svg.append(defs);

  // The body: a wobbly-edged band of rolled paper.
  const upper = run(x0, top, x1, top, 26);
  const lower = run(x1, bot, x0, bot, 26);
  svg.append(el('path', { d: wobble([...upper, ...lower], 1.4, jit, true), fill: `url(#${gid})` }));

  // Hatching on the shaded side: short diagonal strokes, unevenly spaced and sized.
  let hatch = '';
  for (let x = x0 + 8; x < x1 - 6; x += 3.4 + rand() * 2.6) {
    if (rand() < 0.12) continue;
    const len = 0.32 + rand() * 0.22;
    const [ya, yb] = shade === 'down' ? [bot - 2, bot - 2 - (bot - top) * len] : [top + 2, top + 2 + (bot - top) * len];
    hatch += wobble([[x, ya], [x + 3.2, yb]], 0.8, jit);
  }
  svg.append(el('path', { d: hatch, fill: 'none', stroke: INK, 'stroke-width': 0.8, 'stroke-opacity': 0.55, 'stroke-linecap': 'round' }));

  // The edge of the outermost layer of paper, broken here and there.
  const layerY = shade === 'down' ? top + (bot - top) * 0.3 : bot - (bot - top) * 0.3;
  let layer = '';
  for (let x = x0 + 14; x < x1 - 14; ) {
    const len = 60 + rand() * 180;
    layer += wobble(run(x, layerY + (rand() - 0.5) * 2, Math.min(x1 - 14, x + len), layerY + (rand() - 0.5) * 2, 18), 1.2, jit);
    x += len + 14 + rand() * 40;
  }
  svg.append(el('path', { d: layer, fill: 'none', stroke: INK, 'stroke-width': 0.9, 'stroke-opacity': 0.5, 'stroke-linecap': 'round' }));

  // The outline twice over, a little apart, like a quick sketch gone over again.
  for (const [w, o] of [
    [1.7, 0.95],
    [0.9, 0.45],
  ]) {
    svg.append(el('path', { d: wobble(upper, 1.6, jit), fill: 'none', stroke: INK, 'stroke-width': w, 'stroke-opacity': o, 'stroke-linecap': 'round' }));
    svg.append(el('path', { d: wobble(lower, 1.6, jit), fill: 'none', stroke: INK, 'stroke-width': w, 'stroke-opacity': o, 'stroke-linecap': 'round' }));
  }

  // The curls: an end face at each end with the paper spiralling into its core.
  for (const [cx, dir] of [
    [x0, -1],
    [x1, 1],
  ]) {
    const face: Pt[] = [];
    for (let a = 0; a <= 24; a++) {
      const t = (a / 24) * Math.PI * 2;
      face.push([cx + Math.cos(t) * rx, cy + Math.sin(t) * ry]);
    }
    svg.append(el('path', { d: wobble(face, 1.1, jit, true), fill: '#ead6a4', stroke: INK, 'stroke-width': 1.6, 'stroke-linejoin': 'round' }));
    const spiral: Pt[] = [];
    const turns = 2.6;
    const phase = rand() * Math.PI * 2;
    for (let a = 0; a <= 64; a++) {
      const t = a / 64;
      const r = 0.92 * (1 - t) + 0.08;
      const th = phase + dir * t * turns * Math.PI * 2;
      spiral.push([cx + Math.cos(th) * rx * r, cy + Math.sin(th) * ry * r]);
    }
    svg.append(el('path', { d: wobble(spiral, 0.7, jit), fill: 'none', stroke: INK, 'stroke-width': 1.1, 'stroke-linecap': 'round' }));
    // A loose tail of paper peeling off the curl.
    const tail: Pt[] = [
      [cx + dir * rx * 0.6, shade === 'down' ? top + 2 : bot - 2],
      [cx + dir * rx * 1.5, shade === 'down' ? top - 1 : bot + 1],
      [cx + dir * rx * 2.1, shade === 'down' ? top + 3 : bot - 3],
    ];
    svg.append(el('path', { d: wobble(tail, 0.6, jit), fill: 'none', stroke: INK, 'stroke-width': 1.1, 'stroke-linecap': 'round' }));
  }
  return svg;
}

/** The map's double ink border for one half of the screen: both sides, and the outer edge. */
export function drawBorder(width: number, height: number, edge: 'top' | 'bottom', frame = 0): SVGSVGElement {
  const jit = rng(4241 + frame * 104729 + (edge === 'top' ? 0 : 77));
  const W = width;
  const H = height;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'map-border' });
  svg.setAttribute('aria-hidden', 'true');
  let d = '';
  for (const a of [16, 22]) {
    const outer = edge === 'top' ? a : H - a;
    const inner = edge === 'top' ? H + 30 : -30; // runs on under the roll
    const corners: Pt[] = [
      [a, inner],
      [a, outer],
      [W - a, outer],
      [W - a, inner],
    ];
    const pts: Pt[] = [];
    for (let i = 0; i < 3; i++) pts.push(...run(corners[i][0], corners[i][1], corners[i + 1][0], corners[i + 1][1], 40).slice(i ? 1 : 0));
    // Held straight around the seam, so the two halves' lines meet.
    const seam = edge === 'top' ? H : 0;
    d += wobble(pts, 1.5, jit, false, ([, y]) => Math.abs(y - seam) < 50);
  }
  svg.append(el('path', { d, fill: 'none', stroke: INK, 'stroke-width': 1.3, 'stroke-opacity': 0.85, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  return svg;
}
