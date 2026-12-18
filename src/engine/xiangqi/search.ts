import type { Move } from '../../rules/types';
import { indexToSquare, squareIndex } from '../../rules/types';
import { parseFen, moveToUcci } from '../../rules/xiangqi/board';
import {
  B_ADV,
  B_CANNON,
  B_ELE,
  B_HORSE,
  B_KING,
  B_PAWN,
  B_ROOK,
  EMPTY,
  evaluateBoard,
  PIECE_MG_VALUE,
  W_ADV,
  W_CANNON,
  W_ELE,
  W_HORSE,
  W_KING,
  W_PAWN,
  W_ROOK,
} from './eval';

const MATE_SCORE = 29000;
const INF = 32000;
const MAX_PLY = 64;

const TT_SIZE = 1 << 16;
const TT_MASK = TT_SIZE - 1;
const TT_EXACT = 0;
const TT_LOWER = 1;
const TT_UPPER = 2;

const ORTHO_D = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

const DIAG_D = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

const HORSE_D = [
  [1, 2, 0, 1],
  [-1, 2, 0, 1],
  [1, -2, 0, -1],
  [-1, -2, 0, -1],
  [2, 1, 1, 0],
  [2, -1, 1, 0],
  [-2, 1, -1, 0],
  [-2, -1, -1, 0],
] as const;

// Deterministic 32-bit split Zobrist tables for zero-BigInt search speed
const Z_HI = new Uint32Array(2 * 8 * 90);
const Z_LO = new Uint32Array(2 * 8 * 90);
const Z_TURN_HI = 0x9e3779b9;
const Z_TURN_LO = 0x85ebca6b;

{
  let s = 0x13572468;
  const next32 = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
  for (let i = 0; i < Z_HI.length; i++) {
    Z_HI[i] = next32();
    Z_LO[i] = next32();
  }
}

function zobristIndex(pieceCode: number, sq: number): number {
  const c = pieceCode > 0 ? 0 : 1;
  const absP = pieceCode > 0 ? pieceCode : -pieceCode;
  return (c * 8 + absP) * 90 + sq;
}

function encodeMove(from: number, to: number, capturedCode: number): number {
  const capAbs = capturedCode < 0 ? -capturedCode : capturedCode;
  return from | (to << 7) | (capAbs << 14);
}

function moveFrom(m: number): number {
  return m & 0x7f;
}

function moveTo(m: number): number {
  return (m >> 7) & 0x7f;
}

function moveCap(m: number): number {
  return (m >> 14) & 0xf;
}

export interface FallbackSearchOptions {
  fen: string;
  maxDepth: number;
  movetimeMs: number;
  recentZobristKeys?: bigint[];
  onInfo?: (info: { depth: number; scoreCp: number; nodes: number; nps: number }) => void;
  shouldStop?: () => boolean;
}

export interface FallbackSearchResult {
  move: Move;
  ucci: string;
  scoreCp: number;
  depth: number;
  nodes: number;
  nps: number;
  elapsedMs: number;
}

export class FastXiangqiSearcher {
  private readonly board = new Int8Array(90);
  private turnSign: 1 | -1 = 1;
  private hashHi = 0;
  private hashLo = 0;

  private readonly ttKeyHi = new Uint32Array(TT_SIZE);
  private readonly ttKeyLo = new Uint32Array(TT_SIZE);
  private readonly ttScore = new Int16Array(TT_SIZE);
  private readonly ttDepth = new Int8Array(TT_SIZE);
  private readonly ttFlag = new Uint8Array(TT_SIZE);
  private readonly ttMove = new Int32Array(TT_SIZE);

  private readonly killers = new Int32Array(MAX_PLY * 2);
  private readonly history = new Int32Array(90 * 90);
  private readonly moveBuffers: Int32Array[] = Array.from(
    { length: MAX_PLY + 4 },
    () => new Int32Array(128),
  );
  private readonly scoreBuffers: Int32Array[] = Array.from(
    { length: MAX_PLY + 4 },
    () => new Int32Array(128),
  );

