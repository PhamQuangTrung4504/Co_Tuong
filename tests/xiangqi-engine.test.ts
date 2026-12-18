import { describe, expect, it } from 'vitest';
import { FastXiangqiSearcher } from '../src/engine/xiangqi/search';
import { XiangqiGame } from '../src/rules/xiangqi/game';

describe('Xiangqi Fallback AI Engine', () => {
  it('finds immediate mate-in-1', () => {
    const searcher = new FastXiangqiSearcher();
    // Red chariot at d7 can deliver checkmate at d9? Let's set Black king at e9, Black advisor at d8 & f8, Red chariot at a8 -> moves a8->e8?
    // Wait: Black king at e9 (4,9), Red chariot at a8 (0,8), Red pawn at d8 (3,8)? No, Black king at d9 (3,9), Red chariot at a8 (0,8) & Red rook at d1 (3,1) -> move a8->a9?
    // Simplest mate-in-1: Black king at e9, Red chariot at a8, Red chariot at d7 -> d7d9? If Red chariot moves a8->e8? Black king captures? Not if e8 is defended by Red cannon or Red rook at e0!
    // Ladder mate: Red rook at a8 (controls rank 8) and Red rook at b7 (moves b7->b9 -> checkmate on rank 9!).
    const mateIn1Fen = '4k4/R8/1R7/9/9/9/9/9/9/3K5 w - - 0 1';
    const result = searcher.search({
      fen: mateIn1Fen,
      maxDepth: 3,
      movetimeMs: 1000,
    });

    const game = new XiangqiGame(mateIn1Fen);
    expect(game.isLegal(result.move)).toBe(true);
    game.move(result.move);
    expect(game.status()).toMatchObject({
      over: true,
      winner: 'w',
      reason: 'checkmate',
    });
  });

  it('captures a hanging enemy Chariot instead of making a passive move', () => {
    const searcher = new FastXiangqiSearcher();
    // Red chariot at e4 can capture an undefended Black chariot at e7; both kings safe
    const fen = '3k5/9/4r4/9/9/4R4/9/9/9/5K3 w - - 0 1';
    const result = searcher.search({
      fen,
      maxDepth: 4,
      movetimeMs: 1000,
    });
    expect(result.ucci).toBe('e4e7');
  });

  it('escapes check legally when under attack', () => {
    const searcher = new FastXiangqiSearcher();
    // Black king at e9 is in check from Red chariot at e4, with d9 and f9 open
    const fen = '4k4/9/9/9/9/4R4/9/9/9/3K5 b - - 0 1';
    const result = searcher.search({
      fen,
      maxDepth: 3,
      movetimeMs: 800,
    });
    const game = new XiangqiGame(fen);
    expect(game.isLegal(result.move)).toBe(true);
    game.move(result.move);
    expect(game.isCheck('b')).toBe(false);
  });

  it('completes a 30-ply self-play game with 100% legal moves and scaled search depths', () => {
    const searcher = new FastXiangqiSearcher();
    const game = new XiangqiGame();

    for (let ply = 0; ply < 30; ply++) {
      if (game.status().over) break;
      const depth = ply % 2 === 0 ? 3 : 2;
      const res = searcher.search({
        fen: game.fen,
        maxDepth: depth,
        movetimeMs: 1200,
        recentZobristKeys: game.moves.map((m) => m.zobristAfter),
      });
      expect(game.isLegal(res.move)).toBe(true);
      expect(res.nodes).toBeGreaterThan(0);
      game.move(res.move);
    }

    expect(game.moves.length).toBeGreaterThanOrEqual(20);
  });
});
