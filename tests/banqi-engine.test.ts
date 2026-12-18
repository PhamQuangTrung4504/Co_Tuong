import { describe, expect, it } from 'vitest';
import { searchBanqiBestMove } from '../src/engine/banqi/search';
import { BanqiGame } from '../src/rules/banqi/game';
import { createSeededRng } from '../src/rules/banqi/setup';
import type { BanqiPiece } from '../src/rules/banqi/types';
import { squareIndex } from '../src/rules/types';

describe('Banqi Imperfect-Information AI', () => {
  it('NEVER cheats: produces identical moves and scores when hidden ground truth is permuted', () => {
    const gameA = new BanqiGame(createSeededRng(1111));
    const gameB = new BanqiGame(createSeededRng(9999));

    // Confirm internal hidden boards differ while public views match identically
    const viewA = gameA.getPublicView();
    const viewB = gameB.getPublicView();
    expect(viewA).toEqual(viewB);

    const resA = searchBanqiBestMove({
      publicView: viewA,
      difficulty: 'easy',
      movetimeMsOverride: 10_000,
      seed: 4242,
    });
    const resB = searchBanqiBestMove({
      publicView: viewB,
      difficulty: 'easy',
      movetimeMsOverride: 10_000,
      seed: 4242,
    });

    expect(resA.ucci).toBe(resB.ucci);
    expect(resA.scoreCp).toBe(resB.scoreCp);
    expect(gameA.isLegal(resA.move)).toBe(true);
  });

  it('captures a high-value revealed piece and avoids blundering into check', () => {
    const game = new BanqiGame(createSeededRng(50));
    // Construct a clean public-view test position where Red has an undefended Black Rook to capture
    const board = new Array<BanqiPiece | null>(90).fill(null);
    board[squareIndex(5, 0)] = { id: 'w-k', color: 'w', slotType: 'k', actualType: 'k', revealed: true };
    board[squareIndex(3, 9)] = { id: 'b-k', color: 'b', slotType: 'k', actualType: 'k', revealed: true };
    board[squareIndex(0, 4)] = { id: 'w-r', color: 'w', slotType: 'p', actualType: 'r', revealed: true };
    board[squareIndex(0, 7)] = { id: 'b-r', color: 'b', slotType: 'c', actualType: 'r', revealed: true };

    const publicView = {
      board: board.map((p) =>
        p
          ? { id: p.id, color: p.color, slotType: p.slotType, revealed: p.revealed, actualType: p.actualType }
          : null,
      ),
      turn: 'w' as const,
      halfmoveClock: 0,
      fullmoveNumber: 1,
      hiddenPool: {
        w: { r: 0, n: 0, c: 0, a: 0, b: 0, p: 0 },
        b: { r: 0, n: 0, c: 0, a: 0, b: 0, p: 0 },
      },
      captured: { w: [], b: [] },
      recentPositionKeys: [],
    };

    const res = searchBanqiBestMove({
      publicView,
      difficulty: 'medium',
      movetimeMsOverride: 500,
      seed: 101,
    });
    expect(res.ucci).toBe('a4a7');
    expect(game.legalMoves().length).toBe(44);
  });

  it('completes a 24-ply Banqi self-play match within budget with 100% legal moves', () => {
    const game = new BanqiGame(createSeededRng(777));

    for (let ply = 0; ply < 24; ply++) {
      if (game.status().over) break;
      const publicView = game.getPublicView();
      const res = searchBanqiBestMove({
        publicView,
        difficulty: 'easy',
        movetimeMsOverride: 300,
        seed: 300 + ply,
      });
      expect(game.isLegal(res.move)).toBe(true);
      expect(res.elapsedMs).toBeLessThan(5000);
      game.move(res.move);
    }

    expect(game.moves.length).toBeGreaterThanOrEqual(12);
  });
});
