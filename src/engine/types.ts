import type { DifficultyId } from '../config/aiLevels';
import type { Color, Move } from '../rules/types';
import type { PublicBanqiView } from '../rules/banqi/types';

export type ActiveEngineTier =
  | 'pikafish-wasm'
  | 'pikafish-loading'
  | 'xiangqi-fallback'
  | 'banqi-belief';

export interface EngineStatusInfo {
  tier: ActiveEngineTier;
  label: string;
  detail: string;
  netProgress: number | null;
  buildName?: string;
  threads?: number;
}

export interface SearchScore {
  type: 'cp' | 'mate';
  value: number;
}

export interface SearchResult {
  move: Move;
  ucci: string;
  score: SearchScore | null;
  depth: number;
  nodes: number;
  nps: number;
  elapsedMs: number;
  engineTier: ActiveEngineTier;
  pv?: string[];
}

export interface XiangqiSearchRequest {
  fen: string;
  historyUcci?: string[];
  recentZobristKeys?: bigint[];
  difficulty: DifficultyId;
  movetimeMsOverride?: number;
  signal?: AbortSignal;
}

export interface BanqiSearchRequest {
  publicView: PublicBanqiView;
  difficulty: DifficultyId;
  movetimeMsOverride?: number;
  seed?: number;
  signal?: AbortSignal;
}

export interface EngineListener {
  onStatusChange?: (status: EngineStatusInfo) => void;
  onTelemetry?: (info: { depth: number; score: SearchScore | null; nodes: number; nps: number }) => void;
}

export interface XiangqiEngineBackend {
  init(): Promise<void>;
  getStatus(): EngineStatusInfo;
  searchMove(req: XiangqiSearchRequest): Promise<SearchResult>;
  getHint(req: XiangqiSearchRequest): Promise<SearchResult>;
  cancel(): void;
  dispose(): void;
}

export interface BanqiEngineBackend {
  getStatus(): EngineStatusInfo;
  searchMove(req: BanqiSearchRequest): Promise<SearchResult>;
  getHint(req: BanqiSearchRequest): Promise<SearchResult>;
  cancel(): void;
  dispose(): void;
}

export function formatScoreLabel(score: SearchScore | null, perspective: Color): string {
  if (!score) return '—';
  const sign = perspective === 'w' ? 1 : -1;
  if (score.type === 'mate') {
    const val = score.value * sign;
    return val > 0 ? `+M${val}` : `-M${Math.abs(val)}`;
  }
  const pawns = ((score.value * sign) / 100).toFixed(2);
  return Number(pawns) > 0 ? `+${pawns}` : pawns;
}
