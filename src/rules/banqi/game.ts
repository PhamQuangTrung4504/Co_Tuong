import {
  oppositeColor,
  squareIndex,
  type Color,
  type GameStatus,
  type Move,
  type MoveValidationResult,
  type PieceType,
  type RepetitionRule,
  type Square,
  type TerminationReason,
} from '../types';
import { moveToUcci, ucciToMove } from '../xiangqi/board';
import { formatXiangqiNotation } from '../xiangqi/rules';
import {
  applyBanqiMoveToBoard,
  findBanqiCheckingSquares,
  generateBanqiLegalMoves,
  generateBanqiLegalMovesFrom,
  isBanqiInCheck,
  isBanqiMoveLegal,
  toPublicBanqiBoard,
  validateBanqiMove,
} from './moveGen';
import { BANQI_NON_KING_POOL, createInitialBanqiBoard } from './setup';
import type {
  BanqiMoveRecord,
  BanqiPiece,
  HiddenPoolCounts,
  PublicBanqiView,
} from './types';

export interface BanqiSerializedSnapshot {
  v: 1;
  p: Array<[number, string, Color, PieceType, PieceType, 0 | 1]>;
  t: Color;
  hm: number;
  fm: number;
  cap: {
    w: Array<[PieceType, PieceType, 0 | 1]>;
    b: Array<[PieceType, PieceType, 0 | 1]>;
  };
  pks: string[];
  chk: string;
  rule?: RepetitionRule;
}

interface BanqiSnapshot {
  board: (BanqiPiece | null)[];
  turn: Color;
  halfmoveClock: number;
  fullmoveNumber: number;
  positionKey: string;
  captured: PublicBanqiView['captured'];
}

function rleEncodePositionKey(key: string): string {
  return key.replace(/\.{2,}/g, (run) => `:${run.length}`);
}

function rleDecodePositionKey(encoded: string): string {
  return encoded.replace(/:(\d+)/g, (_, countStr: string) => {
    const count = Number.parseInt(countStr, 10);
    return Number.isFinite(count) && count > 0 ? '.'.repeat(count) : '';
  });
}

function cloneCaptured(cap: PublicBanqiView['captured']): PublicBanqiView['captured'] {
  return {
    w: cap.w.map((item) => ({ ...item })),
    b: cap.b.map((item) => ({ ...item })),
  };
}

function emptyPoolCounts(): HiddenPoolCounts {
  return { r: 0, n: 0, c: 0, a: 0, b: 0, p: 0 };
}

function computePublicPositionKey(
  board: ReadonlyArray<BanqiPiece | null>,
  turn: Color,
): string {
  const parts: string[] = [turn];
  for (let i = 0; i < 90; i++) {
    const p = board[i];
    if (!p) {
      parts.push('.');
    } else if (!p.revealed) {
      parts.push(`${p.color}?${p.slotType}`);
    } else {
      parts.push(`${p.color}${p.actualType}`);
    }
  }
  return parts.join('');
}

export class BanqiGame {
  private board: (BanqiPiece | null)[];
  private turn: Color = 'w';
  private halfmoveClock = 0;
  private fullmoveNumber = 1;
  private captured: PublicBanqiView['captured'] = { w: [], b: [] };
  private readonly history: BanqiMoveRecord[] = [];
  private readonly snapshots: BanqiSnapshot[] = [];
  private readonly keyCounts = new Map<string, number>();
  private readonly positionKeys: string[] = [];
  private readonly checkTrail: Array<{ color: Color; check: boolean }> = [];
  private readonly repetitionRule: RepetitionRule;
  private forcedStatus: GameStatus | null = null;
  private cachedStatus: GameStatus | null = null;

  constructor(rng?: () => number, repetitionRule: RepetitionRule = 'asian-rules') {
    this.board = createInitialBanqiBoard(rng);
    this.repetitionRule = repetitionRule;
    const key = computePublicPositionKey(this.board, this.turn);
    this.keyCounts.set(key, 1);
    this.positionKeys.push(key);
  }

