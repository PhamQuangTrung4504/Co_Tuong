import type {
  BanqiEngineBackend,
  BanqiSearchRequest,
  EngineListener,
  EngineStatusInfo,
  SearchResult,
} from '../types';

interface BanqiWorkerReply {
  type: 'info' | 'result' | 'error';
  id: number;
  depth?: number;
  nodes?: number;
  result?: {
    move: { from: { file: number; rank: number }; to: { file: number; rank: number } };
    ucci: string;
    scoreCp: number;
    depth: number;
    nodes: number;
    nps: number;
    elapsedMs: number;
  };
  error?: string;
}

export class BanqiEngineManager implements BanqiEngineBackend {
  private worker: Worker | null = null;
  private reqId = 0;
  private pending = new Map<
    number,
    { resolve: (res: SearchResult) => void; reject: (err: Error) => void }
  >();
  private activeAbort: AbortController | null = null;
  private disposed = false;
  private readonly listener?: EngineListener;

  private readonly status: EngineStatusInfo = {
    tier: 'banqi-belief',
    label: 'Banqi Belief AI',
    detail: 'Information-Set Alpha-Beta (Thông tin ẩn công bằng)',
    netProgress: null,
  };

  constructor(listener?: EngineListener) {
    this.listener = listener;
  }

  getStatus(): EngineStatusInfo {
    return { ...this.status };
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    if (typeof Worker === 'undefined') {
      throw new Error('Web Worker unavailable');
    }
    const worker = new Worker(new URL('./banqi.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<BanqiWorkerReply>) => {
      const msg = event.data;
      if (msg.type === 'info') {
        this.listener?.onTelemetry?.({
          depth: msg.depth ?? 0,
          score: null,
          nodes: msg.nodes ?? 0,
          nps: 0,
        });
        return;
      }

      const pending = this.pending.get(msg.id);
      if (!pending) return;
      this.pending.delete(msg.id);

      if (msg.type === 'error') {
        pending.reject(new Error(msg.error ?? 'Banqi search failed'));
        return;
      }

      if (msg.type === 'result' && msg.result) {
        pending.resolve({
          move: msg.result.move,
          ucci: msg.result.ucci,
          score: { type: 'cp', value: msg.result.scoreCp },
          depth: msg.result.depth,
          nodes: msg.result.nodes,
          nps: msg.result.nps,
          elapsedMs: msg.result.elapsedMs,
          engineTier: 'banqi-belief',
        });
      }
    };
    worker.onerror = (err) => {
      for (const [, p] of this.pending) {
        p.reject(new Error(err.message || 'Banqi worker error'));
      }
      this.pending.clear();
    };
    this.worker = worker;
    return worker;
  }

  async searchMove(req: BanqiSearchRequest): Promise<SearchResult> {
    if (this.disposed) throw new Error('Banqi engine disposed');
    this.cancel();

    const controller = new AbortController();
    this.activeAbort = controller;
    const onExternalAbort = () => controller.abort();
    req.signal?.addEventListener('abort', onExternalAbort, { once: true });

    const worker = this.ensureWorker();
    const id = ++this.reqId;

    try {
      return await new Promise<SearchResult>((resolve, reject) => {
        if (controller.signal.aborted) {
          reject(new Error('Search aborted'));
          return;
        }

        const onAbort = () => {
          if (this.pending.delete(id)) {
            worker.terminate();
            this.worker = null;
            reject(new Error('Search aborted'));
          }
        };
        controller.signal.addEventListener('abort', onAbort, { once: true });

        this.pending.set(id, {
          resolve: (res) => {
            controller.signal.removeEventListener('abort', onAbort);
            resolve(res);
          },
          reject: (err) => {
            controller.signal.removeEventListener('abort', onAbort);
            reject(err);
          },
        });

        worker.postMessage({
          type: 'search',
          id,
          publicView: req.publicView,
          difficulty: req.difficulty,
          movetimeMsOverride: req.movetimeMsOverride,
          seed: req.seed,
        });
      });
    } finally {
      req.signal?.removeEventListener('abort', onExternalAbort);
      if (this.activeAbort === controller) {
        this.activeAbort = null;
      }
    }
  }

  async getHint(req: BanqiSearchRequest): Promise<SearchResult> {
    return this.searchMove({
      ...req,
      difficulty: 'hard',
      movetimeMsOverride: Math.min(req.movetimeMsOverride ?? 850, 850),
    });
  }

  cancel(): void {
    if (this.activeAbort) {
      this.activeAbort.abort();
      this.activeAbort = null;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.cancel();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.pending.clear();
  }
}
