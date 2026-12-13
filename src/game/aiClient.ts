import type { AiMove, Level } from './ai';
import type { AiRequest } from './ai.worker';

/** Promise wrapper around the AI worker. Stale replies (after undo/new game) are dropped by the caller. */
export class AiClient {
  private worker = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' });
  private nextId = 1;
  private pending = new Map<number, (move: AiMove | null) => void>();

  constructor() {
    this.worker.onmessage = (e: MessageEvent<{ id: number; move: AiMove | null }>) => {
      this.pending.get(e.data.id)?.(e.data.move);
      this.pending.delete(e.data.id);
    };
  }

  think(fen: string, level: Level): Promise<AiMove | null> {
    const id = this.nextId++;
    const req: AiRequest = { id, fen, level };
    return new Promise((resolve) => {
      this.pending.set(id, resolve);
      this.worker.postMessage(req);
    });
  }
}
