import type { DifficultyId } from '../../config/aiLevels';
import type { PublicBanqiView } from '../../rules/banqi/types';
import { searchBanqiBestMove } from './search';

interface BanqiWorkerRequest {
  type: 'search';
  id: number;
  publicView: PublicBanqiView;
  difficulty: DifficultyId;
  movetimeMsOverride?: number;
  seed?: number;
}

self.onmessage = (event: MessageEvent<BanqiWorkerRequest>) => {
  const msg = event.data;
  if (msg.type !== 'search') return;

  try {
    const result = searchBanqiBestMove({
      publicView: msg.publicView,
      difficulty: msg.difficulty,
      movetimeMsOverride: msg.movetimeMsOverride,
      seed: msg.seed,
      onProgress: (depth, nodes) => {
        self.postMessage({ type: 'info', id: msg.id, depth, nodes });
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
};
