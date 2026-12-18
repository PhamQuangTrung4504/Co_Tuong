import {
  oppositeColor,
  squareIndex,
  type Color,
  type Move,
  type Piece,
  type PieceType,
  type Square,
} from '../types';
import {
  areGeneralsFacing,
  generatePseudoMovesForPiece,
  isSquareAttackedBy,
} from '../xiangqi/moveGen';
import type { BanqiPiece, PublicBanqiPiece } from './types';

export interface BanqiLikePiece {
  color: Color;
  slotType: PieceType;
  revealed: boolean;
  actualType?: PieceType | null;
}

/**
 * Effective movement piece type under Vietnamese Cờ Úp rules:
 * - Unrevealed pieces move strictly as their starting `slotType` (traditional Xiangqi bounds).
 * - Revealed pieces move as `actualType`, with unlocked Advisor & Elephant able to cross the river.
 */
export function effectiveMoveType(piece: BanqiLikePiece): {
  type: PieceType;
  unlockedAdvisorsAndElephants: boolean;
} {
  if (!piece.revealed) {
    return { type: piece.slotType, unlockedAdvisorsAndElephants: false };
  }
  const type = piece.actualType ?? piece.slotType;
  return { type, unlockedAdvisorsAndElephants: true };
}

function toEvalPiece(piece: BanqiLikePiece): Piece {
  const { type } = effectiveMoveType(piece);
  return { color: piece.color, type };
}

export function findBanqiGeneral(
  board: ReadonlyArray<BanqiLikePiece | null>,
  color: Color,
): Square | null {
  const minRank = color === 'w' ? 0 : 7;
  const maxRank = color === 'w' ? 2 : 9;
  for (let rank = minRank; rank <= maxRank; rank++) {
    for (let file = 3; file <= 5; file++) {
      const p = board[squareIndex(file, rank)];
      if (p && p.color === color && effectiveMoveType(p).type === 'k') {
        return { file, rank };
      }
    }
  }
  return null;
}

export function areBanqiGeneralsFacing(board: ReadonlyArray<BanqiLikePiece | null>): boolean {
  const evalBoard = board.map((p) => (p ? toEvalPiece(p) : null));
  return areGeneralsFacing(evalBoard);
}

/**
 * Checks if `color`'s General is attacked by any enemy piece (both unrevealed slot-type attackers
 * and revealed unlocked attackers, including cross-river Advisors & Elephants).
 */
export function isBanqiInCheck(
  board: ReadonlyArray<BanqiLikePiece | null>,
  color: Color,
): boolean {
  const general = findBanqiGeneral(board, color);
  if (!general) return true;
  const enemy = oppositeColor(color);

  // Split enemy attackers into unrevealed (restricted rules) and revealed (unlocked Advisors/Elephants)
  // For sliding blockers (Chariot/Cannon/Elephant eye/Horse leg), all pieces block regardless of reveal state.
  const hiddenViewBoard: (Piece | null)[] = new Array(90).fill(null);
  const revealedViewBoard: (Piece | null)[] = new Array(90).fill(null);

  for (let i = 0; i < 90; i++) {
    const p = board[i];
    if (!p) continue;
    if (p.color === color) {
      const friendlyPiece = toEvalPiece(p);
      hiddenViewBoard[i] = friendlyPiece;
      revealedViewBoard[i] = friendlyPiece;
    } else if (!p.revealed) {
      hiddenViewBoard[i] = { color: p.color, type: p.slotType };
      // Placeholder neutral blocker for revealedViewBoard so it acts as a screen/blocker without attacking
      revealedViewBoard[i] = { color: color, type: 'p' };
    } else {
      const enemyPiece = { color: p.color, type: p.actualType ?? p.slotType };
      revealedViewBoard[i] = enemyPiece;
      hiddenViewBoard[i] = { color: color, type: 'p' };
    }
  }

  return (
    isSquareAttackedBy(hiddenViewBoard, general, enemy, false) ||
    isSquareAttackedBy(revealedViewBoard, general, enemy, true)
  );
}

export function applyBanqiMoveToBoard<T extends BanqiLikePiece>(
  board: ReadonlyArray<T | null>,
  move: Move,
): { nextBoard: (T | null)[]; captured: T | null } {
  const nextBoard = board.map((p) => (p ? { ...p } : null));
  const fromIdx = squareIndex(move.from.file, move.from.rank);
  const toIdx = squareIndex(move.to.file, move.to.rank);
  const moving = nextBoard[fromIdx];
  if (!moving) {
    throw new Error('No Banqi piece at source square');
  }
  const captured = nextBoard[toIdx] ?? null;
  if (!moving.revealed) {
    moving.revealed = true;
  }
  nextBoard[toIdx] = moving;
  nextBoard[fromIdx] = null;
  return { nextBoard, captured };
}

export function isBanqiMoveLegal<T extends BanqiLikePiece>(
  board: ReadonlyArray<T | null>,
  turn: Color,
  move: Move,
): boolean {
  const piece = board[squareIndex(move.from.file, move.from.rank)];
  if (!piece || piece.color !== turn) return false;
  const { nextBoard } = applyBanqiMoveToBoard(board, move);
  if (areBanqiGeneralsFacing(nextBoard)) return false;
  if (isBanqiInCheck(nextBoard, turn)) return false;
  return true;
}

export function generateBanqiLegalMovesFrom<T extends BanqiLikePiece>(
  board: ReadonlyArray<T | null>,
  turn: Color,
  from: Square,
): Move[] {
  const piece = board[squareIndex(from.file, from.rank)];
  if (!piece || piece.color !== turn) return [];
  const { type, unlockedAdvisorsAndElephants } = effectiveMoveType(piece);
  const evalBoard = board.map((p) => (p ? toEvalPiece(p) : null));
  const pseudo = generatePseudoMovesForPiece(
    evalBoard,
    from,
    { color: piece.color, type },
    unlockedAdvisorsAndElephants,
  );
  return pseudo.filter((move) => isBanqiMoveLegal(board, turn, move));
}

export function generateBanqiLegalMoves<T extends BanqiLikePiece>(
  board: ReadonlyArray<T | null>,
  turn: Color,
): Move[] {
  const legal: Move[] = [];
  for (let rank = 0; rank < 10; rank++) {
    for (let file = 0; file < 9; file++) {
      const piece = board[squareIndex(file, rank)];
      if (!piece || piece.color !== turn) continue;
      const moves = generateBanqiLegalMovesFrom(board, turn, { file, rank });
      for (const m of moves) {
        legal.push(m);
      }
    }
  }
  return legal;
}

export function toPublicBanqiBoard(board: ReadonlyArray<BanqiPiece | null>): (PublicBanqiPiece | null)[] {
  return board.map((p) => {
    if (!p) return null;
    return {
      id: p.id,
      color: p.color,
      slotType: p.slotType,
      revealed: p.revealed,
      actualType: p.revealed ? p.actualType : null,
    };
  });
}
