import {
  isInsidePalace,
  isOwnHalf,
  isValidSquare,
  oppositeColor,
  squareIndex,
  type Color,
  type Move,
  type Piece,
  type Square,
} from '../types';
import {
  cloneBoard,
  findGeneral,
  moveToUcci,
  type XiangqiBoard,
  type XiangqiPosition,
} from './board';

const ORTHO_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const DIAG_STEPS: ReadonlyArray<readonly [number, number]> = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const HORSE_STEPS: ReadonlyArray<
  readonly [number, number, number, number]
> = [
  [1, 2, 0, 1],
  [-1, 2, 0, 1],
  [1, -2, 0, -1],
  [-1, -2, 0, -1],
  [2, 1, 1, 0],
  [2, -1, 1, 0],
  [-2, 1, -1, 0],
  [-2, -1, -1, 0],
];

export function areGeneralsFacing(board: ReadonlyArray<Piece | null>): boolean {
  const red = findGeneral(board, 'w');
  const black = findGeneral(board, 'b');
  if (!red || !black || red.file !== black.file) return false;
  for (let rank = red.rank + 1; rank < black.rank; rank++) {
    if (board[squareIndex(red.file, rank)] !== null) {
      return false;
    }
  }
  return true;
}

export function isSquareAttackedBy(
  board: ReadonlyArray<Piece | null>,
  target: Square,
  attackerColor: Color,
  unlockedAdvisorsAndElephants = false,
): boolean {
  const tf = target.file;
  const tr = target.rank;

  // Orthogonal rays: Chariot, Cannon, and General flying-check
  for (const [df, dr] of ORTHO_DIRS) {
    let f = tf + df;
    let r = tr + dr;
    let screenFound = false;
    while (isValidSquare(f, r)) {
      const piece = board[squareIndex(f, r)];
      if (piece) {
        if (!screenFound) {
          if (piece.color === attackerColor && piece.type === 'r') return true;
          if (piece.color === attackerColor && piece.type === 'k' && (f === tf && r === tr ? false : true)) {
            if (Math.abs(f - tf) + Math.abs(r - tr) === 1 && isInsidePalace(tf, tr, attackerColor)) {
              return true;
            }
          }
          screenFound = true;
        } else {
          if (piece.color === attackerColor && piece.type === 'c') return true;
          break;
        }
      }
      f += df;
      r += dr;
    }
  }

  // Horse attacks (check attacker's leg square, which is adjacent to attacker)
  for (const [df, dr] of HORSE_STEPS) {
    const hf = tf - df;
    const hr = tr - dr;
    if (!isValidSquare(hf, hr)) continue;
    const piece = board[squareIndex(hf, hr)];
    if (!piece || piece.color !== attackerColor || piece.type !== 'n') continue;
    // Leg from attacker (hf, hr) toward target (tf, tr)
    const legF = hf + (Math.abs(df) === 2 ? Math.sign(df) : 0);
    const legR = hr + (Math.abs(dr) === 2 ? Math.sign(dr) : 0);
    if (board[squareIndex(legF, legR)] === null) {
      return true;
    }
  }

  // Soldier attacks
  const forwardFromAttacker = attackerColor === 'w' ? 1 : -1;
  const backRank = tr - forwardFromAttacker;
  if (isValidSquare(tf, backRank)) {
    const p = board[squareIndex(tf, backRank)];
    if (p && p.color === attackerColor && p.type === 'p') return true;
  }
  if (!isOwnHalf(tr, attackerColor)) {
    for (const sideF of [tf - 1, tf + 1]) {
      if (!isValidSquare(sideF, tr)) continue;
      const p = board[squareIndex(sideF, tr)];
      if (p && p.color === attackerColor && p.type === 'p') return true;
    }
  }

  // General direct capture inside palace
  for (const [df, dr] of ORTHO_DIRS) {
    const kf = tf + df;
    const kr = tr + dr;
    if (!isValidSquare(kf, kr)) continue;
    const p = board[squareIndex(kf, kr)];
    if (p && p.color === attackerColor && p.type === 'k' && isInsidePalace(tf, tr, attackerColor)) {
      return true;
    }
  }

  // Advisor & Elephant diagonal attacks (needed for Banqi unlocked pieces and general attack maps)
  if (unlockedAdvisorsAndElephants) {
    for (const [df, dr] of DIAG_STEPS) {
      const af = tf + df;
      const ar = tr + dr;
      if (isValidSquare(af, ar)) {
        const p = board[squareIndex(af, ar)];
        if (p && p.color === attackerColor && p.type === 'a') return true;
      }
      const bf = tf + df * 2;
      const br = tr + dr * 2;
      if (isValidSquare(bf, br)) {
        const p = board[squareIndex(bf, br)];
        if (
          p &&
          p.color === attackerColor &&
          p.type === 'b' &&
          board[squareIndex(tf + df, tr + dr)] === null
        ) {
          return true;
        }
      }
    }
  } else {
    for (const [df, dr] of DIAG_STEPS) {
      const af = tf + df;
      const ar = tr + dr;
      if (isValidSquare(af, ar) && isInsidePalace(af, ar, attackerColor) && isInsidePalace(tf, tr, attackerColor)) {
        const p = board[squareIndex(af, ar)];
        if (p && p.color === attackerColor && p.type === 'a') return true;
      }
      const bf = tf + df * 2;
      const br = tr + dr * 2;
      if (
        isValidSquare(bf, br) &&
        isOwnHalf(br, attackerColor) &&
        isOwnHalf(tr, attackerColor)
      ) {
        const p = board[squareIndex(bf, br)];
        if (
          p &&
          p.color === attackerColor &&
          p.type === 'b' &&
          board[squareIndex(tf + df, tr + dr)] === null
        ) {
          return true;
        }
      }
    }
  }

  return false;
}

