// Capture choreography: the attacker marches up to
// its victim, winds up in its attack pose, strikes in its own way, and the
// victim cracks and breaks apart into stone shards and dust before the
// attacker steps into the square.
//
//   pawn    spear thrust        knight  rears up and crashes down
//   rook    battering-ram slam  bishop  bolt from the crook
//   queen   arcing spell        king    sword slash

import type { Color, Move, PieceSymbol } from 'chess.js';
import { assetUrl, pieceUrl } from '../assets';
import { sfx } from './sfx';

interface Point {
  x: number;
  y: number;
}

export interface CaptureScene {
  move: Move;
  attacker: HTMLElement;
  victim: HTMLElement;
  /** Square centres in grid pixels. */
  victimAt: Point;
  landAt: Point;
  /** Square size in px. */
  size: number;
  pieceLayer: HTMLElement;
  fxLayer: HTMLElement;
  /** The element that shakes on heavy blows. */
  shake: HTMLElement;
}

/** What the shared camera, crack and debris helpers need: a piece breaking at a spot. */
type Stage = Omit<CaptureScene, 'move' | 'attacker'>;

/** Which way each attack drawing faces; the other way is a mirror image. */
const FACES: Record<PieceSymbol, 1 | -1> = { p: 1, n: -1, b: 1, r: 1, q: 1, k: 1 };

// Slow motion: every duration and pause in a capture goes through T(), and the
// strike plays at SLOW_MO times its normal length while the camera is close.
const SLOW_MO = 2.4;
let tempo = 1;
// The queen's whole capture, camera included, plays at twice the speed of the others.
const QUEEN_PACE = 0.5;
let pace = 1;
const T = (ms: number) => ms * tempo * pace;

const wait = (ms: number) => new Promise((r) => setTimeout(r, T(ms)));
const done = (a: Animation) => a.finished.then(
  () => {},
  () => {},
);

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Plays the whole capture. Resolves once the attacker stands on its new square. */
export async function playCapture(s: CaptureScene): Promise<void> {
  const { move, attacker, size } = s;
  tempo = 1;
  pace = move.piece === 'q' ? QUEEN_PACE : 1;
  const img = attacker.querySelector('img')!;
  const half = size / 2;
  const start = topLeftOf(attacker, s.pieceLayer);
  const startC = { x: start.x + half, y: start.y + half };

  if (reducedMotion()) {
    // A short, still version: step in while the victim fades.
    sfx.crack();
    s.victim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T(180), fill: 'forwards' });
    await done(
      attacker.animate([{ transform: px(start) }, { transform: px(sub(s.landAt, half)) }], { duration: T(200), easing: 'ease-out' }),
    );
    s.victim.remove();
    return;
  }

  // Direction of attack, and the drawing's facing.
  const dx = s.victimAt.x - startC.x;
  const dy = s.victimAt.y - startC.y;
  const dist = Math.hypot(dx, dy) || 1;
  const dir = { x: dx / dist, y: dy / dist };
  const side = Math.abs(dir.x) > 0.15 ? (Math.sign(dir.x) as 1 | -1) : 1;
  const mirror = side * FACES[move.piece] < 0 ? 'scaleX(-1)' : '';

  attacker.style.zIndex = '95';
  s.victim.style.zIndex = '60';
  img.style.transformOrigin = '50% 90%';
  img.style.transform = mirror;

  // 1. March up to striking distance. Ranged pieces stop further back.
  const ranged = move.piece === 'q' || move.piece === 'b';
  const reach = ranged ? Math.min(1.4, Math.max(0.9, dist / size - 0.2)) : 0.9;
  // The queen casts from the middle of a square: the one just short of her victim (her own if she's adjacent).
  const step = { x: Math.sign(Math.round(dx / size)), y: Math.sign(Math.round(dy / size)) };
  const stage =
    move.piece === 'q'
      ? { x: s.victimAt.x - step.x * size, y: s.victimAt.y - step.y * size }
      : { x: s.victimAt.x - dir.x * reach * size, y: s.victimAt.y - dir.y * reach * size };
  const travel = Math.hypot(stage.x - startC.x, stage.y - startC.y);
  // The camera closes in on the fight while the attacker marches up.
  const camera = zoomIn(s, stage, travel > size * 0.1 ? 0 : 1);
  if (travel > size * 0.1) await approach(attacker, startC, stage, half, size, move.piece);
  attacker.style.transform = px(sub(stage, half));
  await camera;

  // 2. Wind up in the attack pose, now in slow motion.
  tempo = SLOW_MO;
  // The rook rolls as itself, so it keeps its tower drawing; the rest swap to their attack pose.
  if (move.piece === 'r') img.style.transform = '';
  else img.src = pieceUrl(move.color, move.piece, 'attack');
  sfx.whoosh();
  await windUp(attacker, img, stage, dir, half, size, move.piece, mirror);

  // 3. Strike.
  await strike(s, img, stage, dir, half, mirror);

  // 4. The victim cracks, then shatters. The queen's spell turns it to dust instead.
  if (move.piece === 'q') {
    await disintegrate(s, dir);
  } else if (move.piece === 'r') {
    sfx.crack();
    void shatter(s, dir); // already crushed flat by the roll
  } else {
    sfx.crack();
    await crack(s);
    void shatter(s, dir);
  }

  // 5. Back to the idle pose and into the square, at full speed as the camera pulls back.
  await wait(140);
  tempo = 1;
  // A promotion follows straight on, so the camera stays close for it.
  const pullBack = move.promotion ? Promise.resolve() : zoomOut(s);
  img.src = pieceUrl(move.color, move.piece);
  if (move.piece === 'r') {
    // Spring back upright.
    const lying = img.style.transform;
    img.style.transform = '';
    void img.animate([{ transform: lying }, { transform: `rotate(${rollSign(dir) * 345}deg)`, offset: 0.7 }, { transform: `rotate(${rollSign(dir) * 360}deg)` }], {
      duration: T(320),
      easing: 'ease-out',
    });
  }
  const settle = attacker.animate(
    [{ transform: attacker.style.transform }, { transform: px(sub(s.landAt, half)) }],
    { duration: T(260), easing: 'cubic-bezier(.3,.7,.4,1)' },
  );
  attacker.style.transform = px(sub(s.landAt, half));
  await Promise.all([done(settle), pullBack]);
  img.style.transform = '';
}

