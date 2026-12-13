// Tiny synthesized sounds, so there are no audio files to ship.

let ctx: AudioContext | null = null;
let muted = false;

function context(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null;
  ctx ??= new AudioContext();
  // Suspended until a user gesture; Safari also reports 'interrupted' after a call or lock.
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  return ctx;
}

function audio(): AudioContext | null {
  return muted ? null : context();
}

function noise(duration: number, filterHz: number, gain: number, delay = 0, sweepTo?: number, out?: AudioNode) {
  const a = audio();
  if (!a) return;
  const len = Math.floor(a.sampleRate * duration);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterHz;
  if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, a.currentTime + delay + duration);
  filter.Q.value = 0.9;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(filter).connect(g).connect(out ?? a.destination);
  src.start(a.currentTime + delay);
}

/** A struck-metal partial: a sine wave that rings and dies away. */
function ring(hz: number, duration: number, gain: number, out: AudioNode) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime;
  const osc = a.createOscillator();
  osc.frequency.value = hz;
  const g = a.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + duration);
}

// A long blade's partials: [Hz, seconds, level]. Inharmonic, as a struck bar is, with
// near-matched pairs that beat against each other so the ring shimmers as it fades.
const BLADE: [number, number, number][] = [
  [314, 1.5, 0.5],
  [318, 1.5, 0.35],
  [810, 2.4, 0.5],
  [817, 2.4, 0.35],
  [1550, 1.9, 0.38],
  [2544, 1.2, 0.26],
  [3808, 0.7, 0.18],
  [5528, 0.4, 0.12],
];

export const sfx = {
  /** Stone on wood. */
  tap() {
    noise(0.07, 900, 0.5);
  },
  /** Marble breaking. */
  crack() {
    noise(0.25, 2400, 0.9);
    noise(0.5, 500, 0.6, 0.05);
  },
  /** Air moving: a swing or a spell. */
  whoosh(gain = 0.35) {
    noise(0.28, 500, gain, 0, 2600);
  },
  /** Stone hissing away into dust. */
  dissolve() {
    noise(1.4, 3200, 0.45, 0, 900);
    noise(0.6, 300, 0.5, 0.05);
  },
  /** A heavy landing. */
  thud() {
    noise(0.35, 140, 1.2);
  },
  /** A heavy sword slamming onto stone. Softer and shorter for a bounce. */
  clang(gain = 1) {
    const a = audio();
    if (!a) return;
    // Everything goes through a compressor, so it can be loud without clipping.
    const bus = a.createDynamicsCompressor();
    bus.connect(a.destination);
    noise(0.05, 3000, 2.2 * gain, 0, undefined, bus); // the hit
    noise(0.3, 120, 2.6 * gain, 0, undefined, bus); // its weight, through the floor
    noise(0.5, 720, 0.5 * gain, 0.01, undefined, bus); // grit and scrape
    for (const [hz, seconds, level] of BLADE) ring(hz, seconds * (0.5 + 0.5 * gain), level * gain, bus);
  },
  setMuted(m: boolean) {
    muted = m;
  },
  /**
   * Browsers only let audio start inside a user gesture, but sounds play after
   * animations, long after the click. Create and resume the context on every
   * press and key so it is running by the time a capture lands.
   */
  unlock(target: EventTarget = window) {
    const wake = () => void context();
    for (const type of ['pointerdown', 'touchend', 'keydown']) target.addEventListener(type, wake, { capture: true, passive: true });
  },
};
