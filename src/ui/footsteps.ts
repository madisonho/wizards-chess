// Inked footprints that wander across the opening scene's map, each walker trailed by its
// name, the way people move on the Marauder's Map. Each print soaks in, lingers, then fades.

const SVG = 'http://www.w3.org/2000/svg';

type Pt = [number, number];

export interface Walker {
  name: string;
  /** Four Bézier control points in page fractions (0–1; outside is off the page). */
  path: [Pt, Pt, Pt, Pt];
  /** Delay before the first step, ms. */
  delay?: number;
  /** Keeps the name's baseline within this range of the page, px. */
  labelY?: [number, number];
}

const STRIDE = 26; // px between successive prints
const STEP_MS = 430;
const GAIT = 5.5; // px each foot sits off the line of travel

// A small shoe print pointing up: the sole, then the heel.
const SOLE = 'M0 -11C4 -11 5.2 -6.5 4.4 -2.4C3.8 0.6 2.4 1.8 0 1.8C-2.4 1.8 -3.8 0.6 -4.4 -2.4C-5.2 -6.5 -4 -11 0 -11Z';
const HEEL = 'M0 4.2C2.8 4.2 3.4 6.4 3.1 8.2C2.8 10.2 1.6 11 0 11C-1.6 11 -2.8 10.2 -3.1 8.2C-3.4 6.4 -2.8 4.2 0 4.2Z';

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

function bezier([a, b, c, d]: Pt[], t: number): Pt {
  const u = 1 - t;
  return [
    u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
    u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1],
  ];
}

/** Evenly spaced points (with heading) along the walker's path, in px. */
function steps(path: Pt[], w: number, h: number): { x: number; y: number; angle: number }[] {
  const pts = path.map(([x, y]) => [x * w, y * h] as Pt);
  const dense: Pt[] = Array.from({ length: 400 }, (_, i) => bezier(pts, i / 399));
  const out: { x: number; y: number; angle: number }[] = [];
  let since = STRIDE;
  for (let i = 1; i < dense.length; i++) {
    const [x0, y0] = dense[i - 1];
    const [x1, y1] = dense[i];
    since += Math.hypot(x1 - x0, y1 - y0);
    if (since < STRIDE) continue;
    since = 0;
    out.push({ x: x1, y: y1, angle: Math.atan2(y1 - y0, x1 - x0) });
  }
  return out;
}

/**
 * Starts the walkers in `layer` (an SVG the size of the page). `pace` multiplies every
 * duration (the CSS fade reads --pace). Returns a stop function.
 */
export function walk(layer: SVGSVGElement, walkers: Walker[], pace = 1): () => void {
  const timers: number[] = [];
  const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms * pace));
  const { width: w, height: h } = layer.getBoundingClientRect();
  layer.setAttribute('viewBox', `0 0 ${w} ${h}`);

  for (const walker of walkers) {
    const trail = steps(walker.path, w, h);
    const label = document.createElementNS(SVG, 'text');
    label.setAttribute('class', 'step-name');
    label.textContent = walker.name;
    layer.append(label);
    let i = 0;
    const step = () => {
      if (i >= trail.length) {
        // Off the page; come round again after a pause.
        i = 0;
        label.classList.remove('on');
        later(step, 1800);
        return;
      }
      const s = trail[i];
      const side = i % 2 ? 1 : -1;
      const nx = -Math.sin(s.angle);
      const ny = Math.cos(s.angle);
      const x = s.x + nx * GAIT * side;
      const y = s.y + ny * GAIT * side;
      const deg = (s.angle * 180) / Math.PI + 90;
      const print = document.createElementNS(SVG, 'g');
      print.setAttribute('class', 'step');
      print.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${deg.toFixed(1)})`);
      for (const d of [SOLE, HEEL]) {
        const p = document.createElementNS(SVG, 'path');
        p.setAttribute('d', d);
        print.append(p);
      }
      layer.insertBefore(print, label);
      later(() => print.remove(), 3200);
      // The name rides beside the newest print.
      // It stays on the page even while the print is coming on or going off.
      const half = label.getComputedTextLength() / 2;
      const [minY, maxY] = walker.labelY ?? [16, h - 8];
      label.setAttribute('x', clamp(s.x + nx * 30, half + 8, w - half - 8).toFixed(1));
      label.setAttribute('y', clamp(s.y + ny * 30, minY, maxY).toFixed(1));
      label.classList.add('on');
      i++;
      later(step, STEP_MS);
    };
    later(step, walker.delay ?? 0);
  }
  return () => timers.forEach(clearTimeout);
}