export interface PromotionScene {
  /** The promoting piece's node, already on its last square and still drawn as a pawn. */
  piece: HTMLElement;
  color: Color;
  promotion: PieceSymbol;
  /** Square centre in grid pixels. */
  at: Point;
  size: number;
  pieceLayer: HTMLElement;
  fxLayer: HTMLElement;
  shake: HTMLElement;
}

/**
 * Promotion: the camera closes in on the pawn, it trembles with gathering
 * light, cracks and crumbles into a heap of rubble, and the new piece rises
 * out of the heap in a burst of gold. Resolves with the new piece in place.
 */
export async function playPromotion(p: PromotionScene): Promise<void> {
  const { piece, size, at } = p;
  const img = piece.querySelector('img')!;
  tempo = 1;
  pace = 1;
  if (reducedMotion()) {
    img.src = pieceUrl(p.color, p.promotion);
    await done(img.animate([{ filter: 'brightness(2.2) drop-shadow(0 0 12px #f5d27a)' }, { filter: 'none' }], { duration: 400, easing: 'ease-out' }));
    return;
  }

  // The pawn's stand-in does the crumbling, so the real node can become the new piece.
  const pawn = piece.cloneNode(true) as HTMLElement;
  pawn.style.zIndex = '60';
  p.pieceLayer.append(pawn);
  img.style.visibility = 'hidden';
  img.src = pieceUrl(p.color, p.promotion);
  const s: Stage = {
    victim: pawn,
    victimAt: at,
    landAt: at,
    size,
    pieceLayer: p.pieceLayer,
    fxLayer: p.fxLayer,
    shake: p.shake,
  };

  // 1. Close in, while the pawn starts to glow and tremble.
  const pawnImg = pawn.querySelector('img') as HTMLElement;
  const glow = pawnImg.animate(
    [{ filter: 'none' }, { filter: 'sepia(.6) saturate(1.8) brightness(1.35) drop-shadow(0 0 10px #f5d27a)' }],
    { duration: 900, easing: 'ease-in', fill: 'forwards' },
  );
  const t = pawn.style.transform;
  const tremble = pawn.animate(
    Array.from({ length: 13 }, (_, i) => ({ transform: `${t} translateX(${i === 0 || i === 12 ? 0 : (i % 2 ? 1 : -1) * (1 + i * 0.25)}%)` })),
    { duration: 900, easing: 'ease-in' },
  );
  sfx.whoosh(0.2);
  await Promise.all([zoomIn(s, at, 0), done(glow), done(tremble)]);
  glow.cancel();

  // 2. In slow motion it cracks and crumbles into a heap.
  tempo = SLOW_MO * 0.75;
  sfx.crack();
  await crack(s);
  quake(p.shake, size * 0.05);
  const heap = rubble(s, p.color);
  void shatter(s, { x: 0, y: -1 });
  await wait(700);

  // 3. A beat of stillness, then light wells up through the stones.
  tempo = 1;
  await wait(250);
  sfx.dissolve();
  burst(s, { x: at.x, y: at.y + size * 0.2 }, 0.9);
  for (let i = 0; i < 26; i++) {
    setTimeout(() => mote(p.fxLayer, at.x + (Math.random() - 0.5) * size * 0.7, at.y + size * 0.3, ['#fff4cf', '#f5d27a', '#d4a72c'], (Math.random() - 0.5) * 0.4, size), i * 30);
  }

  // 4. The new piece rises out of the rubble, which tumbles off its sides.
  img.style.visibility = '';
  const rise = img.animate(
    [
      { transform: 'translateY(85%)', clipPath: 'inset(0 0 85% 0)', filter: 'brightness(2.4) drop-shadow(0 0 14px #f5d27a)' },
      { transform: 'translateY(-6%)', clipPath: 'inset(0 0 0 0)', filter: 'brightness(1.6) drop-shadow(0 0 12px #f5d27a)', offset: 0.75 },
      { transform: 'translateY(0)', clipPath: 'inset(0 0 0 0)', filter: 'none' },
    ],
    { duration: 1100, easing: 'cubic-bezier(.3,.6,.3,1)' },
  );
  setTimeout(() => heap.scatter(), 450);
  await done(rise);
  sfx.thud();
  quake(p.shake, size * 0.04);
  dustBurst(s, 3);

  await wait(220);
  await zoomOut(s);
}

export interface SurrenderScene {
  /** The mated king's node, still holding his sword. */
  king: HTMLElement;
  color: Color;
  /** Square centre in grid pixels. */
  at: Point;
  size: number;
  pieceLayer: HTMLElement;
  fxLayer: HTMLElement;
  shake: HTMLElement;
}

// The sword turns about its tip, which rests just in front of the king, and falls straight
// at the viewer. The board is seen from above, so a tilt of `lean` degrees is drawn by
// squashing the drawing's height: it shortens, passes end-on, then lies pointing down the
// screen, hilt nearest and a little larger.
const SWORD_SLIP = 3; // percent of the image box the tip drops onto when he lets go
const GROUND_VIEW = 0.62; // how long the sword looks lying on the board, against standing
const swordPose = (lean: number, slip = SWORD_SLIP) => {
  const a = (lean * Math.PI) / 180;
  return `translateY(${slip}%) scale(${1 + 0.25 * Math.sin(a)}, ${Math.cos(a) - GROUND_VIEW * Math.sin(a)})`;
};
const swordLying = (lift = 0) => swordPose(90 - lift);

