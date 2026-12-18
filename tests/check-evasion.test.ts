import { describe, expect, it } from 'vitest';
import { ucciToMove } from '../src/rules/xiangqi/board';
import { XiangqiGame } from '../src/rules/xiangqi/game';

describe('Unified Move Validation & Check Evasion Rules', () => {
  it('returns exact error codes for all illegal piece movement patterns', () => {
    // 1. General outside palace (keep a Pawn so insufficient-material draw does not trigger)
    const g1 = new XiangqiGame('4k4/9/9/9/9/9/9/9/8P/3K5 w - - 0 1');
    expect(g1.validateMove(ucciToMove('d0c0'))).toMatchObject({ valid: false, code: 'general-palace' });

    // 2. Advisor outside palace
    const g2 = new XiangqiGame('4k4/9/9/9/9/9/9/3A4P/9/4K4 w - - 0 1');
    expect(g2.validateMove(ucciToMove('d2c3'))).toMatchObject({ valid: false, code: 'advisor-palace' });

    // 3. Elephant blocked eye & crossing river
    const g3 = new XiangqiGame('4k4/9/9/9/9/2B6/1P7/9/9/3K5 w - - 0 1');
    expect(g3.validateMove(ucciToMove('c4a6'))).toMatchObject({ valid: false, code: 'elephant-river' });
    const g3b = new XiangqiGame('4k4/9/9/9/9/9/9/9/1P7/2B1K4 w - - 0 1');
    expect(g3b.validateMove(ucciToMove('c0a2'))).toMatchObject({ valid: false, code: 'elephant-eye' });

    // 4. Horse blocked leg
    const g4 = new XiangqiGame('4k4/9/9/9/9/9/4P4/4N4/9/3K5 w - - 0 1');
    expect(g4.validateMove(ucciToMove('e2d4'))).toMatchObject({ valid: false, code: 'horse-leg' });

    // 5. Chariot blocked by piece
    const g5 = new XiangqiGame('4k4/9/9/9/9/9/5P3/9/9/3K1R3 w - - 0 1');
    expect(g5.validateMove(ucciToMove('f0f5'))).toMatchObject({ valid: false, code: 'chariot-blocked' });

    // 6. Cannon: non-capture jump, capture without screen, capture with 2 screens
    const g6 = new XiangqiGame('4k4/4p4/4r4/9/9/9/4P4/4C4/9/3K5 w - - 0 1');
    expect(g6.validateMove(ucciToMove('e2e5'))).toMatchObject({ valid: false, code: 'cannon-jump-empty' });
    expect(g6.validateMove(ucciToMove('e2e3'))).toMatchObject({ valid: false, code: 'capture-own' });
    expect(g6.validateMove(ucciToMove('e2e7'))).toMatchObject({ valid: true });
    expect(g6.validateMove(ucciToMove('e2e8'))).toMatchObject({ valid: false, code: 'cannon-screen' });

    const g6NoScreen = new XiangqiGame('4k4/9/4r4/9/9/9/9/4C4/9/3K5 w - - 0 1');
    expect(g6NoScreen.validateMove(ucciToMove('e2e7'))).toMatchObject({ valid: false, code: 'cannon-screen' });

    // 7. Soldier: backward, sideways before river, sideways on last rank (valid!)
    const g7 = new XiangqiGame('3k5/4P4/9/9/9/9/9/4P4/9/4K4 w - - 0 1');
    expect(g7.validateMove(ucciToMove('e2e1'))).toMatchObject({ valid: false, code: 'soldier-backward' });
    expect(g7.validateMove(ucciToMove('e2d2'))).toMatchObject({ valid: false, code: 'soldier-side-before-river' });
    const g7Top = new XiangqiGame('3k1P3/9/9/9/9/9/9/9/9/4K4 w - - 0 1');
    expect(g7Top.validateMove(ucciToMove('f9e9'))).toMatchObject({ valid: true });

    // 8. Wrong turn & friendly capture
    expect(g7.validateMove(ucciToMove('d9e9'))).toMatchObject({ valid: false, code: 'wrong-turn' });
    const g8 = new XiangqiGame('3k5/9/9/9/9/9/9/9/4P4/4K4 w - - 0 1');
    expect(g8.validateMove(ucciToMove('e0e1'))).toMatchObject({ valid: false, code: 'capture-own' });
  });

  it('rejects non-evasion moves with still-in-check and never mutates board on invalid attempt', () => {
    // Red general at e0 checked by Black rook at e6; Red has unrelated rook at a0
    const fen = '3k5/9/9/4r4/9/9/9/9/9/R3K4 w - - 0 1';
    const game = new XiangqiGame(fen);
    const zobristBefore = game.zobrist;

    expect(game.isCheck('w')).toBe(true);
    expect(game.getCheckingSquares('w')).toEqual([{ file: 4, rank: 6 }]);

    // Unrelated Rook move a0->a1 fails to resolve check
    const res = game.validateMove(ucciToMove('a0a1'));
    expect(res).toMatchObject({
      valid: false,
      code: 'still-in-check',
      title: 'TƯỚNG ĐANG BỊ CHIẾU!',
    });
    expect(game.isLegal(ucciToMove('a0a1'))).toBe(false);
    expect(() => game.moveUcci('a0a1')).toThrow();
    expect(game.fen).toBe(fen);
    expect(game.zobrist).toBe(zobristBefore);
    expect(game.moves).toHaveLength(0);

    // Blocking check with Rook a0->e0? No, e0 has King; a0->a5? No, Red horse/rook interposing at e3 solves check!
    const blockGame = new XiangqiGame('3k5/9/9/4r4/9/9/3R5/9/9/4K4 w - - 0 1');
    expect(blockGame.validateMove(ucciToMove('d3e3'))).toMatchObject({ valid: true });
  });

  it('handles Cannon check, Horse-leg blocking check evasion, discovered check, and double check', () => {
    // Cannon check: Black cannon at e8 checks Red king at e0 over Red advisor at e2
    const cannonCheck = new XiangqiGame('3k5/4c4/9/9/9/9/9/4A4/9/4K4 w - - 0 1');
    expect(cannonCheck.getCheckingSquares('w')).toEqual([{ file: 4, rank: 8 }]);
    // Moving the screen Advisor off file 4 removes the screen and resolves Cannon check!
    expect(cannonCheck.validateMove(ucciToMove('e2d1'))).toMatchObject({ valid: true });
    // Moving Red rook onto e5 adds a 2nd screen and also resolves Cannon check!
    const addScreen = new XiangqiGame('3k5/4c4/9/9/9/3R5/9/4A4/9/4K4 w - - 0 1');
    expect(addScreen.validateMove(ucciToMove('d4e4'))).toMatchObject({ valid: true });

    // Horse check: Black horse at d2 checks Red king at e0; Red rook at d1 blocks the Horse leg at d1!
    const horseCheck = new XiangqiGame('3k5/9/9/9/9/9/9/3n5/2R6/4K4 w - - 0 1');
    expect(horseCheck.getCheckingSquares('w')).toEqual([{ file: 3, rank: 2 }]);
    expect(horseCheck.validateMove(ucciToMove('c1d1'))).toMatchObject({ valid: true });

    // Double check: Black rook at e5 AND Black horse at d2 check Red king at e0 simultaneously
    // Capturing/blocking only one attacker still leaves Red king in check; only moving King e0->d0 or e0->f0 resolves both
    const doubleCheck = new XiangqiGame('3k5/9/9/9/4r4/9/9/3n5/2R6/4K4 w - - 0 1');
    expect(doubleCheck.getCheckingSquares('w')).toHaveLength(2);
    expect(doubleCheck.validateMove(ucciToMove('c1d1'))).toMatchObject({
      valid: false,
      code: 'still-in-check',
    });
    expect(doubleCheck.validateMove(ucciToMove('e0f0'))).toMatchObject({ valid: true });

    // Discovered check self-check prevention: Red advisor at e1 cannot leave file 4 if Black rook at e6 awaits
    const pinGame = new XiangqiGame('3k5/9/9/4r4/9/9/9/9/4A4/4K4 w - - 0 1');
    expect(pinGame.validateMove(ucciToMove('e1d0'))).toMatchObject({
      valid: false,
      code: 'self-check',
    });
  });

  it('supports agreed draw termination cleanly', () => {
    const game = new XiangqiGame();
    game.moveUcci('b2e2');
    const st = game.agreeDraw();
    expect(st).toMatchObject({
      over: true,
      winner: 'draw',
      reason: 'agreed-draw',
    });
  });
});
