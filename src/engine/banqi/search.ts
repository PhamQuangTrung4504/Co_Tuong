import { DIFFICULTY_LEVELS, type DifficultyId } from '../../config/aiLevels';
import {
  applyBanqiMoveToBoard,
  effectiveMoveType,
  generateBanqiLegalMoves,
  isBanqiInCheck,
} from '../../rules/banqi/moveGen';
import type { HiddenPoolCounts, PublicBanqiView } from '../../rules/banqi/types';
import { oppositeColor, squareIndex, type Color, type Move } from '../../rules/types';
import { moveToUcci } from '../../rules/xiangqi/board';
import {
  BANQI_REVEALED_VALUES,
  createDeterminizationBatch,
  expectedHiddenPieceValue,
  type DeterminizedPiece,
} from './belief';
import { evaluateDeterminizedBanqiBoard } from './eval';

const MATE_SCORE = 28000;
const INF = 32000;

export interface BanqiSearchParams {
  publicView: PublicBanqiView;
  difficulty: DifficultyId;
  movetimeMsOverride?: number;
  seed?: number;
  onProgress?: (depth: number, nodes: number) => void;
}

export interface BanqiSearchOutput {
  move: Move;
  ucci: string;
  scoreCp: number;
  depth: number;
  nodes: number;
  nps: number;
  elapsedMs: number;
  worldsEvaluated: number;
}

function scoreBanqiMoveOrder(
  board: ReadonlyArray<DeterminizedPiece | null>,
  move: Move,
  expectedOppHidden: number,
): number {
  const fromPiece = board[squareIndex(move.from.file, move.from.rank)];
  const toPiece = board[squareIndex(move.to.file, move.to.rank)];
  let score = 0;

  if (toPiece) {
    const capVal = toPiece.revealed
      ? BANQI_REVEALED_VALUES[toPiece.actualType]
      : Math.max(expectedOppHidden, BANQI_REVEALED_VALUES[toPiece.slotType] * 0.6);
    const attVal = fromPiece
      ? BANQI_REVEALED_VALUES[effectiveMoveType(fromPiece).type]
      : 100;
    score += 10000 + capVal * 10 - attVal;
  }

  // Encourage flipping unrevealed Pawn/Advisor/Elephant slots to unlock power
  if (fromPiece && !fromPiece.revealed) {
    if (fromPiece.slotType === 'p' || fromPiece.slotType === 'a' || fromPiece.slotType === 'b') {
      score += 400;
    } else {
      score += 120;
    }
  }

  return score;
}

function orderMoves(
  board: ReadonlyArray<DeterminizedPiece | null>,
  moves: Move[],
  expectedOppHidden: number,
): Move[] {
  const scored = moves.map((m) => ({
    m,
    s: scoreBanqiMoveOrder(board, m, expectedOppHidden),
  }));
  scored.sort((a, b) => b.s - a.s);
  return scored.map((item) => item.m);
}

interface SearchCtx {
  nodes: number;
  deadline: number;
  aborted: boolean;
  poolSnapshot: Record<Color, HiddenPoolCounts>;
  expectedHidden: Record<Color, number>;
}

