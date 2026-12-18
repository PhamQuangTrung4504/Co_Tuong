import {
  oppositeColor,
  type Color,
  type GameStatus,
  type Move,
  type MoveValidationResult,
  type RepetitionRule,
  type Square,
  type TerminationReason,
} from '../types';
import { computeBoardZobrist } from '../zobrist';
import {
  cloneBoard,
  moveToUcci,
  parseFen,
  START_FEN,
  toFen,
  ucciToMove,
  type XiangqiPosition,
} from './board';
import {
  applyMove,
  findCheckingSquares,
  generateLegalMoves,
  generateLegalMovesFrom,
  isInCheck,
  isMoveLegalOnBoard,
  validateXiangqiMoveOnBoard,
} from './moveGen';
import {
  evaluatePositionStatus,
  findChasedEnemySquares,
  formatXiangqiNotation,
  type XiangqiMoveRecord,
} from './rules';

export class XiangqiGame {
  private position: XiangqiPosition;
  private readonly initialFen: string;
  private readonly initialHash: bigint;
  private currentHash: bigint;
  private readonly repetitionRule: RepetitionRule;
  private readonly history: XiangqiMoveRecord[] = [];
  private readonly hashCounts = new Map<bigint, number>();
  private forcedStatus: GameStatus | null = null;
  private cachedStatus: GameStatus | null = null;

  constructor(fen = START_FEN, repetitionRule: RepetitionRule = 'asian-rules') {
    this.position = parseFen(fen);
    this.initialFen = toFen(this.position);
    this.repetitionRule = repetitionRule;
    this.initialHash = computeBoardZobrist(this.position.board, this.position.turn);
    this.currentHash = this.initialHash;
    this.hashCounts.set(this.initialHash, 1);
  }

  get fen(): string {
    return toFen(this.position);
  }

  get startFen(): string {
    return this.initialFen;
  }

  get turn(): Color {
    return this.position.turn;
  }

  get zobrist(): bigint {
    return this.currentHash;
  }

  get moves(): ReadonlyArray<XiangqiMoveRecord> {
    return this.history;
  }

  get lastMove(): XiangqiMoveRecord | null {
    return this.history[this.history.length - 1] ?? null;
  }

  getPosition(): XiangqiPosition {
    return {
      board: cloneBoard(this.position.board),
      turn: this.position.turn,
      halfmoveClock: this.position.halfmoveClock,
      fullmoveNumber: this.position.fullmoveNumber,
    };
  }

  legalMoves(): Move[] {
    if (this.status().over) return [];
    return generateLegalMoves(this.position);
  }

  legalMovesFrom(from: Square): Move[] {
    if (this.status().over) return [];
    return generateLegalMovesFrom(this.position, from);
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
    return validateXiangqiMoveOnBoard(this.position.board, this.position.turn, move);
  }

  isLegal(move: Move): boolean {
    if (this.status().over) return false;
    return isMoveLegalOnBoard(this.position.board, this.position.turn, move);
  }

  getCheckingSquares(color = this.position.turn): Square[] {
    return findCheckingSquares(this.position.board, color);
  }

  isCheck(color = this.position.turn): boolean {
    return isInCheck(this.position.board, color);
  }

  status(): GameStatus {
    if (this.forcedStatus) return this.forcedStatus;
    if (this.cachedStatus) return this.cachedStatus;
    const count = this.hashCounts.get(this.currentHash) ?? 1;
    this.cachedStatus = evaluatePositionStatus(
      this.position,
      count,
      this.history,
      this.currentHash,
      this.repetitionRule,
    );
    return this.cachedStatus;
  }

  repetitionCount(hash = this.currentHash): number {
    return this.hashCounts.get(hash) ?? 0;
  }

  moveUcci(ucci: string): XiangqiMoveRecord {
    return this.move(ucciToMove(ucci));
  }

  move(move: Move): XiangqiMoveRecord {
    const currentStatus = this.status();
    if (currentStatus.over) {
      throw new Error(`Game already over (${currentStatus.reason})`);
    }
    const legal = generateLegalMovesFrom(this.position, move.from);
    const matched = legal.find((m) => m.to.file === move.to.file && m.to.rank === move.to.rank);
    if (!matched) {
      throw new Error(`Illegal Xiangqi move: ${moveToUcci(move)}`);
    }

    const fenBefore = this.fen;
    const halfmoveBefore = this.position.halfmoveClock;
    const fullmoveBefore = this.position.fullmoveNumber;

    const { nextPosition, piece, captured } = applyMove(this.position, matched);
    const check = isInCheck(nextPosition.board, nextPosition.turn);
    const oppLegalCount = generateLegalMoves(nextPosition).length;
    const mate = oppLegalCount === 0;
    const notation = formatXiangqiNotation(matched, piece, check, mate);
    const nextHash = computeBoardZobrist(nextPosition.board, nextPosition.turn);
    const chasedSquares = findChasedEnemySquares(nextPosition.board, piece.color, false);

    const record: XiangqiMoveRecord = {
      ucci: moveToUcci(matched),
      notation,
      move: { from: { ...matched.from }, to: { ...matched.to } },
      piece,
      captured,
      check,
      fenBefore,
      fenAfter: toFen(nextPosition),
      zobristAfter: nextHash,
      halfmoveBefore,
      fullmoveBefore,
      chasedSquares,
    };

    this.position = nextPosition;
    this.currentHash = nextHash;
    this.hashCounts.set(nextHash, (this.hashCounts.get(nextHash) ?? 0) + 1);
    this.history.push(record);
    this.cachedStatus = null;
    return record;
  }

  canUndo(): boolean {
    return this.history.length > 0 && !this.forcedStatus;
  }

  undo(): XiangqiMoveRecord | null {
    if (!this.canUndo()) return null;
    const record = this.history.pop();
    if (!record) return null;

    const count = this.hashCounts.get(this.currentHash) ?? 1;
    if (count <= 1) {
      this.hashCounts.delete(this.currentHash);
    } else {
      this.hashCounts.set(this.currentHash, count - 1);
    }

    this.position = parseFen(record.fenBefore);
    this.currentHash = computeBoardZobrist(this.position.board, this.position.turn);
    this.cachedStatus = null;
    return record;
  }

  resign(loser: Color): GameStatus {
    this.forcedStatus = {
      over: true,
      winner: oppositeColor(loser),
      reason: 'resign',
      inCheck: isInCheck(this.position.board, this.position.turn),
      legalMoveCount: 0,
    };
    return this.forcedStatus;
  }

  agreeDraw(): GameStatus {
    this.forcedStatus = {
      over: true,
      winner: 'draw',
      reason: 'agreed-draw',
      inCheck: isInCheck(this.position.board, this.position.turn),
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
      inCheck: isInCheck(this.position.board, this.position.turn),
      legalMoveCount: 0,
    };
    return this.forcedStatus;
  }

  getUcciMoveList(): string[] {
    return this.history.map((m) => m.ucci);
  }
}