export function isInCheck(board: ReadonlyArray<Piece | null>, color: Color): boolean {
  const general = findGeneral(board, color);
  if (!general) return true;
  return isSquareAttackedBy(board, general, oppositeColor(color), false);
}

export function generatePseudoMovesForPiece(
  board: ReadonlyArray<Piece | null>,
  from: Square,
  piece: Piece,
  unlockedAdvisorsAndElephants = false,
): Move[] {
  const moves: Move[] = [];
  const { file, rank } = from;
  const { color, type } = piece;

  const pushIfValid = (toF: number, toR: number) => {
    const target = board[squareIndex(toF, toR)];
    if (!target || target.color !== color) {
      moves.push({ from, to: { file: toF, rank: toR } });
    }
  };

  switch (type) {
    case 'k': {
      for (const [df, dr] of ORTHO_DIRS) {
        const nf = file + df;
        const nr = rank + dr;
        if (isInsidePalace(nf, nr, color)) {
          pushIfValid(nf, nr);
        }
      }
      break;
    }
    case 'a': {
      for (const [df, dr] of DIAG_STEPS) {
        const nf = file + df;
        const nr = rank + dr;
        if (!isValidSquare(nf, nr)) continue;
        if (unlockedAdvisorsAndElephants || isInsidePalace(nf, nr, color)) {
          pushIfValid(nf, nr);
        }
      }
      break;
    }
    case 'b': {
      for (const [df, dr] of DIAG_STEPS) {
        const eyeF = file + df;
        const eyeR = rank + dr;
        const nf = file + df * 2;
        const nr = rank + dr * 2;
        if (!isValidSquare(nf, nr)) continue;
        if (!unlockedAdvisorsAndElephants && !isOwnHalf(nr, color)) continue;
        if (board[squareIndex(eyeF, eyeR)] === null) {
          pushIfValid(nf, nr);
        }
      }
      break;
    }
    case 'n': {
      for (const [df, dr, legF, legR] of HORSE_STEPS) {
        const nf = file + df;
        const nr = rank + dr;
        if (!isValidSquare(nf, nr)) continue;
        if (board[squareIndex(file + legF, rank + legR)] === null) {
          pushIfValid(nf, nr);
        }
      }
      break;
    }
    case 'r': {
      for (const [df, dr] of ORTHO_DIRS) {
        let nf = file + df;
        let nr = rank + dr;
        while (isValidSquare(nf, nr)) {
          const target = board[squareIndex(nf, nr)];
          if (!target) {
            moves.push({ from, to: { file: nf, rank: nr } });
          } else {
            if (target.color !== color) {
              moves.push({ from, to: { file: nf, rank: nr } });
            }
            break;
          }
          nf += df;
          nr += dr;
        }
      }
      break;
    }
    case 'c': {
      for (const [df, dr] of ORTHO_DIRS) {
        let nf = file + df;
        let nr = rank + dr;
        let screen = false;
        while (isValidSquare(nf, nr)) {
          const target = board[squareIndex(nf, nr)];
          if (!screen) {
            if (!target) {
              moves.push({ from, to: { file: nf, rank: nr } });
            } else {
              screen = true;
            }
          } else if (target) {
            if (target.color !== color) {
              moves.push({ from, to: { file: nf, rank: nr } });
            }
            break;
          }
          nf += df;
          nr += dr;
        }
      }
      break;
    }
    case 'p': {
      const forward = color === 'w' ? 1 : -1;
      if (isValidSquare(file, rank + forward)) {
        pushIfValid(file, rank + forward);
      }
      if (!isOwnHalf(rank, color)) {
        if (isValidSquare(file - 1, rank)) pushIfValid(file - 1, rank);
        if (isValidSquare(file + 1, rank)) pushIfValid(file + 1, rank);
      }
      break;
    }
  }

  return moves;
}