  get currentTurn(): Color {
    return this.turn;
  }

  get currentPositionKey(): string {
    return this.positionKeys[this.positionKeys.length - 1] ?? '';
  }

  exportSnapshot(): BanqiSerializedSnapshot {
    const pieces: Array<[number, string, Color, PieceType, PieceType, 0 | 1]> = [];
    for (let i = 0; i < 90; i++) {
      const p = this.board[i];
      if (!p) continue;
      pieces.push([i, p.id, p.color, p.slotType, p.actualType, p.revealed ? 1 : 0]);
    }

    const tailStart = Math.max(0, this.positionKeys.length - 1 - this.halfmoveClock);
    const pks = this.positionKeys.slice(tailStart).map(rleEncodePositionKey);
    const chk = this.checkTrail
      .slice(tailStart)
      .map((entry) => (entry.color === 'w' ? (entry.check ? 'W' : 'w') : entry.check ? 'B' : 'b'))
      .join('');

    return {
      v: 1,
      p: pieces,
      t: this.turn,
      hm: this.halfmoveClock,
      fm: this.fullmoveNumber,
      cap: {
        w: this.captured.w.map((c) => [c.slotType, c.actualType, c.wasHidden ? 1 : 0]),
        b: this.captured.b.map((c) => [c.slotType, c.actualType, c.wasHidden ? 1 : 0]),
      },
      pks,
      chk,
      rule: this.repetitionRule,
    };
  }

  static fromSnapshot(snap: BanqiSerializedSnapshot): BanqiGame {
    const game = new BanqiGame(undefined, snap.rule ?? 'asian-rules');
    const board = new Array<BanqiPiece | null>(90).fill(null);
    for (const tuple of snap.p) {
      const [idx, id, color, slotType, actualType, revealed] = tuple;
      if (idx >= 0 && idx < 90) {
        board[idx] = {
          id,
          color,
          slotType,
          actualType,
          revealed: revealed === 1,
        };
      }
    }

    game.board = board;
    game.turn = snap.t;
    game.halfmoveClock = snap.hm;
    game.fullmoveNumber = snap.fm;
    game.captured = {
      w: snap.cap.w.map(([slotType, actualType, wasHidden]) => ({
        slotType,
        actualType,
        wasHidden: wasHidden === 1,
      })),
      b: snap.cap.b.map(([slotType, actualType, wasHidden]) => ({
        slotType,
        actualType,
        wasHidden: wasHidden === 1,
      })),
    };

    game.positionKeys.length = 0;
    game.keyCounts.clear();
    if (Array.isArray(snap.pks) && snap.pks.length > 0) {
      for (const enc of snap.pks) {
        const key = rleDecodePositionKey(enc);
        game.positionKeys.push(key);
        game.keyCounts.set(key, (game.keyCounts.get(key) ?? 0) + 1);
      }
    } else {
      const key = computePublicPositionKey(board, snap.t);
      game.positionKeys.push(key);
      game.keyCounts.set(key, 1);
    }

    game.checkTrail.length = 0;
    if (typeof snap.chk === 'string') {
      for (let i = 0; i < snap.chk.length; i++) {
        const ch = snap.chk[i]!;
        game.checkTrail.push({
          color: ch === 'w' || ch === 'W' ? 'w' : 'b',
          check: ch === 'W' || ch === 'B',
        });
      }
    }

    game.cachedStatus = null;
    game.forcedStatus = null;
    return game;
  }

  get moves(): ReadonlyArray<BanqiMoveRecord> {
    return this.history;
  }

  get lastMove(): BanqiMoveRecord | null {
    return this.history[this.history.length - 1] ?? null;
  }

