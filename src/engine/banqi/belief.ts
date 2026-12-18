import { createSeededRng } from '../../rules/banqi/setup';
import type { HiddenPoolCounts, PublicBanqiPiece, PublicBanqiView } from '../../rules/banqi/types';
import type { Color, PieceType } from '../../rules/types';

export interface DeterminizedPiece {
  color: Color;
  slotType: PieceType;
  revealed: boolean;
  actualType: PieceType;
}

export const BANQI_REVEALED_VALUES: Record<PieceType, number> = {
  k: 10000,
  r: 900,
  c: 450,
  n: 410,
  b: 245, // Unlocked across river in Vietnamese Cờ Úp
  a: 230, // Unlocked across the whole board in Vietnamese Cờ Úp
  p: 95,
};

export function poolTotalCount(pool: HiddenPoolCounts): number {
  return pool.r + pool.n + pool.c + pool.a + pool.b + pool.p;
}

export function expectedHiddenPieceValue(pool: HiddenPoolCounts): number {
  const total = poolTotalCount(pool);
  if (total === 0) return 0;
  const sum =
    pool.r * BANQI_REVEALED_VALUES.r +
    pool.n * BANQI_REVEALED_VALUES.n +
    pool.c * BANQI_REVEALED_VALUES.c +
    pool.a * BANQI_REVEALED_VALUES.a +
    pool.b * BANQI_REVEALED_VALUES.b +
    pool.p * BANQI_REVEALED_VALUES.p;
  return sum / total;
}

function expandPool(pool: HiddenPoolCounts): Exclude<PieceType, 'k'>[] {
  const list: Exclude<PieceType, 'k'>[] = [];
  const types: Exclude<PieceType, 'k'>[] = ['r', 'n', 'c', 'a', 'b', 'p'];
  for (const t of types) {
    const count = pool[t];
    for (let i = 0; i < count; i++) {
      list.push(t);
    }
  }
  return list;
}

function shuffleInPlace<T>(arr: T[], rng: () => number): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
}

/**
 * Samples a single consistent world from the public belief state ONLY.
 * Never touches hidden ground truth because PublicBanqiPiece has actualType === null when hidden.
 */
export function sampleDeterminizedWorld(
  view: PublicBanqiView,
  rng: () => number,
): (DeterminizedPiece | null)[] {
  const redHiddenIndices: number[] = [];
  const blackHiddenIndices: number[] = [];
  const board: (DeterminizedPiece | null)[] = new Array(90).fill(null);

  for (let sq = 0; sq < 90; sq++) {
    const p: PublicBanqiPiece | null = view.board[sq] ?? null;
    if (!p) continue;
    if (p.revealed && p.actualType) {
      board[sq] = {
        color: p.color,
        slotType: p.slotType,
        revealed: true,
        actualType: p.actualType,
      };
    } else {
      if (p.color === 'w') redHiddenIndices.push(sq);
      else blackHiddenIndices.push(sq);
      board[sq] = {
        color: p.color,
        slotType: p.slotType,
        revealed: false,
        actualType: p.slotType,
      };
    }
  }

  const redPool = expandPool(view.hiddenPool.w);
  const blackPool = expandPool(view.hiddenPool.b);
  shuffleInPlace(redPool, rng);
  shuffleInPlace(blackPool, rng);

  for (let i = 0; i < redHiddenIndices.length; i++) {
    const sq = redHiddenIndices[i]!;
    const sampled = redPool[i] ?? board[sq]!.slotType;
    board[sq]!.actualType = sampled;
  }

  for (let i = 0; i < blackHiddenIndices.length; i++) {
    const sq = blackHiddenIndices[i]!;
    const sampled = blackPool[i] ?? board[sq]!.slotType;
    board[sq]!.actualType = sampled;
  }

  return board;
}

export function createDeterminizationBatch(
  view: PublicBanqiView,
  count: number,
  seed?: number,
): (DeterminizedPiece | null)[][] {
  const rng =
    seed !== undefined
      ? createSeededRng(seed)
      : createSeededRng(
          ((Date.now() ^ (view.fullmoveNumber * 2654435761)) >>> 0) +
            view.captured.w.length * 97 +
            view.captured.b.length * 193,
        );
  const worlds: (DeterminizedPiece | null)[][] = [];
  for (let i = 0; i < count; i++) {
    worlds.push(sampleDeterminizedWorld(view, rng));
  }
  return worlds;
}
