// The opening scene, after the Marauder's Map: a blank, crumpled map fills the screen, a
// wand (the cursor) taps the page, and the scene's lines bleed up through the paper in ink while
// footprints wander the margins. Then the ink sinks away and the map rolls open on the
// board. It plays silently.

import '../styles/intro.css';
import { assetUrl } from '../assets';
import { walk, type Walker } from './footsteps';
import { writeInk } from './ink';
import { drawBorder, drawRoll } from './scroll-roll';

type Speaker = 'Ron' | 'Harry' | 'Hermione';

const LINES: { who: Speaker; text: string }[] = [
  { who: 'Harry', text: 'No, Ron, no.' },
  { who: 'Hermione', text: 'What is it?' },
  { who: 'Harry', text: 'He’s going to sacrifice himself.' },
  { who: 'Hermione', text: 'No, you can’t. There must be another way.' },
  { who: 'Ron', text: 'That’s chess. You’ve got to make some sacrifices.' },
];

/** Multiplies every duration in the scene, here and (as --pace) in intro.css: 0.5 is twice as fast. */
const PACE = 0.5;

const BLEED_MS = 1900; // how long a line takes to soak in (matches .bleed in intro.css)

const MIN_X_HEIGHT = 8; // the smallest handwriting, px
const FRAME_PX = 28; // the inked border, in from the edge of the page
const STRIP_PX = 36; // the least paper a line of footprints needs
const NAMED_STRIP_PX = 56; // ...and with a name beside it

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms * PACE));

export interface IntroOptions {
  /** Runs as the map starts to open on the board. */
  onReveal?: () => void;
  /** Runs once the board is uncovered. */
  onDone?: () => void;
}