function swordImage(color: Color): HTMLImageElement {
  const sword = document.createElement('img');
  sword.src = pieceUrl(color, 'k', 'sword');
  sword.alt = '';
  return sword;
}

/** The sword goes in a holder that carries its shadow, so the shadow stays below it as it turns. */
function holdSword(king: HTMLElement, sword: HTMLImageElement) {
  const holder = document.createElement('div');
  holder.className = 'king-sword';
  holder.append(sword);
  king.append(holder);
}

/** Draw a king who has already given up: empty hands, sword lying at his feet. */
export function layDownSword(king: HTMLElement, color: Color): void {
  king.querySelector('img')!.src = pieceUrl(color, 'k', 'unarmed');
  const sword = swordImage(color);
  sword.style.transform = swordLying();
  holdSword(king, sword);
}

/**
 * Checkmate: the camera closes in on the beaten king, he shudders and parts his
 * hands, and his sword slips, wavers on its tip, falls straight forward and clangs flat
 * at his feet. Resolves with the king left as layDownSword draws him.
 */
export async function playSurrender(p: SurrenderScene): Promise<void> {
  const { king, color, at } = p;
  const holding = king.querySelector('img')!;
  tempo = 1;
  pace = 1;

  const sword = swordImage(color);
  const unarmed = holding.cloneNode() as HTMLImageElement;
  unarmed.src = pieceUrl(color, 'k', 'unarmed');
  await Promise.all([sword, unarmed].map((i) => i.decode().catch(() => {})));

  if (reducedMotion()) {
    sfx.clang();
    holding.src = unarmed.src;
    sword.style.transform = swordLying();
    holdSword(king, sword);
    await done(sword.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: 'ease-out' }));
    return;
  }

  const s: Stage = { victim: king, victimAt: at, landAt: at, size: p.size, pieceLayer: p.pieceLayer, fxLayer: p.fxLayer, shake: p.shake };
  const gone = () => !king.isConnected; // a new game replaced the position

  // 1. Close in while he shudders, sword still in hand.
  const shudder = holding.animate(
    [0, -0.7, 0.7, -0.9, 0.9, -0.6, 0.6, 0].map((x) => ({ transform: `translateX(${x}%)` })),
    { duration: T(900), easing: 'ease-in-out' },
  );
  await Promise.all([zoomIn(s, at, 0), done(shudder)]);
  await wait(120);

  if (!gone()) {
    // 2. He lets go: the hands part and the sword slips down onto its tip.
    king.insertBefore(unarmed, holding);
    holdSword(king, sword);
    void done(holding.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T(240), easing: 'ease-out', fill: 'forwards' })).then(() => holding.remove());
    sword.style.transform = swordPose(0);
    await done(sword.animate([{ transform: swordPose(0, 0) }, { transform: swordPose(0) }], { duration: T(210), easing: 'cubic-bezier(.55,.06,.85,.4)' }));
    sfx.tap();
    await wait(260);
  }

  if (!gone()) {
    // 3. It wavers on its tip, undecided.
    const waver = [0, -4, 5, -3, 9, 0].map((lean) => ({ transform: swordPose(lean) }));
    await done(sword.animate(waver, { duration: T(1000), easing: 'ease-in-out' }));
  }

  if (!gone()) {
    // 4. Forward it comes, in slow motion, gathering speed like anything tipping over.
    tempo = SLOW_MO;
    sfx.whoosh(0.3);
    sword.style.transform = swordLying();
    const fall = Array.from({ length: 25 }, (_, i) => ({ transform: swordPose(90 * (i / 24) ** 2.4) }));
    await done(sword.animate(fall, { duration: T(420) }));
    tempo = 1;
  }

  if (!gone()) {
    // 5. Metal on stone: it bounces once, rattles and lies still.
    sfx.clang();
    quake(p.shake, 5);
    dustBurst(s, 3);
    const bounce = [0, 14, 0, 5, 0, 1.5, 0].map((lift) => ({ transform: swordLying(lift) }));
    void wait(170).then(() => sfx.clang(0.5));
    void wait(300).then(() => sfx.clang(0.25));
    await done(sword.animate(bounce, { duration: T(400), easing: 'ease-out' }));
    await wait(750);
  }

  tempo = 1;
  await zoomOut(s);
}

/** Pull the camera back if a capture left it close for a promotion that won't play now. */
export function releaseCamera(board: HTMLElement): void {
  if (board.style.transform) void zoomOut({ shake: board });
}

