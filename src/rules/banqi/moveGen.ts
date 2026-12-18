import {
  isValidSquare,
  oppositeColor,
  squareIndex,
  type Color,
  type Move,
  type MoveValidationResult,
  type Piece,
  type PieceType,
  type Square,
} from '../types';
import {
  areGeneralsFacing,
  findSquareAttackers,
  generatePseudoMovesForPiece,
  isSquareAttackedBy,
  validatePieceMovePattern,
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

function buildSplitBanqiAttackBoards(
  board: ReadonlyArray<BanqiLikePiece | null>,
  defenderColor: Color,
): { hiddenViewBoard: (Piece | null)[]; revealedViewBoard: (Piece | null)[] } {
  const hiddenViewBoard: (Piece | null)[] = new Array(90).fill(null);
  const revealedViewBoard: (Piece | null)[] = new Array(90).fill(null);

  for (let i = 0; i < 90; i++) {
    const p = board[i];
    if (!p) continue;
    if (p.color === defenderColor) {
      const friendlyPiece = toEvalPiece(p);
      hiddenViewBoard[i] = friendlyPiece;
      revealedViewBoard[i] = friendlyPiece;
    } else if (!p.revealed) {
      hiddenViewBoard[i] = { color: p.color, type: p.slotType };
      revealedViewBoard[i] = { color: defenderColor, type: 'p' };
    } else {
      const enemyPiece = { color: p.color, type: p.actualType ?? p.slotType };
      revealedViewBoard[i] = enemyPiece;
      hiddenViewBoard[i] = { color: defenderColor, type: 'p' };
    }
  }

  return { hiddenViewBoard, revealedViewBoard };
}

export function findBanqiCheckingSquares(
  board: ReadonlyArray<BanqiLikePiece | null>,
  color: Color,
): Square[] {
  const general = findBanqiGeneral(board, color);
  if (!general) return [];
  const enemy = oppositeColor(color);
  const { hiddenViewBoard, revealedViewBoard } = buildSplitBanqiAttackBoards(board, color);

  const combined = [
    ...findSquareAttackers(hiddenViewBoard, general, enemy, false),
    ...findSquareAttackers(revealedViewBoard, general, enemy, true),
  ];
  const seen = new Set<number>();
  return combined.filter((sq) => {
    const idx = squareIndex(sq.file, sq.rank);
    if (seen.has(idx)) return false;
    seen.add(idx);
    return true;
  });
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
  const { hiddenViewBoard, revealedViewBoard } = buildSplitBanqiAttackBoards(board, color);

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

export function validateBanqiMove<T extends BanqiLikePiece>(
  board: ReadonlyArray<T | null>,
  turn: Color,
  move: Move,
): MoveValidationResult {
  if (
    !isValidSquare(move.from.file, move.from.rank) ||
    !isValidSquare(move.to.file, move.to.rank)
  ) {
    return {
      valid: false,
      code: 'out-of-bounds',
      title: 'Nước đi không hợp lệ',
      message: 'Vị trí nằm ngoài phạm vi bàn cờ.',
    };
  }

  const rawPiece = board[squareIndex(move.from.file, move.from.rank)];
  if (!rawPiece) {
    return {
      valid: false,
      code: 'no-piece',
      title: 'Không có quân cờ',
      message: 'Ô xuất phát không có quân cờ.',
    };
  }

  const evalBoard = board.map((p) => (p ? toEvalPiece(p) : null));
  const { type, unlockedAdvisorsAndElephants } = effectiveMoveType(rawPiece);
  const pattern = validatePieceMovePattern(
    evalBoard,
    turn,
    move,
    { color: rawPiece.color, type },
    unlockedAdvisorsAndElephants,
  );
  if (!pattern.valid) return pattern;

  const wasInCheck = isBanqiInCheck(board, turn);
  const { nextBoard } = applyBanqiMoveToBoard(board, move);
  if (areBanqiGeneralsFacing(nextBoard)) {
    return {
      valid: false,
      code: 'flying-general',
      title: 'Phạm luật lộ mặt Tướng',
      message: 'Hai Tướng không được đối mặt trực tiếp trên cùng một cột.',
    };
  }
  if (isBanqiInCheck(nextBoard, turn)) {
    if (wasInCheck) {
      return {
        valid: false,
        code: 'still-in-check',
        title: 'TƯỚNG ĐANG BỊ CHIẾU!',
        message:
          'Nước đi này không thể bảo vệ Tướng của bạn. Hãy di chuyển Tướng, bắt quân đang chiếu hoặc thực hiện một nước đi phòng thủ hợp lệ.',
      };
    }
    return {
      valid: false,
      code: 'self-check',
      title: 'Nước đi không hợp lệ',
      message: 'Không thể tự đưa Tướng vào thế bị chiếu.',
    };
  }
  return { valid: true };
}

export function isBanqiMoveLegal<T extends BanqiLikePiece>(
  board: ReadonlyArray<T | null>,
  turn: Color,
  move: Move,
): boolean {
  return validateBanqiMove(board, turn, move).valid;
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
