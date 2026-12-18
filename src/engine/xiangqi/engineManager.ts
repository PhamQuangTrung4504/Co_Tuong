import { createEngine, PikafishError, type PikafishEngine } from 'pikafish-js';
import { DIFFICULTY_LEVELS } from '../../config/aiLevels';
import { getEngineAssetPaths } from '../../config/engineAssets';
import { ucciToMove } from '../../rules/xiangqi/board';
import { XiangqiGame } from '../../rules/xiangqi/game';
import type {
  EngineListener,
  EngineStatusInfo,
  SearchResult,
  XiangqiEngineBackend,
  XiangqiSearchRequest,
} from '../types';

interface FallbackWorkerReply {
  type: 'info' | 'result' | 'error';
  id: number;
  depth?: number;
  scoreCp?: number;
  nodes?: number;
  nps?: number;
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

export class XiangqiEngineManager implements XiangqiEngineBackend {
  private pikafish: PikafishEngine | null = null;
  private pikafishPromise: Promise<void> | null = null;
  private fallbackWorker: Worker | null = null;
  private fallbackReqId = 0;
  private pendingFallback = new Map<
    number,
    {
      resolve: (res: SearchResult) => void;
      reject: (err: Error) => void;
    }
  >();
  private activeAbort: AbortController | null = null;
  private disposed = false;
  private lastSkillApplied: number | null = null;
  private skillSupported = true;

  private status: EngineStatusInfo = {
    tier: 'xiangqi-fallback',
    label: 'Chiến thuật Nội bộ',
    detail: 'Sẵn sàng (Web Worker)',
    netProgress: null,
  };

  private readonly listener?: EngineListener;

  constructor(listener?: EngineListener) {
    this.listener = listener;
  }

  getStatus(): EngineStatusInfo {
    return { ...this.status };
  }

  private setStatus(next: EngineStatusInfo): void {
    this.status = next;
    this.listener?.onStatusChange?.(this.getStatus());
  }

  async init(): Promise<void> {
    if (this.disposed) return;
    if (this.pikafish && !this.pikafish.isDisposed) return;
    if (this.pikafishPromise) return this.pikafishPromise;

    this.ensureFallbackWorker();

    if (typeof window === 'undefined' || !window.crossOriginIsolated) {
      this.setStatus({
        tier: 'xiangqi-fallback',
        label: 'Tactical Engine (Worker)',
        detail: 'Đang chạy ở chế độ tương thích (chưa bật Cross-Origin Isolation)',
        netProgress: null,
      });
      return;
    }

    this.pikafishPromise = this.initPikafish();
    return this.pikafishPromise;
  }

  private async initPikafish(): Promise<void> {
    const assets = getEngineAssetPaths();
    this.setStatus({
      tier: 'pikafish-loading',
      label: 'Đang tải Pikafish NNUE…',
      detail: 'Đang tải mạng nơ-ron w256 (12.6 MB)',
      netProgress: 0,
    });

    try {
      const engine = await createEngine({
        builds: assets.builds,
        netUrl: assets.netUrl,
        netSha256: assets.netSha256,
        cacheNet: true,
        workerFactory: () => new Worker(assets.workerUrl),
        onNetProgress: (p) => {
          if (this.disposed) return;
          const pct = p.total > 0 ? Math.min(100, Math.round((p.loaded / p.total) * 100)) : null;
          this.setStatus({
            tier: 'pikafish-loading',
            label: p.cached ? 'Đang nạp Pikafish NNUE…' : 'Đang tải Pikafish NNUE…',
            detail: p.cached ? 'Đọc từ bộ nhớ đệm cục bộ' : `Đã tải ${pct ?? 0}%`,
            netProgress: pct,
          });
        },
        onInfo: (info) => {
          if (this.disposed) return;
          this.listener?.onTelemetry?.({
            depth: info.depth ?? 0,
            score: info.score ? { type: info.score.type, value: info.score.value } : null,
            nodes: info.nodes ?? 0,
            nps: info.nps ?? 0,
          });
        },
      });

      if (this.disposed) {
        engine.dispose();
        return;
      }

      this.pikafish = engine;
      const readyInfo = engine.info;
      this.setStatus({
        tier: 'pikafish-wasm',
        label: 'Pikafish NNUE WASM',
        detail: `${readyInfo?.build ?? 'wasm'} · ${readyInfo?.threads ?? 1} luồng`,
        netProgress: 100,
        buildName: readyInfo?.build,
        threads: readyInfo?.threads,
      });
    } catch (err) {
      if (this.disposed) return;
      const reason =
        err instanceof PikafishError
          ? `${err.code}: ${err.message}`
          : err instanceof Error
            ? err.message
            : String(err);
      this.setStatus({
        tier: 'xiangqi-fallback',
        label: 'Tactical Engine (Dự phòng)',
        detail: `Chuyển sang engine nội bộ (${reason})`,
        netProgress: null,
      });
    }
  }

  private ensureFallbackWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (this.fallbackWorker) return this.fallbackWorker;