/** A heap of shards that settles round the pawn's feet and later tumbles away. */
function rubble(s: Stage, color: Color) {
  const { victimAt: at, size } = s;
  const main = assetUrl(color === 'w' ? 'fx/shard-light' : 'fx/shard-dark');
  const alt = assetUrl(color === 'w' ? 'fx/shard-dark' : 'fx/shard-light');
  const stones: { node: HTMLImageElement; x: number; rot: number }[] = [];
  const baseY = at.y + size * 0.36;
  for (let i = 0; i < 14; i++) {
    const front = i % 2 === 0;
    const spread = (Math.random() - 0.5) * size * (front ? 0.75 : 0.6);
    const sz = size * (0.16 + Math.random() * 0.14) * (1 - Math.abs(spread) / size);
    const y = baseY - Math.random() * size * 0.12 * (1 - Math.abs(spread) / (size * 0.4)) - (front ? 0 : size * 0.06);
    const rot = (Math.random() - 0.5) * 140;
    const node = document.createElement('img');
    node.src = i % 3 === 2 ? alt : main;
    node.alt = '';
    node.className = 'bit';
    Object.assign(node.style, { left: `${at.x + spread}px`, top: `${y}px`, width: `${sz}px`, height: `${sz}px`, zIndex: front ? '' : '59' });
    // Stones in front cover the rising piece; those behind sit under it.
    (front ? s.fxLayer : s.pieceLayer).append(node);
    void node.animate(
      [
        { transform: `translate(-50%, calc(-50% - ${size * 0.5}px)) rotate(0)`, opacity: 0 },
        { transform: `translate(-50%, -50%) rotate(${rot}deg)`, opacity: 1 },
      ],
      { duration: T(380 + Math.random() * 260), delay: T(Math.random() * 180), easing: 'cubic-bezier(.5,0,.8,.6)', fill: 'both' },
    );
    stones.push({ node, x: spread, rot });
  }
  return {
    scatter() {
      for (const { node, x, rot } of stones) {
        const out = (x >= 0 ? 1 : -1) * size * (0.3 + Math.random() * 0.45);
        void done(
          node.animate(
            [
              { transform: `translate(-50%, -50%) rotate(${rot}deg)`, opacity: 1 },
              { transform: `translate(calc(-50% + ${out * 0.6}px), calc(-50% - ${size * 0.15}px)) rotate(${rot + out}deg)`, opacity: 1, offset: 0.4 },
              { transform: `translate(calc(-50% + ${out}px), calc(-50% + ${size * 0.1}px)) rotate(${rot + out * 1.5}deg)`, opacity: 0 },
            ],
            { duration: 700 + Math.random() * 300, easing: 'ease-out', fill: 'forwards' },
          ),
        ).then(() => node.remove());
      }
    },
  };
}

/** Which way the rook rolls: clockwise when heading right (or straight up and down). */
const rollSign = (dir: Point): 1 | -1 => (dir.x < -0.15 ? -1 : 1);

/** Squash the victim flat under the rolling rook (kept inline so shatter's halves stay flat). */
function flatten(s: CaptureScene) {
  const v = s.victim;
  const t = v.style.transform;
  v.style.transformOrigin = '50% 95%';
  v.style.transform = `${t} scale(1.25, 0.3)`;
  void v.animate([{ transform: t }, { transform: `${t} scale(1.35, 0.22)`, offset: 0.6 }, { transform: v.style.transform }], { duration: T(160), easing: 'ease-out' });
}

// --- Camera ----------------------------------------------------------------

/**
 * Zoom the board in on the attacker and victim. The board element is scaled
 * inside its frame (which clips it), keeping the board edge from pulling into
 * view. `quick` (0..1) shortens the move when the attacker is already close.
 */
function zoomIn(s: Stage, stage: Point, quick: number): Promise<void> {
  const board = s.shake;
  const frame = board.parentElement!;
  const w = board.clientWidth;
  const inset = (w * 20) / 840; // grid offset inside board.svg
  const span = Math.hypot(s.victimAt.x - stage.x, s.victimAt.y - stage.y) + s.size * 2.2;
  const k = Math.min(2.2, Math.max(1.4, w / span));
  const cx = inset + (s.victimAt.x + stage.x) / 2;
  const cy = inset + (s.victimAt.y + stage.y) / 2 - s.size * 0.15;
  const clamp = (v: number) => Math.min(0, Math.max(w - k * w, v));
  const tx = clamp(w / 2 - k * cx);
  const ty = clamp(w / 2 - k * cy);
  frame.style.overflow = 'hidden';
  board.style.transformOrigin = '0 0';
  const to = `translate(${tx}px, ${ty}px) scale(${k})`;
  const anim = board.animate([{ transform: board.style.transform || 'none' }, { transform: to }], { duration: (650 - 350 * quick) * pace, easing: 'cubic-bezier(.4,0,.2,1)' });
  board.style.transform = to;
  return done(anim);
}

function zoomOut(s: Pick<Stage, 'shake'>): Promise<void> {
  const board = s.shake;
  const frame = board.parentElement!;
  const from = board.style.transform;
  board.style.transform = '';
  return done(board.animate([{ transform: from || 'none' }, { transform: 'none' }], { duration: 520 * pace, easing: 'cubic-bezier(.4,0,.2,1)' })).then(() => {
    frame.style.overflow = '';
    board.style.transformOrigin = '';
  });
}

// --- 1. Approach ---------------------------------------------------------

function approach(node: HTMLElement, from: Point, to: Point, half: number, size: number, piece: PieceSymbol): Promise<void> {
  const d = Math.hypot(to.x - from.x, to.y - from.y) / size;
  const a = sub(from, half);
  const b = sub(to, half);
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  let frames: Keyframe[];
  let duration: number;
  if (piece === 'n') {
    // A leaping gallop: up, over, down.
    duration = 360 + d * 50;
    frames = [
      { transform: px(a) },
      { transform: `${px({ x: mid.x, y: mid.y - size * 0.7 })} rotate(-6deg)`, offset: 0.5 },
      { transform: px(b) },
    ];
  } else if (piece === 'r') {
    // Heavy and deliberate.
    duration = 380 + d * 70;
    frames = [{ transform: px(a) }, { transform: `${px(mid)} translateY(-3%)`, offset: 0.5 }, { transform: px(b) }];
  } else {
    // A march: small bobs along the way.
    duration = 300 + d * 60;
    const steps = Math.max(2, Math.round(d * 2));
    frames = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - (i % 2 ? size * 0.06 : 0) };
      frames.push({ transform: px(p), offset: t });
    }
  }
  return done(node.animate(frames, { duration: T(duration), easing: 'ease-in-out' }));
}

// --- 2. Wind-up ----------------------------------------------------------