export function applyMoveToBoard(board: ReadonlyArray<Piece | null>, move: Move): {
  nextBoard: XiangqiBoard;
  captured: Piece | null;
} {
  const nextBoard = cloneBoard(board);
  const fromIdx = squareIndex(move.from.file, move.from.rank);
  const toIdx = squareIndex(move.to.file, move.to.rank);
  const moving = nextBoard[fromIdx];
  if (!moving) {
    throw new Error(`No piece at source square ${moveToUcci(move)}`);
  }
  const captured = nextBoard[toIdx] ?? null;
  nextBoard[toIdx] = moving;
  nextBoard[fromIdx] = null;
  return { nextBoard, captured };
}

export function isMoveLegalOnBoard(
  board: ReadonlyArray<Piece | null>,
  turn: Color,
  move: Move,
): boolean {
  const piece = board[squareIndex(move.from.file, move.from.rank)];
  if (!piece || piece.color !== turn) return false;
  const { nextBoard } = applyMoveToBoard(board, move);
  if (areGeneralsFacing(nextBoard)) return false;
  if (isInCheck(nextBoard, turn)) return false;
  return true;
}

export function generateLegalMovesFrom(pos: XiangqiPosition, from: Square): Move[] {
  const piece = pos.board[squareIndex(from.file, from.rank)];
  if (!piece || piece.color !== pos.turn) return [];
  const pseudo = generatePseudoMovesForPiece(pos.board, from, piece, false);
  return pseudo.filter((move) => isMoveLegalOnBoard(pos.board, pos.turn, move));
}

export function generateLegalMoves(pos: XiangqiPosition): Move[] {
  const legal: Move[] = [];
  for (let rank = 0; rank < 10; rank++) {
    for (let file = 0; file < 9; file++) {
      const piece = pos.board[squareIndex(file, rank)];
      if (!piece || piece.color !== pos.turn) continue;
      const pseudo = generatePseudoMovesForPiece(pos.board, { file, rank }, piece, false);
      for (const move of pseudo) {
        if (isMoveLegalOnBoard(pos.board, pos.turn, move)) {
          legal.push(move);
        }
      }
    }
  }
  return legal;
}

export function applyMove(pos: XiangqiPosition, move: Move): {
  nextPosition: XiangqiPosition;
  piece: Piece;
  captured: Piece | null;
} {
  const piece = pos.board[squareIndex(move.from.file, move.from.rank)];
  if (!piece || piece.color !== pos.turn) {
    throw new Error(`Invalid move ${moveToUcci(move)} for side ${pos.turn}`);
  }
  const { nextBoard, captured } = applyMoveToBoard(pos.board, move);
  if (areGeneralsFacing(nextBoard) || isInCheck(nextBoard, pos.turn)) {
    throw new Error(`Illegal move (self-check or facing generals): ${moveToUcci(move)}`);
  }
  return {
    nextPosition: {
      board: nextBoard,
      turn: oppositeColor(pos.turn),
      halfmoveClock: captured ? 0 : pos.halfmoveClock + 1,
      fullmoveNumber: pos.turn === 'b' ? pos.fullmoveNumber + 1 : pos.fullmoveNumber,
    },
    piece: { ...piece },
    captured: captured ? { ...captured } : null,
  };
}
