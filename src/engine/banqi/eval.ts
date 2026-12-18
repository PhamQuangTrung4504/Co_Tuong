import type { Color, PieceType } from '../../rules/types';
import type { HiddenPoolCounts } from '../../rules/banqi/types';
import {
  BANQI_REVEALED_VALUES,
  expectedHiddenPieceValue,
  type DeterminizedPiece,
} from './belief';

// Bonus for unlocked Advisors & Elephants advancing toward central & enemy territory
const UNLOCKED_DIAGONAL_ADVANCE_BONUS = [
   0,  4,  8, 12, 14, 12,  8,  4,  0,
   2,  8, 12, 16, 18, 16, 12,  8,  2,
   6, 12, 18, 22, 24, 22, 18, 12,  6,
  10, 16, 22, 26, 28, 26, 22, 16, 10,
  12, 20, 26, 30, 34, 30, 26, 20, 12,
  14, 22, 30, 34, 38, 34, 30, 22, 14,
  16, 24, 32, 38, 42, 38, 32, 24, 16,
  14, 22, 30, 36, 40, 36, 30, 22, 14,
  10, 18, 26, 32, 34, 32, 26, 18, 10,
   6, 12, 18, 22, 24, 22, 18, 12,  6,
];

const SLOT_STRATEGIC_MODIFIER: Record<PieceType, number> = {
  k: 0,
  r: 32, // Unflipped piece on Chariot slot threatens Chariot lines on first move
  c: 20, // Cannon slot threat
  n: 14,
  b: 4,
  a: 2,
  p: 0,
};

export function evaluateDeterminizedBanqiBoard(
  board: ReadonlyArray<DeterminizedPiece | null>,
  turn: Color,
  poolSnapshot: Record<Color, HiddenPoolCounts>,
): number {
  let score = 0;
  const expectedHiddenW = expectedHiddenPieceValue(poolSnapshot.w);
  const expectedHiddenB = expectedHiddenPieceValue(poolSnapshot.b);

  for (let sq = 0; sq < 90; sq++) {
    const p = board[sq];
    if (!p) continue;
    const rank = Math.floor(sq / 9);
    const file = sq % 9;
    const pstIdx = p.color === 'w' ? sq : (9 - rank) * 9 + file;
    const sign = p.color === 'w' ? 1 : -1;

    let pieceScore: number;
    if (p.revealed) {
      pieceScore = BANQI_REVEALED_VALUES[p.actualType];
      if (p.actualType === 'a' || p.actualType === 'b') {
        pieceScore += UNLOCKED_DIAGONAL_ADVANCE_BONUS[pstIdx] ?? 0;
      } else if (p.actualType === 'p') {
        const crossed = p.color === 'w' ? rank >= 5 : rank <= 4;
        if (crossed) {
          pieceScore += 45 + (4 - Math.abs(4 - file)) * 8;
        }
      } else if (p.actualType === 'r') {
        pieceScore += Math.min(28, rank * 2);
      }
    } else {
      // Blend determinized hidden identity with public expected hidden pool value
      const detVal = BANQI_REVEALED_VALUES[p.actualType];
      const expVal = p.color === 'w' ? expectedHiddenW : expectedHiddenB;
      pieceScore = detVal * 0.65 + expVal * 0.35 + (SLOT_STRATEGIC_MODIFIER[p.slotType] ?? 0);
    }

    score += sign * pieceScore;
  }

  return turn === 'w' ? score : -score;
}
