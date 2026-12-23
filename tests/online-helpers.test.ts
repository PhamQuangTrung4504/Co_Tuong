import { describe, expect, it } from 'vitest';
import {
  appendChatMessage,
  buildFirestoreRestPatchBody,
  buildInviteUrl,
  buildLastMovePayload,
  CHAT_MAX_LENGTH,
  CHAT_MAX_MESSAGES,
  checkLocalPeerAway,
  computeCapturedFromFen,
  computeExtendedRematchExpiresAt,
  computeFinishedRoomPatch,
  computeLiveOnlineClock,
  computeRematchRemainingSec,
  computeRematchState,
  computeTurnElapsedMs,
  createLocalPeerTracker,
  formatMatchResultReason,
  generateRoomCode,
  isRoomJoinable,
  mapXiangqiStatusToMatchResult,
  normalizeRoomCode,
  onlineColorToRuleColor,
  PEER_AWAY_TIMEOUT_MS,
  REMATCH_TIMEOUT_MS,
  ROOM_CODE_ALPHABET,
  ruleColorToOnlineColor,
  shouldAutoCleanupFinishedRoom,
  STALE_SEEN_MS,
  updateLocalPeerTracker,
  type ChatMessage,
  type MatchDoc,
  type RoomDoc,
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
    expect(formatMatchResultReason('opponent_left')).toBe('Đối thủ đã rời phòng');
  });

  it('validates room joinability against closed, finished, kicked, stale, and full states', () => {
    const now = 100_000;
    const baseRoom: RoomDoc = {
      hostUid: 'host-1',
      guestUid: null,
      status: 'waiting',
      hostColor: 'red',
      timeControl: { initialMs: 900_000, incrementMs: 0 },
      createdAt: now - 5_000,
      expiresAt: now + 3_600_000,
      hostLastSeenAt: now - 5_000,
      guestLastSeenAt: null,
      hostHiddenAt: null,
      guestHiddenAt: null,
      guestLeftAt: null,
      kickedUids: [],
      closedReason: null,
    };

    expect(isRoomJoinable(baseRoom, 'guest-1', now)).toEqual({ ok: true });
    expect(isRoomJoinable({ ...baseRoom, status: 'closed' }, 'guest-1', now)).toMatchObject({
      ok: false,
      code: 'closed',
    });
    expect(isRoomJoinable({ ...baseRoom, status: 'finished' }, 'guest-1', now)).toMatchObject({
      ok: false,
      code: 'finished',
    });
    expect(isRoomJoinable({ ...baseRoom, kickedUids: ['guest-1'] }, 'guest-1', now)).toMatchObject({
      ok: false,
      code: 'kicked',
    });
    expect(
      isRoomJoinable({ ...baseRoom, hostLastSeenAt: now - STALE_SEEN_MS - 1 }, 'guest-1', now),
    ).toMatchObject({ ok: false, code: 'stale' });
    // Joining within 180s MUST succeed even when host briefly switched tabs (hostHiddenAt !== null)
    expect(
      isRoomJoinable(
        { ...baseRoom, hostLastSeenAt: now - 120_000, hostHiddenAt: now - 40_000 },
        'guest-1',
        now,
      ),
    ).toEqual({ ok: true });
    expect(
      isRoomJoinable({ ...baseRoom, guestUid: 'guest-other', status: 'playing' }, 'guest-1', now),
    ).toMatchObject({ ok: false, code: 'full' });
    // Host reconnecting within room life stays allowed even when guestUid is set
    expect(
      isRoomJoinable({ ...baseRoom, guestUid: 'guest-other', status: 'playing' }, 'host-1', now),
    ).toEqual({ ok: true });
  });

  it('tracks peer away locally without failing on ±60s device clock skew', () => {
    const localStart = 1_000_000;
    // Simulate remote clock skewed -60s behind local clock
    const remoteClockBehind = localStart - 60_000;
    let tracker = createLocalPeerTracker(remoteClockBehind, null, localStart);
    expect(checkLocalPeerAway(tracker, localStart + 5_000)).toEqual({
      away: false,
      reason: null,
    });

    // Simulate remote clock skewed +60s ahead of local clock and briefly switching tab
    const remoteClockAhead = localStart + 60_000;
    tracker = updateLocalPeerTracker(tracker, remoteClockAhead, remoteClockAhead, localStart + 30_000);
    expect(checkLocalPeerAway(tracker, localStart + 120_000)).toEqual({
      away: false,
      reason: null,
    });

    // Hidden continuously beyond 180s locally triggers away ('hidden')
    expect(checkLocalPeerAway(tracker, localStart + 30_000 + PEER_AWAY_TIMEOUT_MS + 1)).toEqual({
      away: true,
      reason: 'hidden',
    });

    // Returning to visible resets hiddenSince and refreshes activity timer
    tracker = updateLocalPeerTracker(tracker, remoteClockAhead + 185_000, null, localStart + 215_000);
    expect(checkLocalPeerAway(tracker, localStart + 216_000)).toEqual({
      away: false,
      reason: null,
    });

    // No heartbeat/activity change while visible for >180s triggers away ('stale')
    expect(checkLocalPeerAway(tracker, localStart + 215_000 + PEER_AWAY_TIMEOUT_MS + 1)).toEqual({
      away: true,
      reason: 'stale',
    });
  });

  it('caps chat history at 50 messages and trims text to 200 chars', () => {
    let msgs: ChatMessage[] = [];
    for (let i = 0; i < 58; i++) {
      msgs = appendChatMessage(msgs, {
        id: `m-${i}`,
        senderUid: 'u1',
        senderName: 'Test',
        text: `msg-${i}`,
        createdAt: i,
      });
    }
    expect(msgs).toHaveLength(CHAT_MAX_MESSAGES);
    expect(msgs[0]?.id).toBe('m-8');
    expect(msgs[49]?.id).toBe('m-57');

    const longMsgs = appendChatMessage([], {
      id: 'long',
      senderUid: 'u1',
      senderName: '  An  ',
      text: `  ${'a'.repeat(250)}  `,
      createdAt: 1,
    });
    expect(longMsgs[0]?.text).toHaveLength(CHAT_MAX_LENGTH);
    expect(longMsgs[0]?.senderName).toBe('An');
  });

  it('encodes Firestore REST patch body without undefined fields', () => {
    const body = buildFirestoreRestPatchBody({
      status: 'closed',
      closedReason: 'host_left',
      hostHiddenAt: 123456.9,
      guestLeftAt: null,
      ignored: undefined,
    });
    expect(body).toEqual({
      fields: {
        status: { stringValue: 'closed' },
        closedReason: { stringValue: 'host_left' },
        hostHiddenAt: { integerValue: '123456' },
        guestLeftAt: { nullValue: null },
      },
    });
    expect('ignored' in body.fields).toBe(false);
  });

  it('computes rematch state swapping sides, incrementing round, resetting ply and zero undefined keys', () => {
    const now = 500_000;
    const room: RoomDoc = {
      hostUid: 'host-1',
      guestUid: 'guest-1',
      status: 'finished',
      hostColor: 'red',
      timeControl: { initialMs: 600_000, incrementMs: 5_000 },
      createdAt: now - 300_000,
      expiresAt: now + 3_600_000,
      hostLastSeenAt: now,
      guestLastSeenAt: now,
      hostHiddenAt: null,
      guestHiddenAt: null,
      guestLeftAt: null,
      kickedUids: [],
      closedReason: null,
      round: 1,
      rematchRequestedBy: 'host-1',
      rematchExpiresAt: now + 50_000,
    };
    const match: MatchDoc = {
      hostUid: 'host-1',
      guestUid: 'guest-1',
      redUid: 'host-1',
      blackUid: 'guest-1',
      board: '4k4/9/9/9/9/9/9/9/4R4/4K4 w - - 0 25',
      currentTurn: 'black',
      ply: 48,
      lastMove: { from: 'e1', to: 'e9', captured: 'r' },
      positionHash: 'deadbeef',
      clock: { redRemainingMs: 120_000, blackRemainingMs: 80_000, turnStartedAt: now - 5_000 },
      drawOfferBy: 'host-1',
      result: { status: 'red_win', reason: 'checkmate' },
      updatedAt: now - 2_000,
      round: 1,
    };

    const { nextMatch, nextRoomPatch } = computeRematchState(match, room, 'newhash', now);
    expect(nextMatch.round).toBe(2);
    expect(nextMatch.ply).toBe(0);
    expect(nextMatch.redUid).toBe('guest-1');
    expect(nextMatch.blackUid).toBe('host-1');
    expect(nextMatch.board).toBe(START_FEN);
    expect(nextMatch.currentTurn).toBe('red');
    expect(nextMatch.lastMove).toBeNull();
    expect(nextMatch.drawOfferBy).toBeNull();
    expect(nextMatch.result).toEqual({ status: 'playing' });
    expect(nextMatch.clock).toEqual({
      redRemainingMs: 600_000,
      blackRemainingMs: 600_000,
      turnStartedAt: now,
    });
    expect(nextRoomPatch.hostColor).toBe('black');
    expect(nextRoomPatch.status).toBe('playing');
    expect(nextRoomPatch.round).toBe(2);
    expect(nextRoomPatch.rematchRequestedBy).toBeNull();
    expect(nextRoomPatch.rematchExpiresAt).toBeNull();

    for (const v of Object.values(nextMatch)) {
      expect(v).not.toBeUndefined();
    }
    for (const v of Object.values(nextRoomPatch)) {
      expect(v).not.toBeUndefined();
    }
  });

  it('clamps rematch countdown seconds accurately', () => {
    expect(computeRematchRemainingSec(null, 10_000)).toBe(0);
    expect(computeRematchRemainingSec(10_000, 15_000)).toBe(0);
    expect(computeRematchRemainingSec(69_200, 10_000)).toBe(60);
    expect(computeRematchRemainingSec(10_100, 10_000)).toBe(1);
  });

  it('always writes a 60s rematchExpiresAt on finished room patch and guards auto-cleanup', () => {
    const now = 1_000_000;
    const patch = computeFinishedRoomPatch(now);
    expect(patch).toEqual({
      status: 'finished',
      rematchRequestedBy: null,
      rematchExpiresAt: now + REMATCH_TIMEOUT_MS,
    });

    // Never auto-cleanup on missing, zero, or invalid expiry
    expect(shouldAutoCleanupFinishedRoom(null, now)).toBe(false);
    expect(shouldAutoCleanupFinishedRoom(undefined, now)).toBe(false);
    expect(shouldAutoCleanupFinishedRoom(0, now)).toBe(false);
    expect(shouldAutoCleanupFinishedRoom(Number.NaN, now)).toBe(false);
    expect(shouldAutoCleanupFinishedRoom(now + 1, now)).toBe(false);
    expect(shouldAutoCleanupFinishedRoom(now, now)).toBe(true);
    expect(shouldAutoCleanupFinishedRoom(now - 500, now)).toBe(true);
  });

  it('extends rematchExpiresAt by at least 30s without shortening longer deadlines', () => {
    const now = 500_000;
    expect(computeExtendedRematchExpiresAt(null, now, 30_000)).toBe(now + 30_000);
    expect(computeExtendedRematchExpiresAt(now + 5_000, now, 30_000)).toBe(now + 30_000);
    expect(computeExtendedRematchExpiresAt(now + 55_000, now, 30_000)).toBe(now + 55_000);
  });

  it('deducts turn elapsed time symmetrically for Red and Black under ±25s device clock skew', () => {
    const tc = { initialMs: 15 * 60_000, incrementMs: 0 };
    const redClockSkew = -25_000; // Red device is 25s behind Black
    let redRem = tc.initialMs;
    let blackRem = tc.initialMs;
    let trueNow = 10_000;
    let lastWriterTs = trueNow + redClockSkew;

    // Simulate 4 alternating turns of 12s actual thinking each
    for (let ply = 0; ply < 4; ply++) {
      const turn: 'red' | 'black' = ply % 2 === 0 ? 'red' : 'black';
      const localTurnStart = trueNow + (turn === 'red' ? redClockSkew : 0);
      trueNow += 12_000;
      const localNow = trueNow + (turn === 'red' ? redClockSkew : 0);
      const clientElapsed = localNow - localTurnStart; // exact 12_000ms regardless of skew

      const used = computeTurnElapsedMs(lastWriterTs, localNow, clientElapsed);
      expect(used).toBe(12_000);

      if (turn === 'red') redRem -= used;
      else blackRem -= used;
      lastWriterTs = localNow;

      // Live display clock with localTurnStart override also reflects exact remaining time
      const snap = computeLiveOnlineClock(
        { redRemainingMs: redRem, blackRemainingMs: blackRem, turnStartedAt: lastWriterTs },
        turn,
        tc,
        true,
        localNow,
        localNow,
      );
      expect(snap.totalRemainingMs.w).toBe(redRem);
      expect(snap.totalRemainingMs.b).toBe(blackRem);
    }

    // After 2 moves each of 12s, BOTH Red and Black MUST lose exactly 24s (never stuck at 15:00!)
    expect(redRem).toBe(15 * 60_000 - 24_000);
    expect(blackRem).toBe(15 * 60_000 - 24_000);
  });
});
