import type { Color, Piece, PieceType } from './types';

const PIECE_TYPE_INDEX: Record<PieceType, number> = {
  k: 0,
  a: 1,
  b: 2,
  n: 3,
  r: 4,
  c: 5,
  p: 6,
};

function createSplitMix64(seed: bigint): () => bigint {
  let state = seed;
  return () => {
    state = (state + 0x9e3779b97f4a7c15n) & 0xffffffffffffffffn;
    let z = state;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & 0xffffffffffffffffn;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & 0xffffffffffffffffn;
    return (z ^ (z >> 31n)) & 0xffffffffffffffffn;
  };
}

const nextRand = createSplitMix64(0x4b5944414f323032n);

// 2 colors * 7 piece types * 90 squares
const PIECE_KEYS = new BigUint64Array(2 * 7 * 90);
for (let i = 0; i < PIECE_KEYS.length; i++) {
  PIECE_KEYS[i] = nextRand();
}

export const ZOBRIST_TURN_KEY = nextRand();

export function pieceZobristKey(color: Color, type: PieceType, sqIndex: number): bigint {
  const cIdx = color === 'w' ? 0 : 1;
  const tIdx = PIECE_TYPE_INDEX[type];
  return PIECE_KEYS[(cIdx * 7 + tIdx) * 90 + sqIndex] ?? 0n;
}

export function computeBoardZobrist(board: ReadonlyArray<Piece | null>, turn: Color): bigint {
  let hash = turn === 'b' ? ZOBRIST_TURN_KEY : 0n;
  for (let i = 0; i < 90; i++) {
    const piece = board[i];
    if (piece) {
      hash ^= pieceZobristKey(piece.color, piece.type, i);
    }
  }
  return hash;
}
