import type { DifficultyId } from '../config/aiLevels';
import type { TimeControlId } from '../config/timeControls';
import type {
  Color,
  GameMode,
  GameOutcome,
  RepetitionRule,
  TerminationReason,
} from '../rules/types';

const ACTIVE_MATCH_KEY = 'kydao.activeMatch.v2';
const HISTORY_KEY = 'kydao.matchHistory.v2';
const SCHEMA_VERSION = 2;

export interface SavedActiveMatch {
  version: number;
  mode: 'xiangqi';
  difficulty: DifficultyId;
  playerColor: Color;
  timeControlId: TimeControlId;
  repetitionRule: RepetitionRule;
  movesUcci: string[];
  totalRemainingMs: Record<Color, number | null>;
  turnRemainingMs: number | null;
  savedAt: number;
}

export interface CompletedMatchRecord {
  id: string;
  mode: GameMode;
  difficulty: DifficultyId;
  playerColor: Color;
  winner: GameOutcome;
  reason: TerminationReason | null;
  movesCount: number;
  finishedAt: number;
}

export function saveActiveMatch(match: Omit<SavedActiveMatch, 'version' | 'savedAt'>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const payload: SavedActiveMatch = {
      ...match,
      version: SCHEMA_VERSION,
      savedAt: Date.now(),
    };
    window.localStorage.setItem(ACTIVE_MATCH_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors
  }
}

export function loadActiveMatch(): SavedActiveMatch | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(ACTIVE_MATCH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedActiveMatch>;
    if (
      parsed.version !== SCHEMA_VERSION ||
      parsed.mode !== 'xiangqi' ||
      !Array.isArray(parsed.movesUcci) ||
      parsed.movesUcci.length === 0 ||
      (parsed.playerColor !== 'w' && parsed.playerColor !== 'b')
    ) {
      return null;
    }
    return parsed as SavedActiveMatch;
  } catch {
    clearActiveMatch();
    return null;
  }
}

export function clearActiveMatch(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(ACTIVE_MATCH_KEY);
  } catch {
    // Ignore
  }
}

export function recordCompletedMatch(entry: Omit<CompletedMatchRecord, 'id' | 'finishedAt'>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const existing = loadMatchHistory();
    const record: CompletedMatchRecord = {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      finishedAt: Date.now(),
    };
    const next = [record, ...existing].slice(0, 20);
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
}

export function loadMatchHistory(): CompletedMatchRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CompletedMatchRecord[]) : [];
  } catch {
    return [];
  }
}