function windUp(node: HTMLElement, img: HTMLElement, at: Point, dir: Point, half: number, size: number, piece: PieceSymbol, mirror: string): Promise<void> {
  const base = sub(at, half);
  const back = { x: base.x - dir.x * size * 0.14, y: base.y - dir.y * size * 0.14 };
  if (piece === 'n') {
    // Rear up on the hind legs.
    const up = { x: back.x, y: back.y - size * 0.32 };
    void img.animate([{ transform: `${mirror} rotate(0)` }, { transform: `${mirror} rotate(14deg)` }], { duration: T(220), easing: 'ease-out', fill: 'forwards' });
    node.style.transform = px(up);
    return done(node.animate([{ transform: px(base) }, { transform: px(up) }], { duration: T(220), easing: 'ease-out' }));
  }
  if (piece === 'r') {
    // Topple over onto its side, ready to roll like a rolling pin.
    img.style.transformOrigin = '50% 60%';
    const tip = `rotate(${rollSign(dir) * 90}deg)`;
    img.style.transform = tip;
    sfx.thud();
    return done(img.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${rollSign(dir) * 100}deg)`, offset: 0.75 }, { transform: tip }], { duration: T(340), easing: 'cubic-bezier(.5,0,.7,1)' }));
  }
  if (piece === 'q' || piece === 'b') {
    // Gather power: rise slightly and glow.
    void img.animate(
      [{ filter: 'none' }, { filter: 'drop-shadow(0 0 10px #f5d27a) brightness(1.15)' }],
      { duration: T(260), fill: 'forwards' },
    );
    const up = { x: base.x, y: base.y - size * 0.06 };
    node.style.transform = px(up);
    return done(node.animate([{ transform: px(base) }, { transform: px(up) }], { duration: T(260), easing: 'ease-out' }));
  }
  node.style.transform = px(back);
  return done(node.animate([{ transform: px(base) }, { transform: `${px(back)}` }], { duration: T(190), easing: 'ease-out' }));
}

// --- 3. Strike -----------------------------------------------------------

async function strike(s: CaptureScene, img: HTMLElement, at: Point, dir: Point, half: number, mirror: string): Promise<void> {
  const { attacker: node, size, move } = s;
  const from = parseTranslate(node.style.transform) ?? sub(at, half);
  const hit = { x: s.victimAt.x - dir.x * size * 0.42 - half, y: s.victimAt.y - dir.y * size * 0.42 - half };

  switch (move.piece) {
    case 'p':
    case 'k': {
      node.style.transform = px(hit);
      await done(node.animate([{ transform: px(from) }, { transform: px(hit) }], { duration: T(120), easing: 'cubic-bezier(.5,0,.9,.5)' }));
      if (move.piece === 'k') await slash(s, dir);
      else spark(s, dir);
      return;
    }
    case 'n': {
      // Crash down onto the victim.
      void img.animate([{ transform: `${mirror} rotate(14deg)` }, { transform: `${mirror} rotate(-8deg)` }], { duration: T(170), fill: 'forwards' });
      const land = { x: hit.x, y: hit.y + size * 0.04 };
      node.style.transform = px(land);
      await done(node.animate([{ transform: px(from) }, { transform: px(land) }], { duration: T(170), easing: 'cubic-bezier(.6,0,1,.6)' }));
      img.getAnimations().forEach((a) => a.cancel());
      img.style.transform = mirror;
      sfx.thud();
      quake(s.shake, size * 0.06);
      dustBurst(s, 3);
      return;
    }
    case 'r': {
      // Roll straight over the victim, spinning like a rolling pin, and flatten it.
      const sign = rollSign(dir);
      const over = { x: s.victimAt.x + dir.x * size * 0.12 - half, y: s.victimAt.y + dir.y * size * 0.12 - half };
      const rollMs = T(560);
      node.style.transform = px(over);
      void node.animate([{ transform: px(from) }, { transform: px(over) }], { duration: rollMs, easing: 'cubic-bezier(.45,0,.75,1)' });
      img.style.transform = `rotate(${sign * 450}deg)`;
      void img.animate([{ transform: `rotate(${sign * 90}deg)` }, { transform: `rotate(${sign * 450}deg)` }], { duration: rollMs, easing: 'cubic-bezier(.45,0,.75,1)' });
      // Contact: the tower reaches the victim about two thirds of the way along.
      await wait(560 * 0.62);
      sfx.thud();
      quake(s.shake, size * 0.1);
      dustBurst(s, 4);
      flatten(s);
      await wait(560 * 0.38);
      return;
    }
    case 'q':
    case 'b': {
      const facing = mirror ? -FACES[move.piece] : FACES[move.piece];
      const tip = {
        x: from.x + half + facing * size * 0.4,
        y: from.y + half - size * (move.piece === 'q' ? 0.55 : 0.35),
      };
      await (move.piece === 'q' ? spellArc(s, tip) : bolt(s, tip));
      img.getAnimations().forEach((a) => a.cancel());
      return;
    }
  }
}

// --- Effects -------------------------------------------------------------

const SVG_NS = 'http://www.w3.org/2000/svg';

function overlaySvg(layer: HTMLElement): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'fx-svg');
  svg.setAttribute('width', String(layer.clientWidth));
  svg.setAttribute('height', String(layer.clientHeight));
  layer.append(svg);
  return svg;
}

function drawPath(svg: SVGSVGElement, d: string, cls: string): SVGPathElement {
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', d);
  path.setAttribute('class', cls);
  svg.append(path);
  const len = path.getTotalLength();
  path.style.strokeDasharray = `${len}`;
  path.style.strokeDashoffset = `${len}`;
  return path;
}

/**
 * Queen: three ribbons of light braid over the board and converge on the
 * victim, a rune ring closes around it, and a blinding flash goes off.
 * (The bishop's bolt is a single straight crackle; this should feel far bigger.)
 */
async function spellArc(s: CaptureScene, from: Point): Promise<void> {
  const to = { x: s.victimAt.x, y: s.victimAt.y - s.size * 0.15 };
  const reach = Math.hypot(to.x - from.x, to.y - from.y) / s.size;
  const svg = overlaySvg(s.fxLayer);
  svg.style.setProperty('--w', `${s.size * 0.06}px`);
  sfx.whoosh(0.6);
  const strands = [0.55, 1, -0.35].map((bend, i) => {
    const lift = s.size * (0.5 + reach / 6) * bend;
    const c1 = { x: from.x + (to.x - from.x) * 0.25, y: Math.min(from.y, to.y) - lift };
    const c2 = { x: from.x + (to.x - from.x) * 0.75, y: Math.min(from.y, to.y) - lift * 0.8 };
    const d = `M${from.x} ${from.y} C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${to.x} ${to.y}`;
    const glow = drawPath(svg, d, 'spell spell-glow');
    const core = drawPath(svg, d, 'spell spell-core');
    const frames = [{ strokeDashoffset: core.style.strokeDashoffset }, { strokeDashoffset: '0' }];
    const timing = { duration: T(420), delay: T(i * 70), easing: 'ease-in', fill: 'forwards' as const };
    void glow.animate(frames, timing);
    return done(core.animate(frames, timing));
  });
  await Promise.all(strands);

  // A ring of runes snaps shut around the victim.
  const ring = document.createElementNS(SVG_NS, 'g');
  const r = s.size * 0.62;
  ring.innerHTML = `<circle cx="${to.x}" cy="${to.y}" r="${r}" class="spell spell-glow"/>
    <circle cx="${to.x}" cy="${to.y}" r="${r}" class="spell spell-core" stroke-dasharray="${r * 0.35} ${r * 0.18}"/>
    <circle cx="${to.x}" cy="${to.y}" r="${r * 0.78}" class="spell spell-core" stroke-dasharray="${r * 0.08} ${r * 0.16}"/>`;
  ring.style.transformOrigin = `${to.x}px ${to.y}px`;
  svg.append(ring);
  await done(
    ring.animate(
      [
        { transform: 'scale(1.8) rotate(-90deg)', opacity: 0 },
        { transform: 'scale(1) rotate(0deg)', opacity: 1 },
      ],
      { duration: T(300), easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' },
    ),
  );
  void ring.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(120deg)' }], { duration: T(1400), fill: 'forwards' });
  burst(s, s.victimAt, 1.6);
  quake(s.shake, s.size * 0.05);
  void done(svg.animate([{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }], { duration: T(1300), fill: 'forwards' })).then(() => svg.remove());
}

/** Queen's victim: it glows, then crumbles from the top down into drifting dust. */
async function disintegrate(s: CaptureScene, dir: Point): Promise<void> {
  const { victim, size } = s;
  const img = victim.querySelector('img') as HTMLElement;
  const box = topLeftOf(victim, s.pieceLayer);
  const white = victim.classList.contains('piece-w');
  const tones = white ? ['#f3ead6', '#e2d3b3', '#c4ad85', '#d4a72c'] : ['#a2a8b0', '#7c838c', '#596068', '#c9d2da'];
  // The drawing's box inside the square (see `.piece img` in game.css).
  const left = box.x + size * 0.04;
  const width = size * 0.92;
  const bottom = box.y + size * 0.95;
  const top = bottom - width * 1.25;
  const wind = dir.x || 0.6;

  sfx.dissolve();
  void img.animate([{ filter: 'none' }, { filter: 'sepia(1) saturate(2.5) brightness(1.6) drop-shadow(0 0 8px #f5d27a)' }], {
    duration: T(260),
    fill: 'forwards',
  });
  await wait(260);

  const crumble = T(1100);
  const clip = img.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(100% 0 0 0)' }], { duration: crumble, easing: 'ease-in', fill: 'forwards' });
  const started = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const t = Math.min(1, (performance.now() - started) / crumble);
      const y = top + (bottom - top) * t * t; // follows the ease-in edge
      for (let i = 0; i < 3 / pace; i++) mote(s.fxLayer, left + Math.random() * width, y + Math.random() * size * 0.05, tones, wind, size);
      if (t < 1 && clip.playState !== 'idle') setTimeout(tick, 32);
      else resolve();
    };
    tick();
  });
  await done(clip);
  victim.remove();
  dustBurst(s, 3);
}

/** One grain of dust lifting off on the spell's wind. */
function mote(layer: HTMLElement, x: number, y: number, tones: string[], wind: number, size: number) {
  const dot = document.createElement('div');
  const d = 1.5 + Math.random() * 3.5;
  Object.assign(dot.style, {
    position: 'absolute',
    left: `${x}px`,
    top: `${y}px`,
    width: `${d}px`,
    height: `${d}px`,
    borderRadius: '50%',
    background: tones[Math.floor(Math.random() * tones.length)],
    pointerEvents: 'none',
  });
  layer.append(dot);
  const dx = (wind * (0.4 + Math.random() * 0.9) + (Math.random() - 0.5) * 0.5) * size;
  const dy = -(0.3 + Math.random() * 0.9) * size;
  void done(
    dot.animate(
      [
        { transform: 'translate(0, 0)', opacity: 1 },
        { transform: `translate(${dx * 0.4}px, ${dy * 0.5}px)`, opacity: 0.9, offset: 0.4 },
        { transform: `translate(${dx}px, ${dy}px)`, opacity: 0 },
      ],
      { duration: T(700 + Math.random() * 700), easing: 'ease-out', fill: 'forwards' },
    ),
  ).then(() => dot.remove());
}

/** Bishop: a crackling bolt from the crook. */
async function bolt(s: CaptureScene, from: Point): Promise<void> {
  const to = { x: s.victimAt.x, y: s.victimAt.y - s.size * 0.1 };
  const n = 6;
  let d = `M${from.x} ${from.y}`;
  const nx = -(to.y - from.y);
  const ny = to.x - from.x;
  const nl = Math.hypot(nx, ny) || 1;
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const j = (i % 2 ? 1 : -1) * s.size * 0.09;
    d += ` L${from.x + (to.x - from.x) * t + (nx / nl) * j} ${from.y + (to.y - from.y) * t + (ny / nl) * j}`;
  }
  d += ` L${to.x} ${to.y}`;
  const svg = overlaySvg(s.fxLayer);
  svg.style.setProperty('--w', `${s.size * 0.06}px`);
  const glow = drawPath(svg, d, 'spell spell-glow');
  const core = drawPath(svg, d, 'spell spell-core');
  const frames = [{ strokeDashoffset: core.style.strokeDashoffset }, { strokeDashoffset: '0' }];
  void glow.animate(frames, { duration: T(200), easing: 'ease-in', fill: 'forwards' });
  await done(core.animate(frames, { duration: T(200), easing: 'ease-in', fill: 'forwards' }));
  burst(s, s.victimAt, 1);
  void done(svg.animate([{ opacity: 1 }, { opacity: 0.2, offset: 0.3 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: T(420), fill: 'forwards' })).then(() =>
    svg.remove(),
  );
}

/** King: a bright crescent where the sword cuts. */
async function slash(s: CaptureScene, dir: Point): Promise<void> {
  const { x, y } = s.victimAt;
  const r = s.size * 0.55;
  const flip = dir.x < 0 ? -1 : 1;
  const svg = overlaySvg(s.fxLayer);
  svg.style.setProperty('--w', `${s.size * 0.08}px`);
  const d = `M${x + flip * r * 0.8} ${y - r} Q${x - flip * r * 0.1} ${y - r * 0.2} ${x - flip * r * 0.7} ${y + r * 0.6}`;
  drawPath(svg, d, 'spell spell-glow');
  const core = drawPath(svg, d, 'spell slash-core');
  const frames = [{ strokeDashoffset: core.style.strokeDashoffset }, { strokeDashoffset: '0' }];
  svg.querySelectorAll('path').forEach((p) => void p.animate(frames, { duration: T(110), easing: 'ease-out', fill: 'forwards' }));
  await wait(110);
  void done(svg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T(320), fill: 'forwards' })).then(() => svg.remove());
}

/** Pawn: the spear point strikes sparks. */
function spark(s: CaptureScene, dir: Point) {
  const at = { x: s.victimAt.x - dir.x * s.size * 0.15, y: s.victimAt.y - s.size * 0.12 };
  burst(s, at, 0.6);
}

function burst(s: Stage, at: Point, scale: number) {
  bit(s.fxLayer, assetUrl('fx/sparkle'), at.x, at.y, s.size * 0.7 * scale, [
    { transform: 'translate(-50%,-50%) scale(.2) rotate(0)', opacity: 0 },
    { transform: 'translate(-50%,-50%) scale(1.25) rotate(25deg)', opacity: 1, offset: 0.3 },
    { transform: 'translate(-50%,-50%) scale(.7) rotate(55deg)', opacity: 0 },
  ], 520, 'ease-out');
  const flash = document.createElement('div');
  flash.className = 'flash';
  Object.assign(flash.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${s.size * 1.4 * scale}px`, height: `${s.size * 1.4 * scale}px` });
  s.fxLayer.append(flash);
  void done(flash.animate([{ opacity: 0.95, transform: 'translate(-50%,-50%) scale(.3)' }, { opacity: 0, transform: 'translate(-50%,-50%) scale(1)' }], { duration: T(360), easing: 'ease-out' })).then(() =>
    flash.remove(),
  );
}

