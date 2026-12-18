import {
  indexToSquare,
  oppositeColor,
  squareIndex,
  type Color,
  type GameStatus,
  type Move,
  type Piece,
  type PieceType,
  type RepetitionRule,
  type Square,
} from '../types';
import { moveToUcci, type XiangqiPosition } from './board';
import {
  applyMoveToBoard,
  generateLegalMoves,
  generatePseudoMovesForPiece,
  isInCheck,
  isMoveLegalOnBoard,
  isSquareAttackedBy,
} from './moveGen';

export interface XiangqiMoveRecord {
  ucci: string;
  notation: string;
  move: Move;
  piece: Piece;
  captured: Piece | null;
  check: boolean;
  fenBefore: string;
  fenAfter: string;
  zobristAfter: bigint;
  halfmoveBefore: number;
  fullmoveBefore: number;
  chasedSquares: number[];
}

const PIECE_VN_NAME: Record<PieceType, string> = {
  k: 'Tướng',
  a: 'Sĩ',
  b: 'Tượng',
  n: 'Mã',
  r: 'Xe',
  c: 'Pháo',
  p: 'Tốt',
};

const PIECE_VALUE_RANK: Record<PieceType, number> = {
  k: 100,
  r: 9,
  c: 4.5,
  n: 4,
  a: 2,
  b: 2,
  p: 1,
};

function formatFileLabel(file: number, color: Color): string {
  // Traditional Xiangqi file numbering from player's right to left: 1..9
  const num = color === 'w' ? 9 - file : file + 1;
  return String(num);
}

export function formatXiangqiNotation(
  move: Move,
  piece: Piece,
  check: boolean,
  mate: boolean,
): string {
  const fromFile = formatFileLabel(move.from.file, piece.color);
  const toFile = formatFileLabel(move.to.file, piece.color);
  const dr = move.to.rank - move.from.rank;
  const forwardSign = piece.color === 'w' ? 1 : -1;
  const name = PIECE_VN_NAME[piece.type];

  let action: string;
  let target: string;

  if (dr === 0) {
    action = '=';
    target = toFile;
  } else {
    action = dr * forwardSign > 0 ? '.' : '/';
    if (piece.type === 'n' || piece.type === 'b' || piece.type === 'a') {
      target = toFile;
    } else {
      target = String(Math.abs(dr));
    }
  }

  const suffix = mate ? '#' : check ? '+' : '';
  return `${name} ${fromFile}${action}${target}${suffix}`;
}

export function hasInsufficientMaterial(board: ReadonlyArray<Piece | null>): boolean {
  for (const piece of board) {
    if (!piece) continue;
    if (piece.type === 'r' || piece.type === 'c' || piece.type === 'n' || piece.type === 'p') {
      return false;
    }
  }
  return true;
}

export function findChasedEnemySquares(
  board: ReadonlyArray<Piece | null>,
  moverColor: Color,
  unlockedAdvisorsAndElephants = false,
): number[] {
  const enemy = oppositeColor(moverColor);
  const chased: number[] = [];

  for (let sq = 0; sq < 90; sq++) {
    const target = board[sq];
    if (!target || target.color !== enemy) continue;
    if (target.type === 'k' || target.type === 'p') continue;

    const targetSq: Square = indexToSquare(sq);
    // Find which friendly pieces legally threaten `targetSq`
    let threatenedByLesserOrUnprotected = false;
    const isProtected = isSquareAttackedBy(board, targetSq, enemy, unlockedAdvisorsAndElephants);

    for (let f = 0; f < 9 && !threatenedByLesserOrUnprotected; f++) {
      for (let r = 0; r < 10; r++) {
        const attacker = board[squareIndex(f, r)];
        if (!attacker || attacker.color !== moverColor) continue;
        if (attacker.type === 'k') continue;
        const pseudo = generatePseudoMovesForPiece(
          board,
          { file: f, rank: r },
          attacker,
          unlockedAdvisorsAndElephants,
        );
        const hits = pseudo.some(
          (m) =>
            m.to.file === targetSq.file &&
            m.to.rank === targetSq.rank &&
            isMoveLegalOnBoard(board, moverColor, m),
        );
        if (!hits) continue;

        if (!isProtected || PIECE_VALUE_RANK[attacker.type] < PIECE_VALUE_RANK[target.type]) {
          threatenedByLesserOrUnprotected = true;
          break;
        }
      }
    }

    if (threatenedByLesserOrUnprotected) {
      chased.push(sq);
    }
  }

  return chased;
}