/** Plays the opening scene over the page. */
export function playIntro(opts: IntroOptions = {}) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.createElement('div');
  root.className = 'intro';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Opening scene');
  root.style.setProperty('--pace', String(PACE));
  root.style.setProperty('--crumpled', `url("${assetUrl('textures/crumpled')}")`);
  root.innerHTML = `
    <div class="intro-half intro-top"><div class="intro-paper"></div><div class="intro-shade"></div><div class="intro-roller"></div></div>
    <div class="intro-half intro-bottom"><div class="intro-paper"></div><div class="intro-shade"></div><div class="intro-roller"></div></div>
    <svg class="intro-steps" aria-hidden="true"></svg>
    <div class="intro-page">
      <div class="intro-hint"><p>I solemnly swear that I am up to no good</p><span class="intro-hint-tap" aria-hidden="true"></span></div>
      <h2 class="intro-title">Wizard’s Chess</h2>
      <div class="intro-lines"></div>
    </div>
    <div class="intro-tap" aria-hidden="true"></div>
    <img class="intro-wand" alt="" src="${assetUrl('decor/wand')}" />
    <button type="button" class="intro-skip">Skip <span aria-hidden="true">›</span></button>`;
  const q = <T extends Element>(sel: string) => root.querySelector(sel) as T;
  const lines = q<HTMLElement>('.intro-lines');
  const title = q<HTMLElement>('.intro-title');
  const skipBtn = q<HTMLButtonElement>('.intro-skip');

  document.documentElement.classList.add('intro-open');
  window.scrollTo(0, 0);
  document.body.append(root);

  const rows = LINES.map((line) => {
    const row = document.createElement('div');
    row.className = 'intro-line';
    row.innerHTML = `<p class="intro-who">${line.who}</p><p class="intro-said"><span class="intro-sr">${line.who}: ${line.text}</span></p>`;
    lines.append(row);
    return { row, line };
  });

  // Every line is inked up front, fully written but invisible until it bleeds in, in the
  // largest hand that fits the page (narrow pages wrap the lines, so it can take a few tries).
  const inkLines = () => {
    const page = q<HTMLElement>('.intro-page');
    const style = getComputedStyle(page);
    const room = page.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const width = lines.clientWidth;
    for (let xHeight = Math.min(13, Math.max(9.5, width / 42)); ; xHeight -= 0.5) {
      for (const { row, line } of rows) {
        const said = row.querySelector('.intro-said') as HTMLElement;
        said.querySelector('.ink')?.remove();
        const ink = writeInk(said, [{ text: line.text }], { autoplay: false, xHeightPx: xHeight, maxWidthPx: width });
        ink.drawTo(Infinity);
        ink.drawTo(Infinity); // a second pass lets the fresh ink settle to its dry colour
      }
      if (xHeight <= MIN_X_HEIGHT || title.offsetHeight + parseFloat(style.rowGap) + lines.offsetHeight <= room) break;
    }
  };

  // The wand is the cursor: its tip (in the drawing, 172,27 of its 200×90) sits on the
  // pointer, and a click taps the map there and starts the scene.
  const wand = q<HTMLImageElement>('.intro-wand');
  const tap = q<HTMLElement>('.intro-tap');
  const pointTo = (x: number, y: number) => {
    const scale = wand.getBoundingClientRect().width / 200;
    wand.style.translate = `${x - 172 * scale}px ${y - 27 * scale}px`;
  };
  const onMove = (e: PointerEvent) => {
    pointTo(e.clientX, e.clientY);
    root.classList.toggle('pointing', e.pointerType === 'mouse' || e.pointerType === 'pen');
  };
  const onDown = (e: PointerEvent) => {
    if (unfurling || (e.target as Element).closest('.intro-skip')) return;
    pointTo(e.clientX, e.clientY);
    root.classList.add('pointing');
    wand.classList.remove('dip');
    tap.classList.remove('on');
    void wand.offsetWidth; // restart both animations
    wand.classList.add('dip');
    tap.style.left = `${e.clientX}px`;
    tap.style.top = `${e.clientY}px`;
    tap.classList.add('on');
    void perform();
  };
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointerleave', () => root.classList.remove('pointing'));

  // The map's rolls and border, drawn in a few slightly different pen passes; cycling them
  // gives hand-drawn animation's "boiling" line.
  const BOIL = 3;
  let sets: Element[][] = [];
  const drawFrame = () => {
    sets = [];
    root.style.setProperty('--half', `${root.clientHeight / 2}px`);
    root.querySelectorAll<HTMLElement>('.intro-paper').forEach((p, i) => {
      p.replaceChildren();
      sets.push(Array.from({ length: BOIL }, (_, f) => p.appendChild(drawBorder(p.clientWidth, p.clientHeight, i ? 'bottom' : 'top', f))));
    });
    root.querySelectorAll<HTMLElement>('.intro-roller').forEach((r, i) => {
      r.replaceChildren();
      sets.push(Array.from({ length: BOIL }, (_, f) => r.appendChild(drawRoll(r.clientWidth, r.clientHeight, 17 + i * 31, 'down', f))));
    });
  };
  let pass = 0;
  const showPass = () => sets.forEach((set) => set.forEach((e, i) => e.classList.toggle('on', i === pass)));
  const boil = reduced ? 0 : window.setInterval(() => ((pass = (pass + 1) % BOIL), showPass()), 130);

  let stopWalking = () => {};
  const startWalking = () => {
    const layer = q<SVGSVGElement>('.intro-steps');
    layer.replaceChildren();
    stopWalking = walk(layer, walkers(), PACE);
  };

  // Wide pages walk the side margins. On narrow ones the lines fill the width, so the
  // footprints keep to the strips of paper above and below them.
  const walkers = (): Walker[] => {
    const w = root.clientWidth;
    const h = root.clientHeight;
    if (w >= 900)
      return [
        { name: 'Harry Potter', path: [[0.07, 1.06], [0.18, 0.68], [0.02, 0.36], [0.17, -0.06]], delay: 300 },
        { name: 'Ron Weasley', path: [[0.93, -0.06], [0.8, 0.3], [0.99, 0.62], [0.85, 1.06]], delay: 1500 },
        { name: 'Hermione Granger', path: [[1.06, 0.93], [0.7, 0.96], [0.35, 0.9], [-0.06, 0.94]], delay: 2400 },
      ];
    const top = root.getBoundingClientRect().top;
    const strip = (from: number, to: number) => ({ from, to, room: to - from });
    const above = strip(FRAME_PX, title.getBoundingClientRect().top - top - 6);
    const below = strip(lines.getBoundingClientRect().bottom - top + 6, h - FRAME_PX);
    const crossing = (name: string, s: ReturnType<typeof strip>, rightward: boolean, shift: number, delay: number): Walker => {
      const y = (s.from + s.to) / 2 + shift;
      const [from, to] = rightward ? [-0.08, 1.08] : [1.08, -0.08];
      const at = (x: number, wave: number): [number, number] => [x, (y + wave) / h];
      return {
        name: s.room >= NAMED_STRIP_PX ? name : '',
        path: [at(from, 0), at((2 * from + to) / 3, 4), at((from + 2 * to) / 3, -4), at(to, 0)],
        delay,
        labelY: [s.from + 12, s.to - 2],
      };
    };
    const out: Walker[] = [];
    if (above.room >= STRIP_PX) out.push(crossing('Harry Potter', above, true, 0, 300));
    if (below.room >= STRIP_PX) out.push(crossing('Hermione Granger', below, false, 0, 1200));
    const roomier = above.room > below.room ? above : below;
    if (roomier.room >= 2 * STRIP_PX) {
      const lane = roomier.room / 4;
      out.forEach((walker) => {
        if (walker.labelY?.[0] === roomier.from + 12) walker.path = walker.path.map(([x, y]) => [x, y + lane / h]) as Walker['path'];
      });
      out.push(crossing('Ron Weasley', roomier, roomier === below, -lane, 2400));
    }
    return out;
  };

  // The page's real size can come late (before the styles apply, or as a phone's toolbar
  // settles or it turns), so everything drawn to measure is drawn again whenever it changes.
  let drawnFor = '';
  const fitToPage = () => {
    const size = `${root.clientWidth}x${root.clientHeight}`;
    if (finished || size === drawnFor) return;
    drawnFor = size;
    drawFrame();
    showPass();
    inkLines();
    if (started && !unfurling && !reduced) {
      stopWalking();
      startWalking();
    }
  };
  const watcher = new ResizeObserver(fitToPage);

  let finished = false;
  let started = false;
  let unfurling = false;
  fitToPage();
  watcher.observe(root);
  // The title's font arriving can change how much room the lines have.
  void document.fonts?.ready.then(() => {
    if (!finished) inkLines();
  });

  const finish = () => {
    if (finished) return;
    finished = true;
    clearInterval(boil);
    watcher.disconnect();
    stopWalking();
    root.remove();
    document.documentElement.classList.remove('intro-open');
    document.removeEventListener('keydown', onKey);
    opts.onDone?.();
  };

  // "Mischief managed": the ink sinks back into the paper, then the map rolls open.
  const unfurl = async () => {
    if (unfurling) return;
    unfurling = true;
    stopWalking();
    root.classList.add('unfurl');
    if (reduced) {
      opts.onReveal?.();
      await wait(700);
      return finish();
    }
    await wait(1000); // the ink fades and the rolls appear at the seam
    root.classList.add('open');
    opts.onReveal?.();
    await wait(2100);
    finish();
  };

  const perform = async () => {
    if (started || unfurling) return;
    started = true;
    if (!reduced) startWalking();
    root.classList.add('tapped');
    title.classList.add('bleed');
    await wait(reduced ? 500 : 1100);
    for (const { row, line } of rows) {
      if (unfurling) return;
      row.classList.add('bleed');
      await wait(reduced ? 900 : Math.max(1700, 900 + line.text.length * 45));
    }
    if (unfurling) return;
    await wait(reduced ? 1500 : BLEED_MS + 1600);
    void unfurl();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') void unfurl();
    // Enter or Space on the map (not on Skip) taps it from the keyboard.
    else if ((e.key === 'Enter' || e.key === ' ') && document.activeElement !== skipBtn) void perform();
  };

  skipBtn.addEventListener('click', () => void unfurl());
  document.addEventListener('keydown', onKey);
  // Ready for the keyboard, where there is one; on a touch screen this only draws a focus ring.
  if (matchMedia('(hover: hover)').matches) skipBtn.focus();
}