  getPublicView(): PublicBanqiView {
    const hiddenPool: Record<Color, HiddenPoolCounts> = {
      w: emptyPoolCounts(),
      b: emptyPoolCounts(),
    };

    for (const pieceType of BANQI_NON_KING_POOL) {
      hiddenPool.w[pieceType]++;
      hiddenPool.b[pieceType]++;
    }

    // Subtract publicly revealed pieces on the board
    for (const p of this.board) {
      if (!p || !p.revealed || p.actualType === 'k') continue;
      const t = p.actualType as Exclude<PieceType, 'k'>;
      hiddenPool[p.color][t] = Math.max(0, hiddenPool[p.color][t] - 1);
    }

    // Subtract publicly captured pieces (capturing reveals identity!)
    for (const color of ['w', 'b'] as const) {
      for (const cap of this.captured[color]) {
        if (cap.actualType === 'k') continue;
        const t = cap.actualType as Exclude<PieceType, 'k'>;
        hiddenPool[color][t] = Math.max(0, hiddenPool[color][t] - 1);
      }
    }

    return {
      board: toPublicBanqiBoard(this.board),
      turn: this.turn,
      halfmoveClock: this.halfmoveClock,
      fullmoveNumber: this.fullmoveNumber,
      hiddenPool,
      captured: cloneCaptured(this.captured),
      recentPositionKeys: this.positionKeys.slice(-16),
    };
  }

  /**
   * Authoritative board state for UI rendering of the user's own or revealed pieces.
   * For unrevealed pieces, the UI still only renders the face-down shell until revealed.
   */
  getBoardSnapshotForRenderer(): (BanqiPiece | null)[] {
    return this.board.map((p) => (p ? { ...p } : null));
  }

  legalMoves(): Move[] {
    if (this.status().over) return [];
    return generateBanqiLegalMoves(this.board, this.turn);
  }

  legalMovesFrom(from: Square): Move[] {
    if (this.status().over) return [];
    return generateBanqiLegalMovesFrom(this.board, this.turn, from);
  }

  validateMove(move: Move): MoveValidationResult {
    const st = this.status();
    if (st.over) {
      return {
        valid: false,
        code: 'game-over',
        title: 'Ván đấu đã kết thúc',
        message: 'Không thể tiếp tục đi quân khi ván đấu đã kết thúc.',
      };
    }
    return validateBanqiMove(this.board, this.turn, move);
  }

  isLegal(move: Move): boolean {
    if (this.status().over) return false;
    return isBanqiMoveLegal(this.board, this.turn, move);
  }

  getCheckingSquares(color = this.turn): Square[] {
    return findBanqiCheckingSquares(this.board, color);
  }

  isCheck(color = this.turn): boolean {
    return isBanqiInCheck(this.board, color);
  }

  status(): GameStatus {
    if (this.forcedStatus) return this.forcedStatus;
    if (this.cachedStatus) return this.cachedStatus;

    const inCheck = isBanqiInCheck(this.board, this.turn);
    const legal = generateBanqiLegalMoves(this.board, this.turn);

    if (legal.length === 0) {
      this.cachedStatus = {
        over: true,
        winner: oppositeColor(this.turn),
        reason: inCheck ? 'checkmate' : 'stalemate',
        inCheck,
        legalMoveCount: 0,
      };
      return this.cachedStatus;
    }

    const curKey = this.positionKeys[this.positionKeys.length - 1] ?? '';
    const count = this.keyCounts.get(curKey) ?? 1;
    if (count >= 3) {
      const firstIdx = this.positionKeys.indexOf(curKey);
      if (this.repetitionRule === 'asian-rules' && firstIdx >= 0) {
        const cycleMoves = this.checkTrail.slice(firstIdx);
        const wMoves = cycleMoves.filter((m) => m.color === 'w');
        const bMoves = cycleMoves.filter((m) => m.color === 'b');
        const wPerp = wMoves.length > 0 && wMoves.every((m) => m.check);
        const bPerp = bMoves.length > 0 && bMoves.every((m) => m.check);
        if (wPerp && !bPerp) {
          this.cachedStatus = {
            over: true,
            winner: 'b',
            reason: 'perpetual-check',
            inCheck,
            legalMoveCount: legal.length,
          };
          return this.cachedStatus;
        }
        if (bPerp && !wPerp) {
          this.cachedStatus = {
            over: true,
            winner: 'w',
            reason: 'perpetual-check',
            inCheck,
            legalMoveCount: legal.length,
          };
          return this.cachedStatus;
        }
      }
      this.cachedStatus = {
        over: true,
        winner: 'draw',
        reason: 'repetition',
        inCheck,
        legalMoveCount: legal.length,
      };
      return this.cachedStatus;
    }

    if (this.halfmoveClock >= 120) {
      this.cachedStatus = {
        over: true,
        winner: 'draw',
        reason: 'sixty-move',
        inCheck,
        legalMoveCount: legal.length,
      };
      return this.cachedStatus;
    }

    this.cachedStatus = {
      over: false,
      winner: null,
      reason: null,
      inCheck,
      legalMoveCount: legal.length,
    };
    return this.cachedStatus;
  }