  private readonly pathHi = new Uint32Array(256);
  private readonly pathLo = new Uint32Array(256);
  private pathLen = 0;

  private nodes = 0;
  private stopFlag = false;
  private deadline = 0;
  private externalStop?: () => boolean;

  clearTT(): void {
    this.ttKeyHi.fill(0);
    this.ttKeyLo.fill(0);
    this.ttMove.fill(0);
    this.history.fill(0);
    this.killers.fill(0);
  }

  private loadFen(fen: string, recentKeys?: bigint[]): void {
    const pos = parseFen(fen);
    this.board.fill(EMPTY);
    this.hashHi = 0;
    this.hashLo = 0;

    for (let sq = 0; sq < 90; sq++) {
      const p = pos.board[sq];
      if (!p) continue;
      let code = EMPTY;
      switch (p.type) {
        case 'k': code = p.color === 'w' ? W_KING : B_KING; break;
        case 'a': code = p.color === 'w' ? W_ADV : B_ADV; break;
        case 'b': code = p.color === 'w' ? W_ELE : B_ELE; break;
        case 'n': code = p.color === 'w' ? W_HORSE : B_HORSE; break;
        case 'r': code = p.color === 'w' ? W_ROOK : B_ROOK; break;
        case 'c': code = p.color === 'w' ? W_CANNON : B_CANNON; break;
        case 'p': code = p.color === 'w' ? W_PAWN : B_PAWN; break;
      }
      this.board[sq] = code;
      const z = zobristIndex(code, sq);
      this.hashHi ^= Z_HI[z]!;
      this.hashLo ^= Z_LO[z]!;
    }

    this.turnSign = pos.turn === 'w' ? 1 : -1;
    if (this.turnSign === -1) {
      this.hashHi ^= Z_TURN_HI;
      this.hashLo ^= Z_TURN_LO;
    }

    this.pathLen = 0;
    if (recentKeys) {
      for (const k of recentKeys.slice(-24)) {
        if (this.pathLen < 200) {
          this.pathHi[this.pathLen] = Number((k >> 32n) & 0xffffffffn) >>> 0;
          this.pathLo[this.pathLen] = Number(k & 0xffffffffn) >>> 0;
          this.pathLen++;
        }
      }
    }
  }

  private findKingSq(side: 1 | -1): number {
    const target = side === 1 ? W_KING : B_KING;
    const minR = side === 1 ? 0 : 7;
    const maxR = side === 1 ? 2 : 9;
    for (let r = minR; r <= maxR; r++) {
      for (let f = 3; f <= 5; f++) {
        const sq = r * 9 + f;
        if (this.board[sq] === target) return sq;
      }
    }
    return -1;
  }

  private areGeneralsFacing(): boolean {
    const wk = this.findKingSq(1);
    const bk = this.findKingSq(-1);
    if (wk < 0 || bk < 0) return false;
    const wf = wk % 9;
    const bf = bk % 9;
    if (wf !== bf) return false;
    const wr = Math.floor(wk / 9);
    const br = Math.floor(bk / 9);
    for (let r = wr + 1; r < br; r++) {
      if (this.board[r * 9 + wf] !== EMPTY) return false;
    }
    return true;
  }

