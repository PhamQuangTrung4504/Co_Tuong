import { FastXiangqiSearcher } from './search';

interface SearchWorkerRequest {
  type: 'search';
  id: number;
  fen: string;
  maxDepth: number;
  movetimeMs: number;
  recentZobristKeys?: string[];
}

interface ClearWorkerRequest {
  type: 'clear';
}

type WorkerInbound = SearchWorkerRequest | ClearWorkerRequest;

const searcher = new FastXiangqiSearcher();

self.onmessage = (event: MessageEvent<WorkerInbound>) => {
  const msg = event.data;
  if (msg.type === 'clear') {
    searcher.clearTT();
    return;
  }

  if (msg.type === 'search') {
    try {
      const recentKeys = msg.recentZobristKeys?.map((s) => BigInt(s));
      const result = searcher.search({
        fen: msg.fen,
        maxDepth: msg.maxDepth,
        movetimeMs: msg.movetimeMs,
        recentZobristKeys: recentKeys,
        onInfo: (info) => {
          self.postMessage({ type: 'info', id: msg.id, ...info });
        },
      });
      self.postMessage({ type: 'result', id: msg.id, result });
    } catch (error) {
      self.postMessage({
        type: 'error',
        id: msg.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
};
