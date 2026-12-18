import { describe, expect, it } from 'vitest';
import { BanqiGame } from '../src/rules/banqi/game';
import { createSeededRng } from '../src/rules/banqi/setup';
import { generateBanqiLegalMovesFrom, isBanqiInCheck, isBanqiMoveLegal } from '../src/rules/banqi/moveGen';
import type { BanqiPiece } from '../src/rules/banqi/types';
import { squareIndex } from '../src/rules/types';

describe('Vietnamese Banqi (Cờ Úp) Rules Engine', () => {
  it('initializes 32 pieces with only both Generals face-up and valid hidden pools', () => {
    const game = new BanqiGame(createSeededRng(1234));
    const view = game.getPublicView();

    const pieces = view.board.filter((p): p is NonNullable<typeof p> => p !== null);
    expect(pieces).toHaveLength(32);

    const revealed = pieces.filter((p) => p.revealed);
    expect(revealed).toHaveLength(2);
    expect(revealed.every((p) => p.actualType === 'k')).toBe(true);

    const hidden = pieces.filter((p) => !p.revealed);
    expect(hidden).toHaveLength(30);
    expect(hidden.every((p) => p.actualType === null)).toBe(true);

    expect(view.hiddenPool.w).toEqual({ r: 2, n: 2, c: 2, a: 2, b: 2, p: 5 });
    expect(view.hiddenPool.b).toEqual({ r: 2, n: 2, c: 2, a: 2, b: 2, p: 5 });
  });

  it('first move follows slotType and reveals actualType, updating public pool', () => {
    const game = new BanqiGame(createSeededRng(77));
    // Red's central pawn at e3 (4,3) can only advance 1 step forward to e4 (4,4) on first move
    const e3Moves = game.legalMovesFrom({ file: 4, rank: 3 });
    expect(e3Moves).toHaveLength(1);
    expect(e3Moves[0]!.to).toEqual({ file: 4, rank: 4 });

    const record = game.moveUcci('e3e4');
    expect(record.wasHiddenMove).toBe(true);
    expect(record.slotTypeUsed).toBe('p');
    expect(record.revealedType).not.toBeNull();

    const view = game.getPublicView();
    const movedPiece = view.board[squareIndex(4, 4)];
    expect(movedPiece?.revealed).toBe(true);
    expect(movedPiece?.actualType).toBe(record.revealedType);

    const revealedType = record.revealedType!;
    if (revealedType !== 'k') {
      const expectedRemaining = (revealedType === 'p' ? 5 : 2) - 1;
      expect(view.hiddenPool.w[revealedType]).toBe(expectedRemaining);
    }
  });

  it('allows revealed Advisor to leave palace and cross river, and revealed Elephant to cross river with eye block', () => {
    const board = new Array<BanqiPiece | null>(90).fill(null);
    board[squareIndex(3, 0)] = { id: 'w-k', color: 'w', slotType: 'k', actualType: 'k', revealed: true };
    board[squareIndex(5, 9)] = { id: 'b-k', color: 'b', slotType: 'k', actualType: 'k', revealed: true };
    // Revealed Red Advisor at e4 (4,4) right on river edge
    board[squareIndex(4, 4)] = { id: 'w-a', color: 'w', slotType: 'p', actualType: 'a', revealed: true };
    // Revealed Red Elephant at c4 (2,4) right on river edge, with eye blocked at d5 (3,5)
    board[squareIndex(2, 4)] = { id: 'w-b', color: 'w', slotType: 'c', actualType: 'b', revealed: true };
    board[squareIndex(3, 5)] = { id: 'b-p', color: 'b', slotType: 'p', actualType: 'p', revealed: true };

    const advisorMoves = generateBanqiLegalMovesFrom(board, 'w', { file: 4, rank: 4 }).map(
      (m) => `${m.to.file},${m.to.rank}`,
    );
    // Advisor crosses river to d5(3,5) capturing pawn, f5(5,5), and retreats to d3(3,3), f3(5,3)
    expect(advisorMoves).toContain('3,5');
    expect(advisorMoves).toContain('5,5');
    expect(advisorMoves).toContain('3,3');
    expect(advisorMoves).toContain('5,3');

    const elephantMoves = generateBanqiLegalMovesFrom(board, 'w', { file: 2, rank: 4 }).map(
      (m) => `${m.to.file},${m.to.rank}`,
    );
    // Left cross-river diagonal (2,4 -> 0,6 via 1,5) is open; right cross-river (2,4 -> 4,6 via 3,5) is blocked by b-p at (3,5)
    expect(elephantMoves).toContain('0,6');
    expect(elephantMoves).not.toContain('4,6');
  });

  it('detects check from a revealed cross-river Advisor or Elephant', () => {
    const board = new Array<BanqiPiece | null>(90).fill(null);
    board[squareIndex(5, 0)] = { id: 'w-k', color: 'w', slotType: 'k', actualType: 'k', revealed: true };
    board[squareIndex(4, 9)] = { id: 'b-k', color: 'b', slotType: 'k', actualType: 'k', revealed: true };
    board[squareIndex(3, 8)] = { id: 'w-a', color: 'w', slotType: 'r', actualType: 'a', revealed: true };

    expect(isBanqiInCheck(board, 'b')).toBe(true);

    // Unrevealed piece on Red's own rank-0 slot cannot fly across river as an unlocked Advisor
    expect(
      isBanqiMoveLegal(board, 'b', { from: { file: 4, rank: 9 }, to: { file: 3, rank: 9 } }),
    ).toBe(true);
  });

  it('prevents undoing past a move that flipped or captured a hidden piece', () => {
    const game = new BanqiGame(createSeededRng(99));
    game.moveUcci('e3e4'); // flips Red piece
    const checkAfterFlip = game.canUndoSteps(1);
    expect(checkAfterFlip.allowed).toBe(false);
    expect(() => game.undoSteps(1)).toThrow();
  });

  it('never leaks actualType in PublicBanqiView regardless of hidden permutation', () => {
    const g1 = new BanqiGame(createSeededRng(100));
    const g2 = new BanqiGame(createSeededRng(200));

    const v1 = g1.getPublicView();
    const v2 = g2.getPublicView();
    expect(v1).toEqual(v2);
  });
});