  private isInCheck(side: 1 | -1): boolean {
    const kSq = this.findKingSq(side);
    if (kSq < 0) return true;
    const kf = kSq % 9;
    const kr = Math.floor(kSq / 9);
    const enemyRook = side === 1 ? B_ROOK : W_ROOK;
    const enemyCannon = side === 1 ? B_CANNON : W_CANNON;
    const enemyHorse = side === 1 ? B_HORSE : W_HORSE;
    const enemyPawn = side === 1 ? B_PAWN : W_PAWN;

    // Orthogonal rays: Rook & Cannon
    for (const [df, dr] of ORTHO_D) {
      let f = kf + df;
      let r = kr + dr;
      let screen = false;
      while (f >= 0 && f <= 8 && r >= 0 && r <= 9) {
        const p = this.board[r * 9 + f]!;
        if (p !== EMPTY) {
          if (!screen) {
            if (p === enemyRook) return true;
            screen = true;
          } else {
            if (p === enemyCannon) return true;
            break;
          }
        }
        f += df;
        r += dr;
      }
    }

    // Horse
    for (const [df, dr] of HORSE_D) {
      const hf = kf - df;
      const hr = kr - dr;
      if (hf < 0 || hf > 8 || hr < 0 || hr > 9) continue;
      if (this.board[hr * 9 + hf] !== enemyHorse) continue;
      const lf = hf + (df === 2 ? 1 : df === -2 ? -1 : 0);
      const lr = hr + (dr === 2 ? 1 : dr === -2 ? -1 : 0);
      if (this.board[lr * 9 + lf] === EMPTY) return true;
    }

    // Pawn
    const backR = kr + (side === 1 ? 1 : -1);
    if (backR >= 0 && backR <= 9 && this.board[backR * 9 + kf] === enemyPawn) return true;
    if (kf > 0 && this.board[kr * 9 + (kf - 1)] === enemyPawn) return true;
    if (kf < 8 && this.board[kr * 9 + (kf + 1)] === enemyPawn) return true;

    return false;
  }

  private generatePseudoMoves(buf: Int32Array, capturesOnly: boolean): number {
    let count = 0;
    const side = this.turnSign;

    for (let sq = 0; sq < 90; sq++) {
      const p = this.board[sq]!;
      if (p === EMPTY || (p > 0 ? 1 : -1) !== side) continue;
      const absP = p > 0 ? p : -p;
      const f = sq % 9;
      const r = Math.floor(sq / 9);

      const push = (toF: number, toR: number) => {
        const toSq = toR * 9 + toF;
        const target = this.board[toSq]!;
        if (target !== EMPTY && (target > 0 ? 1 : -1) === side) return;
        if (capturesOnly && target === EMPTY) return;
        buf[count++] = encodeMove(sq, toSq, target);
      };

      switch (absP) {
        case W_KING: {
          const minR = side === 1 ? 0 : 7;
          const maxR = side === 1 ? 2 : 9;
          for (const [df, dr] of ORTHO_D) {
            const nf = f + df;
            const nr = r + dr;
            if (nf >= 3 && nf <= 5 && nr >= minR && nr <= maxR) push(nf, nr);
          }
          break;
        }
        case W_ADV: {
          const minR = side === 1 ? 0 : 7;
          const maxR = side === 1 ? 2 : 9;
          for (const [df, dr] of DIAG_D) {
            const nf = f + df;
            const nr = r + dr;
            if (nf >= 3 && nf <= 5 && nr >= minR && nr <= maxR) push(nf, nr);
          }
          break;
        }
        case W_ELE: {
          for (const [df, dr] of DIAG_D) {
            const nf = f + df * 2;
            const nr = r + dr * 2;
            if (nf < 0 || nf > 8 || nr < 0 || nr > 9) continue;
            if (side === 1 ? nr > 4 : nr < 5) continue;
            if (this.board[(r + dr) * 9 + (f + df)] === EMPTY) push(nf, nr);
          }
          break;
        }
        case W_HORSE: {
          for (const [df, dr, lf, lr] of HORSE_D) {
            const nf = f + df;
            const nr = r + dr;
            if (nf < 0 || nf > 8 || nr < 0 || nr > 9) continue;
            if (this.board[(r + lr) * 9 + (f + lf)] === EMPTY) push(nf, nr);
          }
          break;
        }
        case W_ROOK: {
          for (const [df, dr] of ORTHO_D) {
            let nf = f + df;
            let nr = r + dr;
            while (nf >= 0 && nf <= 8 && nr >= 0 && nr <= 9) {
              const toSq = nr * 9 + nf;
              const target = this.board[toSq]!;
              if (target === EMPTY) {
                if (!capturesOnly) buf[count++] = encodeMove(sq, toSq, EMPTY);
              } else {
                if ((target > 0 ? 1 : -1) !== side) buf[count++] = encodeMove(sq, toSq, target);
                break;
              }
              nf += df;
              nr += dr;
            }
          }
          break;
        }
        case W_CANNON: {
          for (const [df, dr] of ORTHO_D) {
            let nf = f + df;
            let nr = r + dr;
            let screen = false;
            while (nf >= 0 && nf <= 8 && nr >= 0 && nr <= 9) {
              const toSq = nr * 9 + nf;
              const target = this.board[toSq]!;
              if (!screen) {
                if (target === EMPTY) {
                  if (!capturesOnly) buf[count++] = encodeMove(sq, toSq, EMPTY);
                } else {
                  screen = true;
                }
              } else if (target !== EMPTY) {
                if ((target > 0 ? 1 : -1) !== side) buf[count++] = encodeMove(sq, toSq, target);
                break;
              }
              nf += df;
              nr += dr;
            }
          }
          break;
        }
        case W_PAWN: {
          const forward = side === 1 ? 1 : -1;
          const nr = r + forward;
          if (nr >= 0 && nr <= 9) push(f, nr);
          const crossed = side === 1 ? r >= 5 : r <= 4;
          if (crossed) {
            if (f > 0) push(f - 1, r);
            if (f < 8) push(f + 1, r);
          }
          break;
        }
      }
    }
    return count;
  }