  moveUcci(ucci: string): BanqiMoveRecord {
    return this.move(ucciToMove(ucci));
  }

  move(move: Move): BanqiMoveRecord {
    const st = this.status();
    if (st.over) {
      throw new Error(`Banqi game already over (${st.reason})`);
    }
    const legal = generateBanqiLegalMovesFrom(this.board, this.turn, move.from);
    const matched = legal.find((m) => m.to.file === move.to.file && m.to.rank === move.to.rank);
    if (!matched) {
      throw new Error(`Illegal Banqi move: ${moveToUcci(move)}`);
    }

    const beforePiece = this.board[squareIndex(matched.from.file, matched.from.rank)];
    if (!beforePiece) {
      throw new Error('Missing source piece');
    }

    this.snapshots.push({
      board: this.board.map((p) => (p ? { ...p } : null)),
      turn: this.turn,
      halfmoveClock: this.halfmoveClock,
      fullmoveNumber: this.fullmoveNumber,
      positionKey: this.positionKeys[this.positionKeys.length - 1] ?? '',
      captured: cloneCaptured(this.captured),
    });

    const wasHiddenMove = !beforePiece.revealed;
    const slotTypeUsed = wasHiddenMove ? beforePiece.slotType : beforePiece.actualType;
    const { nextBoard, captured } = applyBanqiMoveToBoard(this.board, matched);

    const nextTurn = oppositeColor(this.turn);
    const check = isBanqiInCheck(nextBoard, nextTurn);
    const oppLegal = generateBanqiLegalMoves(nextBoard, nextTurn).length;
    const mate = oppLegal === 0;

    // Notation uses the movement type used for the move, plus flip reveal suffix if newly revealed
    const baseNotation = formatXiangqiNotation(
      matched,
      { color: beforePiece.color, type: slotTypeUsed },
      check,
      mate,
    );
    const revealTag = wasHiddenMove ? ` [Lật: ${pieceTypeShortVn(beforePiece.actualType)}]` : '';

    if (captured) {
      this.captured[captured.color].push({
        slotType: captured.slotType,
        actualType: captured.actualType,
        wasHidden: !captured.revealed,
      });
    }

    this.board = nextBoard;
    this.turn = nextTurn;
    this.halfmoveClock = captured || wasHiddenMove ? 0 : this.halfmoveClock + 1;
    if (this.turn === 'w') {
      this.fullmoveNumber++;
    }

    const nextKey = computePublicPositionKey(this.board, this.turn);
    this.positionKeys.push(nextKey);
    this.keyCounts.set(nextKey, (this.keyCounts.get(nextKey) ?? 0) + 1);
    this.checkTrail.push({ color: beforePiece.color, check });
    this.cachedStatus = null;

    const record: BanqiMoveRecord = {
      ucci: moveToUcci(matched),
      notation: `${baseNotation}${revealTag}`,
      move: { from: { ...matched.from }, to: { ...matched.to } },
      movedPieceId: beforePiece.id,
      color: beforePiece.color,
      slotTypeUsed,
      revealedType: wasHiddenMove ? beforePiece.actualType : null,
      wasHiddenMove,
      captured: captured
        ? {
            id: captured.id,
            color: captured.color,
            slotType: captured.slotType,
            actualType: captured.actualType,
            wasHidden: !captured.revealed,
          }
        : null,
      check,
    };

    this.history.push(record);
    return record;
  }

