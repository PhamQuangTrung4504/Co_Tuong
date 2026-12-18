import { squareIndex, type Color, type PieceType } from '../types';
import type { BanqiPiece } from './types';

interface SlotDef {
  file: number;
  rank: number;
  slotType: PieceType;
}

const RED_SLOTS: ReadonlyArray<SlotDef> = [
  { file: 0, rank: 0, slotType: 'r' },
  { file: 1, rank: 0, slotType: 'n' },
  { file: 2, rank: 0, slotType: 'b' },
  { file: 3, rank: 0, slotType: 'a' },
  { file: 5, rank: 0, slotType: 'a' },
  { file: 6, rank: 0, slotType: 'b' },
  { file: 7, rank: 0, slotType: 'n' },
  { file: 8, rank: 0, slotType: 'r' },
  { file: 1, rank: 2, slotType: 'c' },
  { file: 7, rank: 2, slotType: 'c' },
  { file: 0, rank: 3, slotType: 'p' },
  { file: 2, rank: 3, slotType: 'p' },
  { file: 4, rank: 3, slotType: 'p' },
  { file: 6, rank: 3, slotType: 'p' },
  { file: 8, rank: 3, slotType: 'p' },
];

const BLACK_SLOTS: ReadonlyArray<SlotDef> = [
  { file: 0, rank: 9, slotType: 'r' },
  { file: 1, rank: 9, slotType: 'n' },
  { file: 2, rank: 9, slotType: 'b' },
  { file: 3, rank: 9, slotType: 'a' },
  { file: 5, rank: 9, slotType: 'a' },
  { file: 6, rank: 9, slotType: 'b' },
  { file: 7, rank: 9, slotType: 'n' },
  { file: 8, rank: 9, slotType: 'r' },
  { file: 1, rank: 7, slotType: 'c' },
  { file: 7, rank: 7, slotType: 'c' },
  { file: 0, rank: 6, slotType: 'p' },
  { file: 2, rank: 6, slotType: 'p' },
  { file: 4, rank: 6, slotType: 'p' },
  { file: 6, rank: 6, slotType: 'p' },
  { file: 8, rank: 6, slotType: 'p' },
];

export const BANQI_NON_KING_POOL: ReadonlyArray<Exclude<PieceType, 'k'>> = [
  'r', 'r',
  'n', 'n',
  'c', 'c',
  'a', 'a',
  'b', 'b',
  'p', 'p', 'p', 'p', 'p',
];

function defaultRandom(): number {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    return (arr[0] ?? 0) / 0x100000000;
  }
  return Math.random();
}

export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shufflePool(rng: () => number = defaultRandom): Exclude<PieceType, 'k'>[] {
  const pool = [...BANQI_NON_KING_POOL];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }
  return pool;
}

export function createInitialBanqiBoard(rng: () => number = defaultRandom): (BanqiPiece | null)[] {
  const board = new Array<BanqiPiece | null>(90).fill(null);

  // Generals always start face-up at their traditional palaces
  board[squareIndex(4, 0)] = {
    id: 'w-k',
    color: 'w',
    slotType: 'k',
    actualType: 'k',
    revealed: true,
  };
  board[squareIndex(4, 9)] = {
    id: 'b-k',
    color: 'b',
    slotType: 'k',
    actualType: 'k',
    revealed: true,
  };

  const assignSide = (color: Color, slots: ReadonlyArray<SlotDef>) => {
    const shuffled = shufflePool(rng);
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i]!;
      const actualType = shuffled[i]!;
      board[squareIndex(slot.file, slot.rank)] = {
        id: `${color}-${i}`,
        color,
        slotType: slot.slotType,
        actualType,
        revealed: false,
      };
    }
  };

  assignSide('w', RED_SLOTS);
  assignSide('b', BLACK_SLOTS);

  return board;
}