  private makeMove(move: number): number {
    const from = moveFrom(move);
    const to = moveTo(move);
    const moving = this.board[from]!;
    const captured = this.board[to]!;

    this.pathHi[this.pathLen] = this.hashHi;
    this.pathLo[this.pathLen] = this.hashLo;
    this.pathLen++;

    const zFrom = zobristIndex(moving, from);
    const zTo = zobristIndex(moving, to);
    this.hashHi ^= Z_HI[zFrom]! ^ Z_HI[zTo]! ^ Z_TURN_HI;
    this.hashLo ^= Z_LO[zFrom]! ^ Z_LO[zTo]! ^ Z_TURN_LO;

    if (captured !== EMPTY) {
      const zCap = zobristIndex(captured, to);
      this.hashHi ^= Z_HI[zCap]!;
      this.hashLo ^= Z_LO[zCap]!;
    }

    this.board[to] = moving;
    this.board[from] = EMPTY;
    this.turnSign = this.turnSign === 1 ? -1 : 1;
    return captured;
  }

  private unmakeMove(move: number, captured: number): void {
    const from = moveFrom(move);
    const to = moveTo(move);
    const moving = this.board[to]!;

    this.board[from] = moving;
    this.board[to] = captured;
    this.turnSign = this.turnSign === 1 ? -1 : 1;
    this.pathLen--;
    this.hashHi = this.pathHi[this.pathLen]!;
    this.hashLo = this.pathLo[this.pathLen]!;
  }

  private isRepetition(): boolean {
    let matches = 0;
    const hi = this.hashHi;
    const lo = this.hashLo;
    for (let i = this.pathLen - 2; i >= 0; i -= 2) {
      if (this.pathHi[i] === hi && this.pathLo[i] === lo) {
        matches++;
        if (matches >= 1) return true;
      }
    }
    return false;
  }

  private checkLimits(): boolean {
    if (this.stopFlag) return true;
    if ((this.nodes & 1023) === 0) {
      if (Date.now() >= this.deadline || this.externalStop?.()) {
        this.stopFlag = true;
        return true;
      }
    }
    return false;
  }

