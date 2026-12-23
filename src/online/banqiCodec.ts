import { BanqiGame, type BanqiSerializedSnapshot } from '../rules/banqi/game';
import type { CapturedTrayItem } from '../state/gameStore';

/**
 * Recursively removes object properties whose value is `undefined` so Firestore
 * writes never throw invalid-argument errors.
 */
export function sanitizeForFirestore<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (val === undefined) continue;
    out[key] = sanitizeForFirestore(val);
  }
  return out as T;
}

/**
 * Computes a deterministic 64-bit hex position hash for Banqi sync verification
 * (combines two 32-bit hashes over the public position key and counters).
 */
export function computeBanqiPositionHash(game: BanqiGame): string {
  const view = game.getPublicView();
  const payload = `${game.currentPositionKey}|${view.halfmoveClock}|${view.captured.w.length}|${view.captured.b.length}`;

  let h1 = 0x811c9dc5 >>> 0;
  let h2 = 0x1505 >>> 0;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = (Math.imul(h2, 33) ^ ch) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function serializeBanqiGame(game: BanqiGame): string {
  return JSON.stringify(sanitizeForFirestore(game.exportSnapshot()));
}

export function deserializeBanqiGame(rawJson: string): BanqiGame {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Dữ liệu bàn cờ Cờ Úp không hợp lệ (JSON lỗi).');
  }

  const snap = parsed as Partial<BanqiSerializedSnapshot> | null;
  if (
    !snap ||
    snap.v !== 1 ||
    !Array.isArray(snap.p) ||
    (snap.t !== 'w' && snap.t !== 'b') ||
    !snap.cap ||
    !Array.isArray(snap.cap.w) ||
    !Array.isArray(snap.cap.b)
  ) {
    throw new Error('Dữ liệu bàn cờ Cờ Úp thiếu trường bắt buộc.');
  }

  return BanqiGame.fromSnapshot(snap as BanqiSerializedSnapshot);
}

export function createInitialBanqiMatchBoard(rng?: () => number): {
  game: BanqiGame;
  board: string;
  positionHash: string;
} {
  const game = new BanqiGame(rng, 'asian-rules');
  return {
    game,
    board: serializeBanqiGame(game),
    positionHash: computeBanqiPositionHash(game),
  };
}

/**
 * Extracts captured tray items strictly from `PublicBanqiView` so unrevealed
 * on-board pieces can never leak across the UI barrier.
 */
export function computeCapturedFromBanqi(game: BanqiGame): {
  byRed: CapturedTrayItem[];
  byBlack: CapturedTrayItem[];
} {
  const view = game.getPublicView();
  return {
    byRed: view.captured.b.map((c) => ({
      type: c.actualType,
      color: 'b',
      wasHidden: c.wasHidden,
    })),
    byBlack: view.captured.w.map((c) => ({
      type: c.actualType,
      color: 'w',
      wasHidden: c.wasHidden,
    })),
  };
}