  /**
   * Undoing past any move that flipped or revealed a hidden piece is prohibited
   * so players cannot scry hidden piece identities and rewind.
   */
  canUndoSteps(steps = 1): { allowed: boolean; reason?: string } {
    if (this.forcedStatus) {
      return { allowed: false, reason: 'Ván đấu đã kết thúc.' };
    }
    if (this.history.length < steps) {
      return { allowed: false, reason: 'Chưa có đủ nước đi để hoàn tác.' };
    }
    for (let i = 0; i < steps; i++) {
      const rec = this.history[this.history.length - 1 - i];
      if (!rec) continue;
      if (rec.wasHiddenMove || (rec.captured && rec.captured.wasHidden)) {
        return {
          allowed: false,
          reason: 'Không thể đi lại qua nước vừa lật quân úp để đảm bảo công bằng thông tin ẩn.',
        };
      }
    }
    return { allowed: true };
  }

  undoSteps(steps = 1): BanqiMoveRecord[] {
    const check = this.canUndoSteps(steps);
    if (!check.allowed) {
      throw new Error(check.reason ?? 'Cannot undo Banqi move');
    }
    const undone: BanqiMoveRecord[] = [];
    for (let i = 0; i < steps; i++) {
      const rec = this.history.pop();
      const snap = this.snapshots.pop();
      const curKey = this.positionKeys.pop();
      this.checkTrail.pop();
      if (!rec || !snap || !curKey) break;

      const count = this.keyCounts.get(curKey) ?? 1;
      if (count <= 1) {
        this.keyCounts.delete(curKey);
      } else {
        this.keyCounts.set(curKey, count - 1);
      }

      this.board = snap.board;
      this.turn = snap.turn;
      this.halfmoveClock = snap.halfmoveClock;
      this.fullmoveNumber = snap.fullmoveNumber;
      this.captured = snap.captured;
      this.cachedStatus = null;
      undone.push(rec);
    }
    return undone;
  }

  resign(loser: Color): GameStatus {
    this.forcedStatus = {
      over: true,
      winner: oppositeColor(loser),
      reason: 'resign',
      inCheck: isBanqiInCheck(this.board, this.turn),
      legalMoveCount: 0,
    };
    return this.forcedStatus;
  }

  agreeDraw(): GameStatus {
    this.forcedStatus = {
      over: true,
      winner: 'draw',
      reason: 'agreed-draw',
      inCheck: isBanqiInCheck(this.board, this.turn),
      legalMoveCount: 0,
    };
    return this.forcedStatus;
  }

  timeout(loser: Color, kind: 'turn' | 'total'): GameStatus {
    const reason: TerminationReason = kind === 'turn' ? 'timeout-turn' : 'timeout-total';
    this.forcedStatus = {
      over: true,
      winner: oppositeColor(loser),
      reason,
      inCheck: isBanqiInCheck(this.board, this.turn),
      legalMoveCount: 0,
    };
    return this.forcedStatus;
  }
}

function pieceTypeShortVn(type: PieceType): string {
  switch (type) {
    case 'k': return 'Tướng';
    case 'a': return 'Sĩ';
    case 'b': return 'Tượng';
    case 'n': return 'Mã';
    case 'r': return 'Xe';
    case 'c': return 'Pháo';
    case 'p': return 'Tốt';
  }
}