function quiesceBanqi(
  board: ReadonlyArray<DeterminizedPiece | null>,
  turn: Color,
  alpha: number,
  beta: number,
  ply: number,
  ctx: SearchCtx,
): number {
  ctx.nodes++;
  if ((ctx.nodes & 511) === 0 && Date.now() >= ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }

  const standPat = evaluateDeterminizedBanqiBoard(board, turn, ctx.poolSnapshot);
  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;
  if (ply >= 5) return standPat;

  const opp = oppositeColor(turn);
  const allLegal = generateBanqiLegalMoves(board, turn);
  if (allLegal.length === 0) {
    return -MATE_SCORE + ply;
  }

  const captures = orderMoves(
    board,
    allLegal.filter((m) => board[squareIndex(m.to.file, m.to.rank)] !== null),
    ctx.expectedHidden[opp],
  );

  for (const move of captures) {
    const { nextBoard } = applyBanqiMoveToBoard(board, move);
    const score = -quiesceBanqi(nextBoard, opp, -beta, -alpha, ply + 1, ctx);
    if (ctx.aborted) return 0;
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function alphaBetaBanqi(
  board: ReadonlyArray<DeterminizedPiece | null>,
  turn: Color,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  ctx: SearchCtx,
): number {
  ctx.nodes++;
  if ((ctx.nodes & 511) === 0 && Date.now() >= ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }

  const inCheck = isBanqiInCheck(board, turn);
  if (inCheck && ply < 6) {
    depth++;
  }

  if (depth <= 0) {
    return quiesceBanqi(board, turn, alpha, beta, ply, ctx);
  }

  const legal = generateBanqiLegalMoves(board, turn);
  if (legal.length === 0) {
    return -MATE_SCORE + ply;
  }

  const opp = oppositeColor(turn);
  const ordered = orderMoves(board, legal, ctx.expectedHidden[opp]);

  let best = -INF;
  for (const move of ordered) {
    const { nextBoard } = applyBanqiMoveToBoard(board, move);
    const score = -alphaBetaBanqi(nextBoard, opp, depth - 1, -beta, -alpha, ply + 1, ctx);
    if (ctx.aborted) return 0;
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }

  return best;
}

export function searchBanqiBestMove(params: BanqiSearchParams): BanqiSearchOutput {
  const startMs = Date.now();
  const profile = DIFFICULTY_LEVELS[params.difficulty].banqi;
  const movetimeMs = params.movetimeMsOverride ?? profile.movetimeMs;
  const deadline = startMs + Math.max(40, movetimeMs);

  const rootTurn = params.publicView.turn;
  const oppTurn = oppositeColor(rootTurn);
  const legalMoves = generateBanqiLegalMoves(params.publicView.board, rootTurn);

  if (legalMoves.length === 0) {
    throw new Error('No legal moves in Banqi position');
  }

  const expectedHidden: Record<Color, number> = {
    w: expectedHiddenPieceValue(params.publicView.hiddenPool.w),
    b: expectedHiddenPieceValue(params.publicView.hiddenPool.b),
  };

  // Pre-order root moves heuristically so even partial budgets evaluate strong moves first
  const orderedRoot = orderMoves(
    params.publicView.board.map((p) =>
      p
        ? {
            color: p.color,
            slotType: p.slotType,
            revealed: p.revealed,
            actualType: p.actualType ?? p.slotType,
          }
        : null,
    ),
    legalMoves,
    expectedHidden[oppTurn],
  );

  // If only 1 legal move (forced check evasion), return immediately
  if (orderedRoot.length === 1) {
    const only = orderedRoot[0]!;
    return {
      move: only,
      ucci: moveToUcci(only),
      scoreCp: 0,
      depth: 1,
      nodes: 1,
      nps: 1000,
      elapsedMs: Math.max(1, Date.now() - startMs),
      worldsEvaluated: 1,
    };
  }

  const worlds = createDeterminizationBatch(
    params.publicView,
    profile.determinizations,
    params.seed,
  );

  const ctx: SearchCtx = {
    nodes: 0,
    deadline,
    aborted: false,
    poolSnapshot: params.publicView.hiddenPool,
    expectedHidden,
  };

  // Limit candidate branching slightly on deeper search to keep all determinizations well-sampled
  const maxRootCandidates = Math.min(orderedRoot.length, profile.depth >= 3 ? 28 : orderedRoot.length);
  const candidates = orderedRoot.slice(0, maxRootCandidates);
  const moveScoresByWorld: number[][] = candidates.map(() => []);

  // Static flip-information heuristic bonus for uncovering hidden own pieces safely
  const flipBonus = candidates.map((m) => {
    const p = params.publicView.board[squareIndex(m.from.file, m.from.rank)];
    if (!p || p.revealed) return 0;
    const ownExpected = expectedHidden[rootTurn];
    // Flipping Pawn/Advisor/Elephant slots gains huge tactical freedom if good pieces remain
    if (p.slotType === 'p' || p.slotType === 'a' || p.slotType === 'b') {
      return Math.round((ownExpected - 140) * 0.14);
    }
    return 10;
  });

  let worldsCompleted = 0;
  for (let wIdx = 0; wIdx < worlds.length; wIdx++) {
    if (Date.now() >= deadline) break;
    const worldBoard = worlds[wIdx]!;

    for (let mIdx = 0; mIdx < candidates.length; mIdx++) {
      const move = candidates[mIdx]!;
      const { nextBoard } = applyBanqiMoveToBoard(worldBoard, move);
      const val =
        -alphaBetaBanqi(nextBoard, oppTurn, profile.depth - 1, -INF, INF, 1, ctx) +
        (flipBonus[mIdx] ?? 0);

      if (ctx.aborted) break;
      moveScoresByWorld[mIdx]!.push(val);
    }

    if (ctx.aborted) break;
    worldsCompleted++;
    params.onProgress?.(profile.depth, ctx.nodes);
  }

  let bestIdx = 0;
  let bestUtility = -Infinity;
  let bestMean = 0;

  for (let i = 0; i < candidates.length; i++) {
    const scores = moveScoresByWorld[i]!;
    if (scores.length === 0) continue;
    const mean = scores.reduce((acc, v) => acc + v, 0) / scores.length;
    let downsideSq = 0;
    for (const s of scores) {
      if (s < mean) {
        const diff = mean - s;
        downsideSq += diff * diff;
      }
    }
    const downsideDev = Math.sqrt(downsideSq / scores.length);
    const utility = mean - profile.riskLambda * downsideDev;

    if (utility > bestUtility) {
      bestUtility = utility;
      bestMean = mean;
      bestIdx = i;
    }
  }

  const chosen = candidates[bestIdx] ?? orderedRoot[0]!;
  const elapsedMs = Math.max(1, Date.now() - startMs);

  return {
    move: chosen,
    ucci: moveToUcci(chosen),
    scoreCp: Math.round(bestMean),
    depth: profile.depth,
    nodes: ctx.nodes,
    nps: Math.round((ctx.nodes * 1000) / elapsedMs),
    elapsedMs,
    worldsEvaluated: Math.max(1, worldsCompleted),
  };
}
