// Fast 90-square integer piece codes:
// 0 = empty
// +1..+7 = Red (k=1, a=2, b=3, n=4, r=5, c=6, p=7)
// -1..-7 = Black

export const EMPTY = 0;
export const W_KING = 1;
export const W_ADV = 2;
export const W_ELE = 3;
export const W_HORSE = 4;
export const W_ROOK = 5;
export const W_CANNON = 6;
export const W_PAWN = 7;

export const B_KING = -1;
export const B_ADV = -2;
export const B_ELE = -3;
export const B_HORSE = -4;
export const B_ROOK = -5;
export const B_CANNON = -6;
export const B_PAWN = -7;

export const PIECE_MG_VALUE = [0, 10000, 120, 120, 410, 900, 450, 65] as const;
export const PIECE_EG_VALUE = [0, 10000, 130, 130, 445, 950, 420, 145] as const;
export const PHASE_WEIGHT = [0, 0, 1, 1, 2, 4, 2, 0] as const;
export const MAX_PHASE = 24;

// 10 ranks (0 = Red home .. 9 = Black home) x 9 files (0..8), mirrored symmetrically across file 4
const ROOK_PST = [
  -6, 6, 4, 12, 0, 12, 4, 6, -6,
   4, 8, 8, 16, 8, 16, 8, 8, 4,
   0, 8, 4, 14, 4, 14, 4, 8, 0,
   6, 12, 10, 16, 10, 16, 10, 12, 6,
  10, 16, 16, 20, 16, 20, 16, 16, 10,
  14, 18, 18, 22, 18, 22, 18, 18, 14,
  16, 22, 22, 26, 22, 26, 22, 22, 16,
  18, 26, 24, 30, 26, 30, 24, 26, 18,
  20, 28, 26, 32, 28, 32, 26, 28, 20,
  12, 18, 18, 24, 18, 24, 18, 18, 12,
];

const HORSE_PST = [
  -8, -4,  0,  2, -6,  2,  0, -4, -8,
  -4,  4,  8,  6,  4,  6,  8,  4, -4,
   0,  6, 14, 12,  8, 12, 14,  6,  0,
   2, 10, 16, 18, 14, 18, 16, 10,  2,
   4, 12, 18, 22, 20, 22, 18, 12,  4,
   6, 16, 22, 26, 24, 26, 22, 16,  6,
   8, 18, 26, 28, 26, 28, 26, 18,  8,
  10, 20, 26, 26, 22, 26, 26, 20, 10,
   4, 12, 18, 18, 12, 18, 18, 12,  4,
  -6,  0,  6,  8,  2,  8,  6,  0, -6,
];

const CANNON_PST = [
   0,  2,  4,  2,  6,  2,  4,  2,  0,
   2,  4,  6,  6,  8,  6,  6,  4,  2,
   4,  6, 10,  8, 16,  8, 10,  6,  4,
   4,  6,  8, 10, 14, 10,  8,  6,  4,
   6,  8, 10, 12, 14, 12, 10,  8,  6,
   6,  8, 12, 14, 16, 14, 12,  8,  6,
   8, 10, 12, 14, 14, 14, 12, 10,  8,
   8, 10, 10, 10, 10, 10, 10, 10,  8,
   4,  6,  8,  6,  4,  6,  8,  6,  4,
   0,  4,  6,  2,  0,  2,  6,  4,  0,
];

const PAWN_PST = [
   0,  0,  0,  0,  0,  0,  0,  0,  0,
   0,  0,  0,  0,  0,  0,  0,  0,  0,
   0,  0,  0,  0,  0,  0,  0,  0,  0,
   2,  0,  4,  0,  8,  0,  4,  0,  2,
   6,  0, 10,  0, 16,  0, 10,  0,  6,
  12, 20, 26, 30, 34, 30, 26, 20, 12,
  16, 28, 36, 44, 48, 44, 36, 28, 16,
  18, 32, 44, 54, 58, 54, 44, 32, 18,
  14, 28, 40, 50, 52, 50, 40, 28, 14,
   4, 12, 18, 22, 22, 22, 18, 12,  4,
];

const KING_PST = [
   0, 0, 0, 8, 16, 8, 0, 0, 0,
   0, 0, 0, 4,  8, 4, 0, 0, 0,
   0, 0, 0, 0,  2, 0, 0, 0, 0,
   0, 0, 0, 0,  0, 0, 0, 0, 0,
   0, 0, 0, 0,  0, 0, 0, 0, 0,
   0, 0, 0, 0,  0, 0, 0, 0, 0,
   0, 0, 0, 0,  0, 0, 0, 0, 0,
   0, 0, 0, 0,  0, 0, 0, 0, 0,
   0, 0, 0, 0,  0, 0, 0, 0, 0,
   0, 0, 0, 0,  0, 0, 0, 0, 0,
];