  private scoreMoves(buf: Int32Array, scores: Int32Array, count: number, ttMove: number, ply: number): void {
    const k1 = this.killers[ply * 2] ?? 0;
    const k2 = this.killers[ply * 2 + 1] ?? 0;
    for (let i = 0; i < count; i++) {
      const m = buf[i]!;
      if (m === ttMove) {
        scores[i] = 2000000;
        continue;
      }
      const cap = moveCap(m);
      if (cap !== 0) {
        const from = moveFrom(m);
        const attacker = this.board[from]!;
        const attAbs = attacker < 0 ? -attacker : attacker;
        scores[i] = 100000 + (PIECE_MG_VALUE[cap] ?? 0) * 16 - (PIECE_MG_VALUE[attAbs] ?? 0);
      } else if (m === k1) {
        scores[i] = 80000;
      } else if (m === k2) {
        scores[i] = 70000;
      } else {
        scores[i] = this.history[moveFrom(m) * 90 + moveTo(m)] ?? 0;
      }
    }
  }

  private pickBest(buf: Int32Array, scores: Int32Array, start: number, count: number): number {
    let bestIdx = start;
    let bestScore = scores[start]!;
    for (let i = start + 1; i < count; i++) {
      if (scores[i]! > bestScore) {
        bestScore = scores[i]!;
        bestIdx = i;
      }
    }
    if (bestIdx !== start) {
      const tm = buf[start]!;
      buf[start] = buf[bestIdx]!;
      buf[bestIdx] = tm;
      const ts = scores[start]!;
      scores[start] = scores[bestIdx]!;
      scores[bestIdx] = ts;
    }
    return buf[start]!;
  }