function quake(el: HTMLElement, amp: number) {
  void el.animate(
    [
      // The individual translate property, so the shake adds to the camera's transform.
      { translate: '0 0' },
      { translate: `${-amp}px ${amp * 0.6}px` },
      { translate: `${amp * 0.8}px ${-amp * 0.4}px` },
      { translate: `${-amp * 0.4}px ${amp * 0.3}px` },
      { translate: '0 0' },
    ],
    { duration: T(260), easing: 'ease-out' },
  );
}

function dustBurst(s: Stage, count: number) {
  for (let i = 0; i < count; i++) {
    const dx = (i - (count - 1) / 2) * s.size * 0.32;
    bit(s.fxLayer, assetUrl('fx/dust'), s.victimAt.x + dx, s.victimAt.y + s.size * 0.3, s.size * 0.75, [
      { transform: 'translate(-50%,-50%) scale(.3)', opacity: 0.95 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% - ${s.size * 0.2}px)) scale(1.7)`, opacity: 0 },
    ], 800 + i * 90, 'ease-out');
  }
}

// --- 4. Crack and shatter ------------------------------------------------

/** Ink cracks race across the victim while it flashes and shudders. */
async function crack(s: Stage): Promise<void> {
  const { victim, size } = s;
  const box = topLeftOf(victim, s.pieceLayer);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'fx-svg cracks');
  svg.setAttribute('viewBox', '0 0 100 125');
  Object.assign(svg.style, { left: `${box.x}px`, top: `${box.y + size - size * 1.25}px`, width: `${size}px`, height: `${size * 1.25}px` });
  s.fxLayer.append(svg);
  const lines = [
    'M50 30 L46 45 L54 55 L47 70 L55 84 L50 100',
    'M46 45 L34 50 L28 62',
    'M54 55 L66 58 L71 70',
    'M47 70 L38 78',
    'M55 84 L64 92',
  ];
  const paths = lines.map((d) => {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.append(p);
    const len = p.getTotalLength();
    p.style.strokeDasharray = `${len}`;
    p.style.strokeDashoffset = `${len}`;
    return p;
  });
  paths.forEach((p, i) => void p.animate([{ strokeDashoffset: p.style.strokeDashoffset }, { strokeDashoffset: '0' }], { duration: T(120), delay: T(i * 25), fill: 'forwards' }));
  const t = victim.style.transform;
  await done(
    victim.animate(
      [
        { transform: t, filter: 'none' },
        { transform: `${t} translateX(-4%)`, filter: 'brightness(1.8)' },
        { transform: `${t} translateX(4%)`, filter: 'brightness(1.3)' },
        { transform: `${t} translateX(-2%)`, filter: 'none' },
        { transform: t, filter: 'none' },
      ],
      { duration: T(200) },
    ),
  );
  void done(svg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T(200), delay: T(60), fill: 'forwards' })).then(() => svg.remove());
}

// Jagged break line across the figure (percent of the image box).
const BREAK = '0 56%, 18% 50%, 34% 58%, 52% 47%, 68% 55%, 84% 49%, 100% 54%';

/** The victim splits: its top topples away, the base crumbles, shards and dust fly. */
async function shatter(s: Stage, dir: Point): Promise<void> {
  const { victim } = s;
  const color = victim.classList.contains('piece-w') ? 'w' : 'b';
  const top = victim.cloneNode(true) as HTMLElement;
  const bottom = victim.cloneNode(true) as HTMLElement;
  const t = victim.style.transform;
  (top.querySelector('img') as HTMLElement).style.clipPath = `polygon(0 0, 100% 0, 100% 54%, ${BREAK.split(', ').reverse().join(', ')})`;
  (bottom.querySelector('img') as HTMLElement).style.clipPath = `polygon(${BREAK}, 100% 100%, 0 100%)`;
  for (const half of [bottom, top]) {
    half.style.zIndex = '61';
    s.pieceLayer.append(half);
  }
  victim.remove();

  const away = dir.x === 0 && dir.y === 0 ? 1 : Math.sign(dir.x || 1);
  void done(
    top.animate(
      [
        { transform: t, opacity: 1 },
        { transform: `${t} translate(${away * 18}%, -22%) rotate(${away * 25}deg)`, opacity: 1, offset: 0.35 },
        { transform: `${t} translate(${away * 48}%, 30%) rotate(${away * 80}deg)`, opacity: 0 },
      ],
      { duration: T(720), easing: 'cubic-bezier(.3,.4,.6,1)', fill: 'forwards' },
    ),
  ).then(() => top.remove());
  void done(
    bottom.animate(
      [
        { transform: t, opacity: 1, filter: 'none' },
        { transform: `${t} translateY(6%) scaleY(.85)`, opacity: 0.9, filter: 'brightness(.85)', offset: 0.5 },
        { transform: `${t} translateY(14%) scaleY(.6)`, opacity: 0, filter: 'brightness(.7)' },
      ],
      { duration: T(650), easing: 'ease-in', fill: 'forwards' },
    ),
  ).then(() => bottom.remove());

  debris(s, color, dir);
}

function debris(s: Stage, victimColor: Color, dir: Point) {
  const { fxLayer: layer, victimAt: at, size } = s;
  const shardMain = assetUrl(victimColor === 'w' ? 'fx/shard-light' : 'fx/shard-dark');
  const shardAlt = assetUrl(victimColor === 'w' ? 'fx/shard-dark' : 'fx/shard-light');
  const cy = at.y - size * 0.1;
  for (let i = 0; i < 20; i++) {
    const sz = size * (0.14 + Math.random() * 0.24);
    // Biased in the direction of the blow.
    const angle = Math.atan2(-0.8, dir.x || 0.001) + (Math.random() - 0.5) * Math.PI * 1.3;
    const dist = size * (0.5 + Math.random() * 1.1);
    const fx = Math.cos(angle) * dist;
    const up = Math.sin(angle) * dist;
    const spin = (Math.random() - 0.5) * 900;
    bit(layer, i % 4 === 3 ? shardAlt : shardMain, at.x, cy, sz, [
      { transform: 'translate(-50%,-50%) rotate(0) scale(.5)', opacity: 1 },
      { transform: `translate(calc(-50% + ${fx * 0.7}px), calc(-50% + ${up}px)) rotate(${spin * 0.6}deg) scale(1)`, opacity: 1, offset: 0.45 },
      { transform: `translate(calc(-50% + ${fx}px), calc(-50% + ${up * 0.2 + size * 0.6}px)) rotate(${spin}deg) scale(.9)`, opacity: 0 },
    ], 750 + Math.random() * 400, 'cubic-bezier(.2,.6,.4,1)');
  }
  for (let i = 0; i < 3; i++) {
    const dx = (i - 1) * size * 0.35;
    bit(layer, assetUrl('fx/dust'), at.x + dx, at.y + size * 0.25, size * 0.8, [
      { transform: 'translate(-50%,-50%) scale(.3)', opacity: 0.9 },
      { transform: `translate(calc(-50% + ${dx * 0.8}px), calc(-50% - ${size * 0.3}px)) scale(1.8)`, opacity: 0 },
    ], 1000 + i * 120, 'ease-out');
  }
}

// --- Helpers -------------------------------------------------------------

function bit(layer: HTMLElement, src: string, x: number, y: number, size: number, frames: Keyframe[], duration: number, easing: string) {
  const img = document.createElement('img');
  img.src = src;
  img.alt = '';
  img.className = 'bit';
  Object.assign(img.style, { left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px` });
  layer.append(img);
  void done(img.animate(frames, { duration: T(duration), easing, fill: 'forwards' })).then(() => img.remove());
}

const px = (p: Point) => `translate(${p.x}px, ${p.y}px)`;
const sub = (p: Point, d: number): Point => ({ x: p.x - d, y: p.y - d });

function parseTranslate(t: string): Point | null {
  const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(t);
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
}

/** Top-left of a square-sized piece box, in the layer's pixels. */
function topLeftOf(node: HTMLElement, layer: HTMLElement): Point {
  const r = node.getBoundingClientRect();
  const l = layer.getBoundingClientRect();
  const k = l.width / layer.offsetWidth || 1; // undo the camera's zoom
  return { x: (r.left - l.left) / k, y: (r.top - l.top) / k };
}
