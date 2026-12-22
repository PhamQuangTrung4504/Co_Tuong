import { describe, expect, it } from 'vitest';
import {
  buildInviteUrl,
  buildLastMovePayload,
  computeCapturedFromFen,
  computeLiveOnlineClock,
  generateRoomCode,
  mapXiangqiStatusToMatchResult,
  normalizeRoomCode,
  onlineColorToRuleColor,
  ROOM_CODE_ALPHABET,
  ruleColorToOnlineColor,
} from '../src/online/types';
import { START_FEN } from '../src/rules/xiangqi/board';

describe('online helpers', () => {
  it('generates 6-character uppercase room codes from unambiguous alphabet', () => {
    for (let i = 0; i < 20; i++) {
      const code = generateRoomCode(6);
      expect(code).toHaveLength(6);
      for (const ch of code) {
        expect(ROOM_CODE_ALPHABET).toContain(ch);
      }
    }
  });

  it('normalizes raw room codes and full invite URLs', () => {
    expect(normalizeRoomCode(' kdao82 ')).toBe('KDAO82');
    expect(normalizeRoomCode('ab-cd 12')).toBe('ABCD12');
    expect(
      normalizeRoomCode('https://phamquangtrung4504.github.io/Co_Tuong/?room=kdao82&foo=1'),
    ).toBe('KDAO82');
  });

  it('converts colors accurately in both directions', () => {
    expect(onlineColorToRuleColor('red')).toBe('w');
    expect(onlineColorToRuleColor('black')).toBe('b');
    expect(ruleColorToOnlineColor('w')).toBe('red');
    expect(ruleColorToOnlineColor('b')).toBe('black');
  });

  it('builds invite URLs preserving GitHub Pages base path', () => {
    expect(
      buildInviteUrl('KDAO82', 'https://phamquangtrung4504.github.io', '/Co_Tuong/'),
    ).toBe('https://phamquangtrung4504.github.io/Co_Tuong/?room=KDAO82');
    expect(buildInviteUrl('AB12CD', 'http://localhost:5173', '/')).toBe(
      'http://localhost:5173/?room=AB12CD',
    );
  });

  it('computes captured trays deterministically from FEN', () => {
    const startCaptured = computeCapturedFromFen(START_FEN);
    expect(startCaptured.byRed).toHaveLength(0);
    expect(startCaptured.byBlack).toHaveLength(0);

    // Remove 1 black rook, 1 black cannon, 2 red pawns from start FEN
    const fenMissing =
      '1nbakabnr/9/1c7/p1p1p1p1p/9/9/4P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';
    const captured = computeCapturedFromFen(fenMissing);
    expect(captured.byRed).toEqual([
      { type: 'r', color: 'b' },
      { type: 'c', color: 'b' },
    ]);
    expect(captured.byBlack).toEqual([
      { type: 'p', color: 'w' },
      { type: 'p', color: 'w' },
    ]);
  });

  it('computes live local clock countdown without mutating Firestore fields', () => {
    const clock = {
      redRemainingMs: 60_000,
      blackRemainingMs: 45_000,
      turnStartedAt: 10_000,
    };
    const tc = { initialMs: 60_000, incrementMs: 0 };

    const activeRed = computeLiveOnlineClock(clock, 'red', tc, true, 15_000);
    expect(activeRed.totalRemainingMs.w).toBe(55_000);
    expect(activeRed.totalRemainingMs.b).toBe(45_000);
    expect(activeRed.activeColor).toBe('w');
    expect(activeRed.expired).toBeNull();

    const expiredBlack = computeLiveOnlineClock(clock, 'black', tc, true, 60_000);
    expect(expiredBlack.totalRemainingMs.b).toBe(0);
    expect(expiredBlack.totalRemainingMs.w).toBe(60_000);
    expect(expiredBlack.expired).toEqual({ color: 'b', kind: 'total' });

    const frozen = computeLiveOnlineClock(clock, 'red', tc, false, 99_000);
    expect(frozen.totalRemainingMs.w).toBe(60_000);
    expect(frozen.running).toBe(false);

    const unlimited = computeLiveOnlineClock(
      { redRemainingMs: 0, blackRemainingMs: 0, turnStartedAt: 0 },
      'red',
      { initialMs: 0, incrementMs: 0 },
      true,
      50_000,
    );
    expect(unlimited.totalRemainingMs.w).toBeNull();
    expect(unlimited.totalRemainingMs.b).toBeNull();
    expect(unlimited.expired).toBeNull();
  });

  it('builds Firestore payloads with zero undefined keys', () => {
    const quiet = buildLastMovePayload('h2e2');
    expect(quiet).toEqual({ from: 'h2', to: 'e2' });
    expect('captured' in quiet).toBe(false);

    const capture = buildLastMovePayload('e2e9', 'k');
    expect(capture).toEqual({ from: 'e2', to: 'e9', captured: 'k' });

    const playing = mapXiangqiStatusToMatchResult({
      over: false,
      winner: null,
      reason: null,
      inCheck: false,
      legalMoveCount: 44,
    });
    expect(playing).toEqual({ status: 'playing' });
    expect('reason' in playing).toBe(false);

    const mate = mapXiangqiStatusToMatchResult({
      over: true,
      winner: 'w',
      reason: 'checkmate',
      inCheck: true,
      legalMoveCount: 0,
    });
    expect(mate).toEqual({ status: 'red_win', reason: 'checkmate' });
  });
});
