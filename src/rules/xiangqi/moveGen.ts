import {
  isInsidePalace,
  isOwnHalf,
  isValidSquare,
  oppositeColor,
  squareIndex,
  type Color,
  type Move,
  type MoveValidationResult,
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

export function findSquareAttackers(
  board: ReadonlyArray<Piece | null>,
  target: Square,
  attackerColor: Color,
  unlockedAdvisorsAndElephants = false,
): Square[] {
  const attackers: Square[] = [];
  const tf = target.file;
  const tr = target.rank;

  // Orthogonal rays: Chariot, Cannon, and direct adjacent General
  for (const [df, dr] of ORTHO_DIRS) {
    let f = tf + df;
    let r = tr + dr;
    let screenFound = false;
    while (isValidSquare(f, r)) {
      const piece = board[squareIndex(f, r)];
      if (piece) {
        if (!screenFound) {
          if (piece.color === attackerColor && piece.type === 'r') {
            attackers.push({ file: f, rank: r });
          } else if (
            piece.color === attackerColor &&
            piece.type === 'k' &&
            Math.abs(f - tf) + Math.abs(r - tr) === 1 &&
            isInsidePalace(tf, tr, attackerColor)
          ) {
            attackers.push({ file: f, rank: r });
          }
          screenFound = true;
        } else {
          if (piece.color === attackerColor && piece.type === 'c') {
            attackers.push({ file: f, rank: r });
          }
          break;
        }
      }
      f += df;
      r += dr;
    }
  }

  // Horse attacks (leg square adjacent to attacker)
  for (const [df, dr] of HORSE_STEPS) {
    const hf = tf - df;
    const hr = tr - dr;
    if (!isValidSquare(hf, hr)) continue;
    const piece = board[squareIndex(hf, hr)];
    if (!piece || piece.color !== attackerColor || piece.type !== 'n') continue;
    const legF = hf + (Math.abs(df) === 2 ? Math.sign(df) : 0);
    const legR = hr + (Math.abs(dr) === 2 ? Math.sign(dr) : 0);
    if (board[squareIndex(legF, legR)] === null) {
      attackers.push({ file: hf, rank: hr });
    }
  }

  // Soldier attacks
  const forwardFromAttacker = attackerColor === 'w' ? 1 : -1;
  const backRank = tr - forwardFromAttacker;
  if (isValidSquare(tf, backRank)) {
    const p = board[squareIndex(tf, backRank)];
    if (p && p.color === attackerColor && p.type === 'p') {
      attackers.push({ file: tf, rank: backRank });
    }
  }
  if (!isOwnHalf(tr, attackerColor)) {
    for (const sideF of [tf - 1, tf + 1]) {
      if (!isValidSquare(sideF, tr)) continue;
      const p = board[squareIndex(sideF, tr)];
      if (p && p.color === attackerColor && p.type === 'p') {
        attackers.push({ file: sideF, rank: tr });
      }
    }
  }

  // Advisor & Elephant diagonal attacks
  for (const [df, dr] of DIAG_STEPS) {
    const af = tf + df;
    const ar = tr + dr;
    if (
      isValidSquare(af, ar) &&
      (unlockedAdvisorsAndElephants ||
        (isInsidePalace(af, ar, attackerColor) && isInsidePalace(tf, tr, attackerColor)))
    ) {
      const p = board[squareIndex(af, ar)];
      if (p && p.color === attackerColor && p.type === 'a') {
        attackers.push({ file: af, rank: ar });
      }
    }

    const bf = tf + df * 2;
    const br = tr + dr * 2;
    if (
      isValidSquare(bf, br) &&
      (unlockedAdvisorsAndElephants ||
        (isOwnHalf(br, attackerColor) && isOwnHalf(tr, attackerColor)))
    ) {
      const p = board[squareIndex(bf, br)];
      if (
        p &&
        p.color === attackerColor &&
        p.type === 'b' &&
        board[squareIndex(tf + df, tr + dr)] === null
      ) {
        attackers.push({ file: bf, rank: br });
      }
    }
  }

  return attackers;
}

export function isSquareAttackedBy(
  board: ReadonlyArray<Piece | null>,
  target: Square,
  attackerColor: Color,
  unlockedAdvisorsAndElephants = false,
): boolean {
  return findSquareAttackers(board, target, attackerColor, unlockedAdvisorsAndElephants).length > 0;
}

export function findCheckingSquares(
  board: ReadonlyArray<Piece | null>,
  color: Color,
): Square[] {
  const general = findGeneral(board, color);
  if (!general) return [];
  return findSquareAttackers(board, general, oppositeColor(color), false);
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

export function validatePieceMovePattern(
  board: ReadonlyArray<Piece | null>,
  turn: Color,
  move: Move,
  effectivePiece?: Piece,
  unlockedAdvisorsAndElephants = false,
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

  if (move.from.file === move.to.file && move.from.rank === move.to.rank) {
    return {
      valid: false,
      code: 'same-square',
      title: 'Nước đi không hợp lệ',
      message: 'Quân cờ phải di chuyển tới một ô khác.',
    };
  }

  const rawPiece = board[squareIndex(move.from.file, move.from.rank)];
  const piece = effectivePiece ?? rawPiece;
  if (!rawPiece || !piece) {
    return {
      valid: false,
      code: 'no-piece',
      title: 'Không có quân cờ',
      message: 'Ô xuất phát không có quân cờ.',
    };
  }

  if (piece.color !== turn) {
    return {
      valid: false,
      code: 'wrong-turn',
      title: 'Chưa đến lượt',
      message: 'Không thể điều khiển quân cờ của đối phương.',
    };
  }

  const target = board[squareIndex(move.to.file, move.to.rank)];
  if (target && target.color === turn) {
    return {
      valid: false,
      code: 'capture-own',
      title: 'Nước đi không hợp lệ',
      message: 'Không thể di chuyển vào ô đang có quân cùng phe.',
    };
  }

  const df = move.to.file - move.from.file;
  const dr = move.to.rank - move.from.rank;
  const absDf = Math.abs(df);
  const absDr = Math.abs(dr);

  switch (piece.type) {
    case 'k': {
      if (absDf + absDr !== 1) {
        return {
          valid: false,
          code: 'general-pattern',
          title: 'Nước đi không hợp lệ',
          message: 'Tướng chỉ được đi ngang hoặc dọc từng ô một.',
        };
      }
      if (!isInsidePalace(move.to.file, move.to.rank, turn)) {
        return {
          valid: false,
          code: 'general-palace',
          title: 'Nước đi không hợp lệ',
          message: 'Tướng không được đi ra ngoài phạm vi Cửu cung.',
        };
      }
      break;
    }
    case 'a': {
      if (absDf !== 1 || absDr !== 1) {
        return {
          valid: false,
          code: 'advisor-pattern',
          title: 'Nước đi không hợp lệ',
          message: 'Sĩ chỉ được đi chéo một ô.',
        };
      }
      if (!unlockedAdvisorsAndElephants && !isInsidePalace(move.to.file, move.to.rank, turn)) {
        return {
          valid: false,
          code: 'advisor-palace',
          title: 'Nước đi không hợp lệ',
          message: 'Sĩ chỉ được di chuyển trong phạm vi Cửu cung.',
        };
      }
      break;
    }
    case 'b': {
      if (absDf !== 2 || absDr !== 2) {
        return {
          valid: false,
          code: 'elephant-pattern',
          title: 'Nước đi không hợp lệ',
          message: 'Tượng chỉ được đi chéo đúng hai ô (hình chữ điền).',
        };
      }
      if (!unlockedAdvisorsAndElephants && !isOwnHalf(move.to.rank, turn)) {
        return {
          valid: false,
          code: 'elephant-river',
          title: 'Nước đi không hợp lệ',
          message: 'Tượng không được qua sông.',
        };
      }
      const eyeF = move.from.file + df / 2;
      const eyeR = move.from.rank + dr / 2;
      if (board[squareIndex(eyeF, eyeR)] !== null) {
        return {
          valid: false,
          code: 'elephant-eye',
          title: 'Nước đi không hợp lệ',
          message: 'Tượng bị chặn mắt Tượng.',
        };
      }
      break;
    }
    case 'n': {
      if (!((absDf === 2 && absDr === 1) || (absDf === 1 && absDr === 2))) {
        return {
          valid: false,
          code: 'horse-pattern',
          title: 'Nước đi không hợp lệ',
          message: 'Mã phải di chuyển theo hình chữ L (2×1).',
        };
      }
      const legF = move.from.file + (absDf === 2 ? Math.sign(df) : 0);
      const legR = move.from.rank + (absDr === 2 ? Math.sign(dr) : 0);
      if (board[squareIndex(legF, legR)] !== null) {
        return {
          valid: false,
          code: 'horse-leg',
          title: 'Nước đi không hợp lệ',
          message: 'Mã bị cản chân.',
        };
      }
      break;
    }
    case 'r': {
      if (df !== 0 && dr !== 0) {
        return {
          valid: false,
          code: 'chariot-pattern',
          title: 'Nước đi không hợp lệ',
          message: 'Xe chỉ được đi theo đường thẳng ngang hoặc dọc.',
        };
      }
      const stepF = Math.sign(df);
      const stepR = Math.sign(dr);
      let f = move.from.file + stepF;
      let r = move.from.rank + stepR;
      while (f !== move.to.file || r !== move.to.rank) {
        if (board[squareIndex(f, r)] !== null) {
          return {
            valid: false,
            code: 'chariot-blocked',
            title: 'Nước đi không hợp lệ',
            message: 'Xe không được đi xuyên qua quân khác.',
          };
        }
        f += stepF;
        r += stepR;
      }
      break;
    }
    case 'c': {
      if (df !== 0 && dr !== 0) {
        return {
          valid: false,
          code: 'cannon-pattern',
          title: 'Nước đi không hợp lệ',
          message: 'Pháo chỉ được đi theo đường thẳng ngang hoặc dọc.',
        };
      }
      const stepF = Math.sign(df);
      const stepR = Math.sign(dr);
      let f = move.from.file + stepF;
      let r = move.from.rank + stepR;
      let screens = 0;
      while (f !== move.to.file || r !== move.to.rank) {
        if (board[squareIndex(f, r)] !== null) screens++;
        f += stepF;
        r += stepR;
      }
      if (!target && screens > 0) {
        return {
          valid: false,
          code: 'cannon-jump-empty',
          title: 'Nước đi không hợp lệ',
          message: 'Pháo không được nhảy qua quân khác khi di chuyển không ăn quân.',
        };
      }
      if (target && screens !== 1) {
        return {
          valid: false,
          code: 'cannon-screen',
          title: 'Nước đi không hợp lệ',
          message: 'Pháo phải có đúng một quân làm ngòi khi ăn quân.',
        };
      }
      break;
    }
    case 'p': {
      const forwardSign = turn === 'w' ? 1 : -1;
      if (dr * forwardSign < 0) {
        return {
          valid: false,
          code: 'soldier-backward',
          title: 'Nước đi không hợp lệ',
          message: 'Tốt không được đi lùi.',
        };
      }
      if (absDf + absDr !== 1) {
        return {
          valid: false,
          code: 'soldier-pattern',
          title: 'Nước đi không hợp lệ',
          message: 'Tốt chỉ được đi từng ô một.',
        };
      }
      if (absDf === 1 && isOwnHalf(move.from.rank, turn)) {
        return {
          valid: false,
          code: 'soldier-side-before-river',
          title: 'Nước đi không hợp lệ',
          message: 'Tốt chưa qua sông chỉ được đi thẳng về phía trước.',
        };
      }
      break;
    }
  }

  return { valid: true };
}

export function validateXiangqiMoveOnBoard(
  board: ReadonlyArray<Piece | null>,
  turn: Color,
  move: Move,
): MoveValidationResult {
  const pattern = validatePieceMovePattern(board, turn, move);
  if (!pattern.valid) return pattern;

  const wasInCheck = isInCheck(board, turn);
  const { nextBoard } = applyMoveToBoard(board, move);

  if (areGeneralsFacing(nextBoard)) {
    return {
      valid: false,
      code: 'flying-general',
      title: 'Phạm luật lộ mặt Tướng',
      message: 'Hai Tướng không được đối mặt trực tiếp trên cùng một cột.',
    };
  }

  if (isInCheck(nextBoard, turn)) {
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

export function isMoveLegalOnBoard(
  board: ReadonlyArray<Piece | null>,
  turn: Color,
  move: Move,
): boolean {
  return validateXiangqiMoveOnBoard(board, turn, move).valid;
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