const ADVISOR_PST = [
   0, 0, 0, 8,  0, 8, 0, 0, 0,
   0, 0, 0, 0, 16, 0, 0, 0, 0,
   0, 0, 0, 6,  0, 6, 0, 0, 0,
   0, 0, 0, 0,  0, 0, 0, 0, 0,
   0, 0, 0, 0,  0, 0, 0, 0, 0,
   0, 0, 0, 0,  0, 0, 0, 0, 0,
   0, 0, 0, 0,  0, 0, 0, 0, 0,
   0, 0, 0, 0,  0, 0, 0, 0, 0,
   0, 0, 0, 0,  0, 0, 0, 0, 0,
   0, 0, 0, 0,  0, 0, 0, 0, 0,
];

const ELEPHANT_PST = [
   0, 0,  8, 0,  0, 0,  8, 0, 0,
   0, 0,  0, 0,  0, 0,  0, 0, 0,
   4, 0,  0, 0, 14, 0,  0, 0, 4,
   0, 0,  0, 0,  0, 0,  0, 0, 0,
   0, 0,  6, 0,  0, 0,  6, 0, 0,
   0, 0,  0, 0,  0, 0,  0, 0, 0,
   0, 0,  0, 0,  0, 0,  0, 0, 0,
   0, 0,  0, 0,  0, 0,  0, 0, 0,
   0, 0,  0, 0,  0, 0,  0, 0, 0,
   0, 0,  0, 0,  0, 0,  0, 0, 0,
];

const PST_TABLES: ReadonlyArray<ReadonlyArray<number>> = [
  [],
  KING_PST,
  ADVISOR_PST,
  ELEPHANT_PST,
  HORSE_PST,
  ROOK_PST,
  CANNON_PST,
  PAWN_PST,
];

export function evaluateBoard(board: Int8Array, turnSign: 1 | -1): number {
  let mg = 0;
  let eg = 0;
  let phase = 0;
  let redAdvisors = 0;
  let redElephants = 0;
  let blackAdvisors = 0;
  let blackElephants = 0;

  for (let sq = 0; sq < 90; sq++) {
    const p = board[sq]!;
    if (p === 0) continue;

    const absP = p > 0 ? p : -p;
    const isRed = p > 0;
    const rank = Math.floor(sq / 9);
    const file = sq % 9;
    const pstSq = isRed ? sq : (9 - rank) * 9 + file;
    const pstVal = PST_TABLES[absP]?.[pstSq] ?? 0;

    const mgScore = (PIECE_MG_VALUE[absP] ?? 0) + pstVal;
    const egScore = (PIECE_EG_VALUE[absP] ?? 0) + pstVal;
    phase += PHASE_WEIGHT[absP] ?? 0;

    if (isRed) {
      mg += mgScore;
      eg += egScore;
      if (absP === W_ADV) redAdvisors++;
      else if (absP === W_ELE) redElephants++;
      else if (absP === W_ROOK) {
        // Open/semi-open file bonus for Chariot
        let ownPawnOnFile = false;
        for (let r = 0; r < 10; r++) {
          if (board[r * 9 + file] === W_PAWN) {
            ownPawnOnFile = true;
            break;
          }
        }
        if (!ownPawnOnFile) {
          mg += 14;
          eg += 10;
        }
      }
    } else {
      mg -= mgScore;
      eg -= egScore;
      if (absP === W_ADV) blackAdvisors++;
      else if (absP === W_ELE) blackElephants++;
      else if (absP === W_ROOK) {
        let ownPawnOnFile = false;
        for (let r = 0; r < 10; r++) {
          if (board[r * 9 + file] === B_PAWN) {
            ownPawnOnFile = true;
            break;
          }
        }
        if (!ownPawnOnFile) {
          mg -= 14;
          eg -= 10;
        }
      }
    }
  }

  // Full guard formation synergy bonus (Sĩ Tượng toàn)
  if (redAdvisors === 2 && redElephants === 2) mg += 28;
  if (blackAdvisors === 2 && blackElephants === 2) mg -= 28;

  // Center Cannon bonus if opposing General sits on file 4 without both Advisors
  if (board[2 * 9 + 4] === W_CANNON && blackAdvisors < 2) mg += 18;
  if (board[7 * 9 + 4] === B_CANNON && redAdvisors < 2) mg -= 18;

  const clampedPhase = phase > MAX_PHASE ? MAX_PHASE : phase;
  const score = Math.trunc((mg * clampedPhase + eg * (MAX_PHASE - clampedPhase)) / MAX_PHASE);
  return turnSign === 1 ? score : -score;
}