    const worker = new Worker(new URL('./fallback.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<FallbackWorkerReply>) => {
      const msg = event.data;
      if (msg.type === 'info') {
        this.listener?.onTelemetry?.({
          depth: msg.depth ?? 0,
          score: msg.scoreCp !== undefined ? { type: 'cp', value: msg.scoreCp } : null,
          nodes: msg.nodes ?? 0,
          nps: msg.nps ?? 0,
        });
        return;
      }

      const pending = this.pendingFallback.get(msg.id);
      if (!pending) return;
      this.pendingFallback.delete(msg.id);

      if (msg.type === 'error') {
        pending.reject(new Error(msg.error ?? 'Fallback search failed'));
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
          engineTier: 'xiangqi-fallback',
        });
      }
    };
    worker.onerror = (err) => {
      for (const [, pending] of this.pendingFallback) {
        pending.reject(new Error(err.message || 'Fallback worker error'));
      }
      this.pendingFallback.clear();
    };
    this.fallbackWorker = worker;
    return worker;
  }

  async searchMove(req: XiangqiSearchRequest): Promise<SearchResult> {
    if (this.disposed) {
      throw new Error('Engine disposed');
    }

    this.cancel();
    const controller = new AbortController();
    this.activeAbort = controller;

    const externalSignal = req.signal;
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const profile = DIFFICULTY_LEVELS[req.difficulty];
      const movetime = req.movetimeMsOverride ?? profile.pikafish.movetimeMs;

      if (this.pikafish && !this.pikafish.isDisposed) {
        try {
          if (this.skillSupported && this.lastSkillApplied !== profile.pikafish.skillLevel) {
            try {
              await this.pikafish.setOption('Skill Level', profile.pikafish.skillLevel);
              this.lastSkillApplied = profile.pikafish.skillLevel;
            } catch {
              this.skillSupported = false;
            }
          }

          if (controller.signal.aborted) {
            throw new Error('Search aborted');
          }

          const useStartHistory = req.historyUcci && req.historyUcci.length > 0;
          const res = await this.pikafish.play({
            fen: useStartHistory
              ? 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1'
              : req.fen,
            moves: useStartHistory ? req.historyUcci : undefined,
            depth: profile.pikafish.depth,
            movetime,
            nodes: profile.pikafish.nodes,
            signal: controller.signal,
          });

          const move = ucciToMove(res.bestmove);
          // Validate returned move strictly against rule engine
          const validator = new XiangqiGame(req.fen);
          if (!validator.isLegal(move)) {
            throw new Error(`Pikafish returned illegal move: ${res.bestmove}`);
          }

          return {
            move,
            ucci: res.bestmove,
            score: res.lastInfo?.score
              ? { type: res.lastInfo.score.type, value: res.lastInfo.score.value }
              : null,
            depth: res.lastInfo?.depth ?? profile.pikafish.depth,
            nodes: res.lastInfo?.nodes ?? 0,
            nps: res.lastInfo?.nps ?? 0,
            elapsedMs: res.elapsedMs,
            engineTier: 'pikafish-wasm',
            pv: res.lastInfo?.pv,
          };
        } catch (err) {
          if (controller.signal.aborted) {
            throw err;
          }
          // Fall through seamlessly to fallback worker if Pikafish errors mid-game
        }
      }

      return await this.runFallbackSearch(req, controller.signal);
    } finally {
      externalSignal?.removeEventListener('abort', onExternalAbort);
      if (this.activeAbort === controller) {
        this.activeAbort = null;
      }
    }
  }

  async getHint(req: XiangqiSearchRequest): Promise<SearchResult> {
    const hintReq: XiangqiSearchRequest = {
      ...req,
      difficulty: 'hard',
      movetimeMsOverride: Math.min(req.movetimeMsOverride ?? 900, 900),
    };
    return this.searchMove(hintReq);
  }

  private runFallbackSearch(req: XiangqiSearchRequest, signal: AbortSignal): Promise<SearchResult> {
    const worker = this.ensureFallbackWorker();
    if (!worker) {
      throw new Error('Web Worker unavailable');
    }

    const profile = DIFFICULTY_LEVELS[req.difficulty];
    const id = ++this.fallbackReqId;
    const movetimeMs = req.movetimeMsOverride ?? profile.fallback.movetimeMs;

    return new Promise<SearchResult>((resolve, reject) => {
      if (signal.aborted) {
        reject(new Error('Search aborted'));
        return;
      }

      const onAbort = () => {
        if (this.pendingFallback.delete(id)) {
          // Terminate and lazily recreate worker on cancel so heavy searches stop immediately
          worker.terminate();
          this.fallbackWorker = null;
          reject(new Error('Search aborted'));
        }
      };
      signal.addEventListener('abort', onAbort, { once: true });

      this.pendingFallback.set(id, {
        resolve: (res) => {
          signal.removeEventListener('abort', onAbort);
          resolve(res);
        },
        reject: (err) => {
          signal.removeEventListener('abort', onAbort);
          reject(err);
        },
      });

      worker.postMessage({
        type: 'search',
        id,
        fen: req.fen,
        maxDepth: profile.fallback.depth,
        movetimeMs,
        recentZobristKeys: req.recentZobristKeys?.map((k) => k.toString()),
      });
    });
  }

  cancel(): void {
    if (this.activeAbort) {
      this.activeAbort.abort();
      this.activeAbort = null;
    }
    if (this.pikafish && !this.pikafish.isDisposed) {
      this.pikafish.stop();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.cancel();
    if (this.pikafish) {
      this.pikafish.dispose();
      this.pikafish = null;
    }
    if (this.fallbackWorker) {
      this.fallbackWorker.terminate();
      this.fallbackWorker = null;
    }
    this.pendingFallback.clear();
  }
}