export function evaluateRepetitionOutcome(
  history: ReadonlyArray<{ piece: Piece; check: boolean; zobristAfter: bigint; chasedSquares: number[] }>,
  currentHash: bigint,
  repetitionRule: RepetitionRule,
): { winner: 'w' | 'b' | 'draw'; reason: 'perpetual-check' | 'perpetual-chase' | 'repetition' } | null {
  const matchingIndices: number[] = [];
  for (let i = 0; i < history.length; i++) {
    if (history[i]?.zobristAfter === currentHash) {
      matchingIndices.push(i);
    }
  }

  // Note: initial position is not in history; 2 entries in history + initial = 3 occurrences if startpos,
  // otherwise 3 matching entries in history = 3 occurrences.
  if (matchingIndices.length < 2) return null;

  if (repetitionRule === 'draw-on-repetition') {
    return { winner: 'draw', reason: 'repetition' };
  }

  // When matchingIndices.length === 2 and caller verified hashOccurrences >= 3,
  // the 1st occurrence was the initial position before history[0].
  const cycleMoves =
    matchingIndices.length === 2
      ? history
      : history.slice(matchingIndices[0]! + 1);
  if (cycleMoves.length < 2) {
    return { winner: 'draw', reason: 'repetition' };
  }

  const wMoves = cycleMoves.filter((m) => m.piece.color === 'w');
  const bMoves = cycleMoves.filter((m) => m.piece.color === 'b');

  const wPerpCheck = wMoves.length > 0 && wMoves.every((m) => m.check);
  const bPerpCheck = bMoves.length > 0 && bMoves.every((m) => m.check);

  if (wPerpCheck && !bPerpCheck) {
    return { winner: 'b', reason: 'perpetual-check' };
  }
  if (bPerpCheck && !wPerpCheck) {
    return { winner: 'w', reason: 'perpetual-check' };
  }

  const wPerpChase = wMoves.length > 0 && wMoves.every((m) => m.chasedSquares.length > 0);
  const bPerpChase = bMoves.length > 0 && bMoves.every((m) => m.chasedSquares.length > 0);

  if (wPerpChase && !bPerpChase) {
    return { winner: 'b', reason: 'perpetual-chase' };
  }
  if (bPerpChase && !wPerpChase) {
    return { winner: 'w', reason: 'perpetual-chase' };
  }

  return { winner: 'draw', reason: 'repetition' };
}

export function evaluatePositionStatus(
  pos: XiangqiPosition,
  hashOccurrences: number,
  history: ReadonlyArray<XiangqiMoveRecord>,
  currentHash: bigint,
  repetitionRule: RepetitionRule,
): GameStatus {
  const inCheck = isInCheck(pos.board, pos.turn);
  const legalMoves = generateLegalMoves(pos);

  if (legalMoves.length === 0) {
    return {
      over: true,
      winner: oppositeColor(pos.turn),
      reason: inCheck ? 'checkmate' : 'stalemate',
      inCheck,
      legalMoveCount: 0,
    };
  }

  if (hashOccurrences >= 3) {
    const repOutcome = evaluateRepetitionOutcome(history, currentHash, repetitionRule);
    if (repOutcome) {
      return {
        over: true,
        winner: repOutcome.winner,
        reason: repOutcome.reason,
        inCheck,
        legalMoveCount: legalMoves.length,
      };
    }
    return {
      over: true,
      winner: 'draw',
      reason: 'repetition',
      inCheck,
      legalMoveCount: legalMoves.length,
    };
  }

  if (pos.halfmoveClock >= 120) {
    return {
      over: true,
      winner: 'draw',
      reason: 'sixty-move',
      inCheck,
      legalMoveCount: legalMoves.length,
    };
  }

  if (hasInsufficientMaterial(pos.board)) {
    return {
      over: true,
      winner: 'draw',
      reason: 'insufficient',
      inCheck,
      legalMoveCount: legalMoves.length,
    };
  }

  return {
    over: false,
    winner: null,
    reason: null,
    inCheck,
    legalMoveCount: legalMoves.length,
  };
}

export function moveIsCheck(boardAfterMove: ReadonlyArray<Piece | null>, movedColor: Color): boolean {
  return isInCheck(boardAfterMove, oppositeColor(movedColor));
}

export function findMatchingLegalMove(pos: XiangqiPosition, ucci: string): Move | null {
  const legal = generateLegalMoves(pos);
  const normalized = ucci.trim().toLowerCase();
  for (const move of legal) {
    if (moveToUcci(move) === normalized) {
      return move;
    }
  }
  return null;
}

export function previewBoardCapture(board: ReadonlyArray<Piece | null>, move: Move): Piece | null {
  const { captured } = applyMoveToBoard(board, move);
  return captured;
}
