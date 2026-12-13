import { Chess, type Move } from 'chess.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A stand-in for WebAudio that counts the sounds started.
class FakeAudioContext {
  static last: FakeAudioContext | null = null;
  state: 'suspended' | 'running' | 'interrupted' = 'suspended';
  sampleRate = 8000;
  currentTime = 0;
  destination = {};
  started = 0;
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  constructor() {
    FakeAudioContext.last = this;
  }
  createBuffer(_ch: number, len: number) {
    return { getChannelData: () => new Float32Array(len) };
  }
  createBufferSource() {
    const node = { buffer: null, connect: (n: unknown) => n, start: () => this.started++ };
    return node;
  }
  createBiquadFilter() {
    return { type: '', frequency: { value: 0, exponentialRampToValueAtTime() {} }, Q: { value: 0 }, connect: (n: unknown) => n };
  }
  createGain() {
    return { gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (n: unknown) => n };
  }
  createDynamicsCompressor() {
    return { connect: (n: unknown) => n };
  }
  createOscillator() {
    return { frequency: { value: 0 }, connect: (n: unknown) => n, start: () => this.started++, stop() {} };
  }
}

// sfx keeps one context per module, so load a fresh copy for each test.
async function load() {
  vi.resetModules();
  const { sfx } = await import('../src/ui/sfx');
  const { landSound, victimSquare } = await import('../src/ui/move-sound');
  return { sfx, landSound, victimSquare };
}

beforeEach(() => {
  FakeAudioContext.last = null;
  vi.stubGlobal('AudioContext', FakeAudioContext);
});
afterEach(() => vi.unstubAllGlobals());

/** Play SAN moves from a FEN (or the start) and return the last move. */
function last(sans: string[], fen?: string): Move {
  const chess = new Chess(fen);
  return sans.map((san) => chess.move(san)).at(-1)!;
}

describe('sfx', () => {
  it('starts and resumes the audio context on the first press or key', async () => {
    const { sfx } = await load();
    const page = new EventTarget();
    sfx.unlock(page);
    expect(FakeAudioContext.last).toBeNull();
    page.dispatchEvent(new Event('pointerdown'));
    expect(FakeAudioContext.last?.resume).toHaveBeenCalledOnce();
    expect(FakeAudioContext.last?.state).toBe('running');
  });

  it('resumes again after Safari interrupts the audio', async () => {
    const { sfx } = await load();
    const page = new EventTarget();
    sfx.unlock(page);
    page.dispatchEvent(new Event('keydown'));
    const ctx = FakeAudioContext.last!;
    ctx.state = 'interrupted';
    page.dispatchEvent(new Event('touchend'));
    expect(ctx.resume).toHaveBeenCalledTimes(2);
    expect(FakeAudioContext.last).toBe(ctx);
  });

  it('survives a refused resume', async () => {
    const { sfx } = await load();
    sfx.tap();
    FakeAudioContext.last!.resume.mockRejectedValueOnce(new Error('not allowed'));
    FakeAudioContext.last!.state = 'suspended';
    expect(() => sfx.crack()).not.toThrow();
  });

  it.each(['tap', 'crack', 'whoosh', 'dissolve', 'thud', 'clang'] as const)('%s makes a sound', async (name) => {
    const { sfx } = await load();
    sfx[name]();
    expect(FakeAudioContext.last!.started).toBeGreaterThan(0);
  });

  it('is silent when muted', async () => {
    const { sfx } = await load();
    sfx.setMuted(true);
    sfx.crack();
    expect(FakeAudioContext.last).toBeNull();
  });
});

describe('capture sounds', () => {
  // One capture by every piece type, for each colour, including the awkward ones.
  const captures: [string, Move, string][] = [
    ['white pawn', last(['e4', 'd5', 'exd5']), 'd5'],
    ['black pawn', last(['e4', 'd5', 'Nc3', 'dxe4']), 'e4'],
    ['white knight', last(['Nc3', 'd5', 'Nxd5']), 'd5'],
    ['black knight', last(['e4', 'Nf6', 'd3', 'Nxe4']), 'e4'],
    ['white bishop', last(['e4', 'd6', 'Bb5+', 'c6', 'Bxc6+']), 'c6'],
    ['black bishop', last(['d4', 'e6', 'a3', 'Bxa3']), 'a3'],
    ['white rook', last(['a4', 'b5', 'axb5', 'a6', 'Rxa6']), 'a6'],
    ['black rook', last(['b4', 'a5', 'h3', 'axb4', 'h4', 'Rxa2']), 'a2'],
    ['white queen', last(['e4', 'f5', 'Qh5+', 'g6', 'Qxg6+']), 'g6'],
    ['black queen', last(['e4', 'e5', 'f4', 'Qh4+', 'g3', 'Qxg3+']), 'g3'],
    ['white king', last(['Kxe2'], '4k3/8/8/8/8/8/4p3/4K3 w - - 0 1'), 'e2'],
    ['black king', last(['Kxd7'], '4k3/3P4/8/8/8/8/8/4K3 b - - 0 1'), 'd7'],
    ['en passant (white)', last(['e4', 'a6', 'e5', 'd5', 'exd6']), 'd5'],
    ['en passant (black)', last(['a3', 'e5', 'a4', 'e4', 'd4', 'exd3']), 'd4'],
    ['promotion capture', last(['bxa8=Q'], 'r3k3/1P6/8/8/8/8/8/4K3 w - - 0 1'), 'a8'],
    ['promotion capture to a knight', last(['gxh1=N'], '4k3/8/8/8/8/8/6p1/4K2R b - - 0 1'), 'h1'],
    ['checkmating capture', last(['Qxf7#'], 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1'), 'f7'],
  ];

  it.each(captures)('%s takes from the right square and cracks', async (_name, move, square) => {
    const { landSound, victimSquare } = await load();
    expect(move.captured).toBeTruthy();
    expect(victimSquare(move)).toBe(square);
    landSound(move);
    expect(FakeAudioContext.last!.started).toBe(2); // crack is two layered noises
  });

  it('a quiet move taps', async () => {
    const { landSound, victimSquare } = await load();
    const move = last(['Nf3']);
    expect(victimSquare(move)).toBeNull();
    landSound(move);
    expect(FakeAudioContext.last!.started).toBe(1);
  });
});
