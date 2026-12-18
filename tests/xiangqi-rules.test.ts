import { describe, expect, it } from 'vitest';
import { XiangqiGame } from '../src/rules/xiangqi/game';
import { parseFen, START_FEN, toFen, ucciToMove } from '../src/rules/xiangqi/board';
import { generateLegalMoves } from '../src/rules/xiangqi/moveGen';
import { createSeededRng } from '../src/rules/banqi/setup';

describe('Xiangqi Rules Engine', () => {
  it('generates exactly 44 legal moves from the standard starting position', () => {
    const game = new XiangqiGame();
    expect(game.fen).toBe(START_FEN);
    expect(game.legalMoves()).toHaveLength(44);
    expect(game.status().over).toBe(false);
    expect(game.status().inCheck).toBe(false);
  });

  it('enforces horse leg blocking and elephant eye + river restrictions', () => {
    // Red horse at e4 blocked upwards by pawn at e5, elephant at c2 blocked at b3 and cannot cross river
    const fen = '4k4/9/9/9/4P4/9/1P7/4N4/9/2B1K4 w - - 0 1';
    const game = new XiangqiGame(fen);

    // Horse at e2 (4,2) blocked upward by e3? No, pawn is at e5 (4,5). Put blocker at e3 (4,3).
    const blockedGame = new XiangqiGame('4k4/9/9/9/9/9/4P4/4N4/9/2B1K4 w - - 0 1');
    const horseMoves = blockedGame.legalMovesFrom({ file: 4, rank: 2 }).map((m) => `${m.to.file},${m.to.rank}`);
    expect(horseMoves).not.toContain('3,4');
    expect(horseMoves).not.toContain('5,4');
    expect(horseMoves).toContain('2,3');

    // Elephant at c0 (2,0) cannot move to a2 (0,2) if b1 (1,1) is occupied
    const eyeBlocked = new XiangqiGame('4k4/9/9/9/9/9/9/9/1P7/2B1K4 w - - 0 1');
    const eleMoves = eyeBlocked.legalMovesFrom({ file: 2, rank: 0 }).map((m) => `${m.to.file},${m.to.rank}`);
    expect(eleMoves).not.toContain('0,2');
    expect(eleMoves).toContain('4,2');

    // Elephant at c4 (2,4) cannot cross the river to rank 5 or 6
    const riverEle = new XiangqiGame('4k4/9/9/9/9/2B6/9/9/9/4K4 w - - 0 1');
    const riverMoves = riverEle.legalMovesFrom({ file: 2, rank: 4 }).map((m) => m.to.rank);
    expect(riverMoves.every((r) => r <= 4)).toBe(true);
    expect(game.legalMoves().length).toBeGreaterThan(0);
  });

  it('enforces cannon screen capture vs non-jumping quiet move', () => {
    const fen = '4k4/4p4/4r4/9/9/9/9/4C4/9/3K5 w - - 0 1';
    const game = new XiangqiGame(fen);
    const cannonMoves = game
      .legalMovesFrom({ file: 4, rank: 2 })
      .map((m) => `${m.to.file},${m.to.rank}`);

    // Can jump over r at (4,7) to capture p at (4,8), cannot capture r directly at (4,7) or jump 2 pieces to k at (4,9)
    expect(cannonMoves).toContain('4,8');
    expect(cannonMoves).not.toContain('4,7');
    expect(cannonMoves).not.toContain('4,9');
    expect(cannonMoves).toContain('4,6');
  });

  it('forbids Flying General exposure and illegal self-check moves', () => {
    // Red general e0, Black general e9, only Red advisor at e1 between them
    const fen = '4k4/9/9/9/9/9/9/9/4A4/4K4 w - - 0 1';
    const game = new XiangqiGame(fen);
    const advisorMoves = game.legalMovesFrom({ file: 4, rank: 1 });
    expect(advisorMoves).toHaveLength(0);
    expect(game.isLegal(ucciToMove('e1d0'))).toBe(false);
  });

  it('treats both checkmate and stalemate as a loss for the side with no legal moves', () => {
    // Checkmate: Red rook at d9 checks Black king at e9, guarded by Red rook at d7; Red rook at f8 covers rank 8
    const mateFen = '3Rk4/5R3/3R5/9/9/9/9/9/9/4K4 b - - 0 1';
    const mateGame = new XiangqiGame(mateFen);
    expect(mateGame.status()).toMatchObject({
      over: true,
      winner: 'w',
      reason: 'checkmate',
      inCheck: true,
    });

    // Stalemate: Black king at d9 (3,9), Red rook at c8 (2,8) covers rank 8, Red rook at e0 covers file 4
    const staleFen = '3k5/2R6/9/9/9/9/9/9/9/4R1K2 b - - 0 1';
    const staleGame = new XiangqiGame(staleFen);
    expect(staleGame.isCheck('b')).toBe(false);
    expect(staleGame.status()).toMatchObject({
      over: true,
      winner: 'w',
      reason: 'stalemate',
      inCheck: false,
    });
  });

  it('detects perpetual check loss under asian-rules and draw under draw-on-repetition', () => {
    const fen = '3k5/9/9/9/9/9/9/4R4/9/5K3 w - - 0 1';
    const asianGame = new XiangqiGame(fen, 'asian-rules');
    const drawGame = new XiangqiGame(fen, 'draw-on-repetition');

    const seq = ['e2d2', 'd9e9', 'd2e2', 'e9d9', 'e2d2', 'd9e9', 'd2e2', 'e9d9', 'e2d2'];
    for (const ucci of seq) {
      if (!asianGame.status().over) asianGame.moveUcci(ucci);
      if (!drawGame.status().over) drawGame.moveUcci(ucci);
    }

    expect(asianGame.status()).toMatchObject({
      over: true,
      winner: 'b',
      reason: 'perpetual-check',
    });
    expect(drawGame.status()).toMatchObject({
      over: true,
      winner: 'draw',
      reason: 'repetition',
    });
  });

  it('detects perpetual chasing of an unprotected piece under asian-rules', () => {
    const fen = '3k5/c8/9/9/1R7/9/9/9/9/5K3 w - - 0 1';
    const game = new XiangqiGame(fen, 'asian-rules');
    const seq = ['b5a5', 'a8c8', 'a5c5', 'c8a8', 'c5a5', 'a8c8', 'a5c5', 'c8a8', 'c5a5'];
    for (const m of seq) {
      if (game.status().over) break;
      game.moveUcci(m);
    }
    expect(game.status()).toMatchObject({
      over: true,
      winner: 'b',
      reason: 'perpetual-chase',
    });
  });

  it('detects 60-move draw and insufficient material draw', () => {
    const insGame = new XiangqiGame('4k4/3a5/9/9/9/9/9/9/4A4/4K4 w - - 0 1');
    expect(insGame.status()).toMatchObject({
      over: true,
      winner: 'draw',
      reason: 'insufficient',
    });

    const sixtyGame = new XiangqiGame('4k4/9/9/9/9/9/9/9/4P4/4K4 w - - 120 70');
    expect(sixtyGame.status()).toMatchObject({
      over: true,
      winner: 'draw',
      reason: 'sixty-move',
    });
  });

  it('restores exact FEN, Zobrist hash, and legal move set on undo', () => {
    const game = new XiangqiGame();
    const rng = createSeededRng(42);
    const snapshots: Array<{ fen: string; zobrist: bigint }> = [];

    for (let ply = 0; ply < 12; ply++) {
      snapshots.push({ fen: game.fen, zobrist: game.zobrist });
      const moves = game.legalMoves();
      const pick = moves[Math.floor(rng() * moves.length)]!;
      game.move(pick);
    }

    for (let ply = 11; ply >= 0; ply--) {
      game.undo();
      const snap = snapshots[ply]!;
      expect(game.fen).toBe(snap.fen);
      expect(game.zobrist).toBe(snap.zobrist);
      expect(toFen(parseFen(game.fen))).toBe(snap.fen);
      expect(generateLegalMoves(game.getPosition()).length).toBeGreaterThan(0);
    }
  });
});