  private quiesce(alpha: number, beta: number, ply: number): number {
    this.nodes++;
    if (this.checkLimits()) return 0;

    const standPat = evaluateBoard(this.board, this.turnSign);
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
    if (ply >= MAX_PLY) return standPat;

    const buf = this.moveBuffers[ply]!;
    const scores = this.scoreBuffers[ply]!;
    const count = this.generatePseudoMoves(buf, true);
    this.scoreMoves(buf, scores, count, 0, ply);

    for (let i = 0; i < count; i++) {
      const m = this.pickBest(buf, scores, i, count);
      const cap = moveCap(m);
      // Delta pruning for clearly hopeless captures
      if (standPat + (PIECE_MG_VALUE[cap] ?? 0) + 180 < alpha) continue;

      const captured = this.makeMove(m);
      const movingSide = this.turnSign === 1 ? -1 : 1;
      if (this.areGeneralsFacing() || this.isInCheck(movingSide)) {
        this.unmakeMove(m, captured);
        continue;
      }
      const score = -this.quiesce(-beta, -alpha, ply + 1);
      this.unmakeMove(m, captured);
      if (this.stopFlag) return 0;
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  private hasHeavyPiece(side: 1 | -1): boolean {
    for (let sq = 0; sq < 90; sq++) {
      const p = this.board[sq]!;
      if (p === EMPTY || (p > 0 ? 1 : -1) !== side) continue;
      const absP = p > 0 ? p : -p;
      if (absP === W_ROOK || absP === W_CANNON || absP === W_HORSE) return true;
    }
    return false;
  }

  private alphaBeta(depth: number, alpha: number, beta: number, ply: number, allowNull: boolean): number {
    if (this.checkLimits()) return 0;

    if (ply > 0 && this.isRepetition()) {
      return -20; // Slight contempt against repeating
    }

    const inCheck = this.isInCheck(this.turnSign);
    if (inCheck && ply < MAX_PLY - 2) {
      depth++;
    }

    if (depth <= 0) {
      return this.quiesce(alpha, beta, ply);
    }

    this.nodes++;
    const origAlpha = alpha;
    const ttIdx = (this.hashLo ^ this.hashHi) & TT_MASK;
    let ttBest = 0;

    if (this.ttKeyHi[ttIdx] === this.hashHi && this.ttKeyLo[ttIdx] === this.hashLo) {
      ttBest = this.ttMove[ttIdx]!;
      if (this.ttDepth[ttIdx]! >= depth && ply > 0) {
        let score = this.ttScore[ttIdx]!;
        if (score > MATE_SCORE - 200) score -= ply;
        else if (score < -MATE_SCORE + 200) score += ply;
        const flag = this.ttFlag[ttIdx]!;
        if (flag === TT_EXACT) return score;
        if (flag === TT_LOWER && score > alpha) alpha = score;
        else if (flag === TT_UPPER && score < beta) beta = score;
        if (alpha >= beta) return score;
      }
    }

    // Null Move Pruning
    if (allowNull && !inCheck && depth >= 3 && ply > 0 && this.hasHeavyPiece(this.turnSign)) {
      this.pathHi[this.pathLen] = this.hashHi;
      this.pathLo[this.pathLen] = this.hashLo;
      this.pathLen++;
      this.hashHi ^= Z_TURN_HI;
      this.hashLo ^= Z_TURN_LO;
      this.turnSign = this.turnSign === 1 ? -1 : 1;

      const R = depth >= 6 ? 3 : 2;
      const nullScore = -this.alphaBeta(depth - 1 - R, -beta, -beta + 1, ply + 1, false);

      this.turnSign = this.turnSign === 1 ? -1 : 1;
      this.pathLen--;
      this.hashHi = this.pathHi[this.pathLen]!;
      this.hashLo = this.pathLo[this.pathLen]!;

      if (this.stopFlag) return 0;
      if (nullScore >= beta) return beta;
    }

    const buf = this.moveBuffers[ply]!;
    const scores = this.scoreBuffers[ply]!;
    const count = this.generatePseudoMoves(buf, false);
    this.scoreMoves(buf, scores, count, ttBest, ply);

    let legalCount = 0;
    let bestScore = -INF;
    let bestMove = 0;

    for (let i = 0; i < count; i++) {
      const m = this.pickBest(buf, scores, i, count);
      const captured = this.makeMove(m);
      const movingSide = this.turnSign === 1 ? -1 : 1;
      if (this.areGeneralsFacing() || this.isInCheck(movingSide)) {
        this.unmakeMove(m, captured);
        continue;
      }
      legalCount++;

      let score: number;
      if (legalCount === 1) {
        score = -this.alphaBeta(depth - 1, -beta, -alpha, ply + 1, true);
      } else {
        let reduction = 0;
        if (
          depth >= 3 &&
          legalCount >= 5 &&
          !inCheck &&
          captured === EMPTY &&
          m !== (this.killers[ply * 2] ?? 0) &&
          m !== (this.killers[ply * 2 + 1] ?? 0)
        ) {
          reduction = legalCount >= 12 ? 2 : 1;
        }
        score = -this.alphaBeta(depth - 1 - reduction, -alpha - 1, -alpha, ply + 1, true);
        if (!this.stopFlag && score > alpha && (reduction > 0 || score < beta)) {
          score = -this.alphaBeta(depth - 1, -beta, -alpha, ply + 1, true);
        }
      }

      this.unmakeMove(m, captured);
      if (this.stopFlag) return 0;

      if (score > bestScore) {
        bestScore = score;
        bestMove = m;
      }
      if (score > alpha) {
        alpha = score;
        if (alpha >= beta) {
          if (captured === EMPTY && ply < MAX_PLY) {
            const kIdx = ply * 2;
            if (this.killers[kIdx] !== m) {
              this.killers[kIdx + 1] = this.killers[kIdx]!;
              this.killers[kIdx] = m;
            }
            const hIdx = moveFrom(m) * 90 + moveTo(m);
            this.history[hIdx] = Math.min(50000, (this.history[hIdx] ?? 0) + depth * depth);
          }
          break;
        }
      }
    }

    if (legalCount === 0) {
      // In Xiangqi both checkmate and stalemate are losses for the side to move
      return -MATE_SCORE + ply;
    }

    let storeScore = bestScore;
    if (storeScore > MATE_SCORE - 200) storeScore += ply;
    else if (storeScore < -MATE_SCORE + 200) storeScore -= ply;

    this.ttKeyHi[ttIdx] = this.hashHi;
    this.ttKeyLo[ttIdx] = this.hashLo;
    this.ttScore[ttIdx] = storeScore;
    this.ttDepth[ttIdx] = depth;
    this.ttFlag[ttIdx] =
      bestScore <= origAlpha ? TT_UPPER : bestScore >= beta ? TT_LOWER : TT_EXACT;
    this.ttMove[ttIdx] = bestMove;

    return bestScore;
  }

  search(options: FallbackSearchOptions): FallbackSearchResult {
    const startMs = Date.now();
    this.nodes = 0;
    this.stopFlag = false;
    this.deadline = startMs + Math.max(30, options.movetimeMs);
    this.externalStop = options.shouldStop;
    this.killers.fill(0);
    // Age history table gently across searches
    for (let i = 0; i < this.history.length; i++) {
      this.history[i] = this.history[i]! >> 2;
    }

    this.loadFen(options.fen, options.recentZobristKeys);

    // Collect root legal moves so we always have a guaranteed legal fallback move even at 1ms timeout
    const rootBuf = new Int32Array(128);
    const rootCount = this.generatePseudoMoves(rootBuf, false);
    const rootLegal: number[] = [];
    for (let i = 0; i < rootCount; i++) {
      const m = rootBuf[i]!;
      const cap = this.makeMove(m);
      const movingSide = this.turnSign === 1 ? -1 : 1;
      const ok = !this.areGeneralsFacing() && !this.isInCheck(movingSide);
      this.unmakeMove(m, cap);
      if (ok) rootLegal.push(m);
    }

    if (rootLegal.length === 0) {
      throw new Error('No legal moves available in fallback Xiangqi search');
    }

    let bestMove = rootLegal[0]!;
    let bestScore = 0;
    let completedDepth = 0;

    for (let depth = 1; depth <= options.maxDepth; depth++) {
      let alpha = -INF;
      let beta = INF;
      if (depth >= 4 && Math.abs(bestScore) < MATE_SCORE - 500) {
        alpha = bestScore - 55;
        beta = bestScore + 55;
      }

      let score = this.alphaBeta(depth, alpha, beta, 0, true);
      if (!this.stopFlag && (score <= alpha || score >= beta)) {
        score = this.alphaBeta(depth, -INF, INF, 0, true);
      }
      if (this.stopFlag) break;

      const ttIdx = (this.hashLo ^ this.hashHi) & TT_MASK;
      const ttBest =
        this.ttKeyHi[ttIdx] === this.hashHi && this.ttKeyLo[ttIdx] === this.hashLo
          ? this.ttMove[ttIdx]!
          : 0;

      if (ttBest !== 0 && rootLegal.includes(ttBest)) {
        bestMove = ttBest;
      }
      bestScore = score;
      completedDepth = depth;

      const elapsed = Math.max(1, Date.now() - startMs);
      options.onInfo?.({
        depth,
        scoreCp: bestScore,
        nodes: this.nodes,
        nps: Math.round((this.nodes * 1000) / elapsed),
      });

      if (Math.abs(bestScore) > MATE_SCORE - 100) {
        break;
      }
    }

    const fromSq = indexToSquare(moveFrom(bestMove));
    const toSq = indexToSquare(moveTo(bestMove));
    const moveObj: Move = { from: fromSq, to: toSq };
    const elapsedMs = Math.max(1, Date.now() - startMs);

    return {
      move: moveObj,
      ucci: moveToUcci(moveObj),
      scoreCp: bestScore,
      depth: Math.max(1, completedDepth),
      nodes: this.nodes,
      nps: Math.round((this.nodes * 1000) / elapsedMs),
      elapsedMs,
    };
  }
}

export function normalizeSquareMove(fromFile: number, fromRank: number, toFile: number, toRank: number): Move {
  return {
    from: { file: fromFile, rank: fromRank },
    to: { file: toFile, rank: toRank },
  };
}

export { squareIndex };
