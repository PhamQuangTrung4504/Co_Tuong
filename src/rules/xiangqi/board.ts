import {
  isValidSquare,
  squareIndex,
  type Color,
  type Move,
  type Piece,
  type PieceType,
  type Square,
} from '../types';

export const START_FEN =
  'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

const CHAR_TO_PIECE: Record<string, Piece> = {
  K: { type: 'k', color: 'w' },
  A: { type: 'a', color: 'w' },
  B: { type: 'b', color: 'w' },
  E: { type: 'b', color: 'w' },
  N: { type: 'n', color: 'w' },
  H: { type: 'n', color: 'w' },
  R: { type: 'r', color: 'w' },
  C: { type: 'c', color: 'w' },
  P: { type: 'p', color: 'w' },
  k: { type: 'k', color: 'b' },
  a: { type: 'a', color: 'b' },
  b: { type: 'b', color: 'b' },
  e: { type: 'b', color: 'b' },
  n: { type: 'n', color: 'b' },
  h: { type: 'n', color: 'b' },
  r: { type: 'r', color: 'b' },
  c: { type: 'c', color: 'b' },
  p: { type: 'p', color: 'b' },
};

const PIECE_TO_CHAR: Record<Color, Record<PieceType, string>> = {
  w: { k: 'K', a: 'A', b: 'B', n: 'N', r: 'R', c: 'C', p: 'P' },
  b: { k: 'k', a: 'a', b: 'b', n: 'n', r: 'r', c: 'c', p: 'p' },
};

export type XiangqiBoard = (Piece | null)[];

export interface XiangqiPosition {
  board: XiangqiBoard;
  turn: Color;
  halfmoveClock: number;
  fullmoveNumber: number;
}

export function createEmptyBoard(): XiangqiBoard {
  return new Array<Piece | null>(90).fill(null);
}

export function cloneBoard(board: ReadonlyArray<Piece | null>): XiangqiBoard {
  return board.map((piece) => (piece ? { ...piece } : null));
}

export function pieceAt(board: ReadonlyArray<Piece | null>, file: number, rank: number): Piece | null {
  if (!isValidSquare(file, rank)) return null;
  return board[squareIndex(file, rank)] ?? null;
}

export function findGeneral(board: ReadonlyArray<Piece | null>, color: Color): Square | null {
  const minRank = color === 'w' ? 0 : 7;
  const maxRank = color === 'w' ? 2 : 9;
  for (let rank = minRank; rank <= maxRank; rank++) {
    for (let file = 3; file <= 5; file++) {
      const piece = board[squareIndex(file, rank)];
      if (piece && piece.color === color && piece.type === 'k') {
        return { file, rank };
      }
    }
  }
  return null;
}

export function squareToUcci(sq: Square): string {
  return `${String.fromCharCode(97 + sq.file)}${sq.rank}`;
}

export function ucciToSquare(text: string): Square {
  if (text.length !== 2) {
    throw new Error(`Invalid UCCI square: ${text}`);
  }
  const file = text.charCodeAt(0) - 97;
  const rank = text.charCodeAt(1) - 48;
  if (!isValidSquare(file, rank)) {
    throw new Error(`Out-of-bounds UCCI square: ${text}`);
  }
  return { file, rank };
}

export function moveToUcci(move: Move): string {
  return `${squareToUcci(move.from)}${squareToUcci(move.to)}`;
}

export function ucciToMove(text: string): Move {
  const trimmed = text.trim().toLowerCase();
  if (trimmed.length !== 4) {
    throw new Error(`Invalid UCCI move: ${text}`);
  }
  return {
    from: ucciToSquare(trimmed.slice(0, 2)),
    to: ucciToSquare(trimmed.slice(2, 4)),
  };
}

export function parseFen(fen: string): XiangqiPosition {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 2) {
    throw new Error(`Invalid Xiangqi FEN: ${fen}`);
  }
  const [boardPart, turnPart, , , halfStr, fullStr] = parts;
  if (!boardPart) throw new Error(`Invalid Xiangqi FEN board: ${fen}`);
  const rows = boardPart.split('/');
  if (rows.length !== 10) {
    throw new Error(`Xiangqi FEN must have 10 ranks, got ${rows.length}`);
  }

  const board = createEmptyBoard();
  for (let rowIdx = 0; rowIdx < 10; rowIdx++) {
    const rank = 9 - rowIdx;
    const row = rows[rowIdx] ?? '';
    let file = 0;
    for (const ch of row) {
      if (ch >= '1' && ch <= '9') {
        file += Number(ch);
      } else {
        const piece = CHAR_TO_PIECE[ch];
        if (!piece) {
          throw new Error(`Invalid FEN piece '${ch}' in ${fen}`);
        }
        if (file > 8) {
          throw new Error(`Rank overflow in FEN row '${row}'`);
        }
        board[squareIndex(file, rank)] = { ...piece };
        file++;
      }
    }
    if (file !== 9) {
      throw new Error(`Rank ${rank} has ${file} files instead of 9`);
    }
  }

  if (turnPart !== 'w' && turnPart !== 'r' && turnPart !== 'b') {
    throw new Error(`Invalid FEN turn '${turnPart}'`);
  }
  const turn: Color = turnPart === 'b' ? 'b' : 'w';
  const halfmoveClock = halfStr ? Math.max(0, Number.parseInt(halfStr, 10) || 0) : 0;
  const fullmoveNumber = fullStr ? Math.max(1, Number.parseInt(fullStr, 10) || 1) : 1;

  return { board, turn, halfmoveClock, fullmoveNumber };
}

export function toFen(pos: XiangqiPosition): string {
  const rows: string[] = [];
  for (let rank = 9; rank >= 0; rank--) {
    let row = '';
    let empty = 0;
    for (let file = 0; file < 9; file++) {
      const piece = pos.board[squareIndex(file, rank)];
      if (!piece) {
        empty++;
      } else {
        if (empty > 0) {
          row += String(empty);
          empty = 0;
        }
        row += PIECE_TO_CHAR[piece.color][piece.type];
      }
    }
    if (empty > 0) {
      row += String(empty);
    }
    rows.push(row);
  }
  return `${rows.join('/')} ${pos.turn} - - ${pos.halfmoveClock} ${pos.fullmoveNumber}`;
}
