import { describe, expect, it } from 'vitest';
import {
  computeBanqiPositionHash,
  computeCapturedFromBanqi,
  createInitialBanqiMatchBoard,
  deserializeBanqiGame,
  sanitizeForFirestore,
  serializeBanqiGame,
} from '../src/online/banqiCodec';
import {
  buildLastMovePayload,
  computeRematchState,
  formatMatchResultReason,
  resolveOnlineGameMode,
  type MatchDoc,
  type RoomDoc,
} from '../src/online/types';
import { BanqiGame } from '../src/rules/banqi/game';
import { createSeededRng } from '../src/rules/banqi/setup';
import { START_FEN } from '../src/rules/xiangqi/board';

function assertNoUndefinedKeys(value: unknown, path = '$'): void {
  if (value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertNoUndefinedKeys(item, `${path}[${idx}]`));
    return;
  }
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    expect(val, `Unexpected undefined at ${path}.${key}`).not.toBeUndefined();
    assertNoUndefinedKeys(val, `${path}.${key}`);
  }
}

function makeBaseRoom(gameMode?: 'xiangqi' | 'banqi'): RoomDoc {
  return {
    hostUid: 'host-uid',
    guestUid: 'guest-uid',
    status: 'finished',
    ...(gameMode ? { gameMode } : {}),
    hostColor: 'red',
    timeControl: { initialMs: 10 * 60_000, incrementMs: 5_000 },
    createdAt: 1_000,
    expiresAt: 100_000,
    hostLastSeenAt: 2_000,
    guestLastSeenAt: 2_000,
    hostHiddenAt: null,
    guestHiddenAt: null,
    guestLeftAt: null,
    kickedUids: [],
    round: 1,
    rematchRequestedBy: 'guest-uid',
    rematchExpiresAt: 62_000,
  };
}

function makeBaseMatch(board: string, gameMode?: 'xiangqi' | 'banqi'): MatchDoc {
  return {
    hostUid: 'host-uid',
    guestUid: 'guest-uid',
    redUid: 'host-uid',
    blackUid: 'guest-uid',
    ...(gameMode ? { gameMode } : {}),
    board,
    currentTurn: 'black',
    ply: 18,
    lastMove: { from: 'a0', to: 'a1' },
    positionHash: 'abc123',
    clock: { redRemainingMs: 500_000, blackRemainingMs: 490_000, turnStartedAt: 2_000 },
    drawOfferBy: null,
    result: { status: 'red_win', reason: 'checkmate' },
    updatedAt: 2_000,
    round: 1,
  };
}

describe('online banqi codec & helpers', () => {
  it('round-trips initial BanqiGame cleanly under 10 KB with zero undefined keys', () => {
    const game = new BanqiGame(createSeededRng(20261223), 'asian-rules');
    const json = serializeBanqiGame(game);
    const bytes = new TextEncoder().encode(json).length;
    console.log(`[Banqi Online Payload] initial board JSON = ${bytes} bytes`);

    expect(bytes).toBeGreaterThan(200);
    expect(bytes).toBeLessThan(10_000);

    const parsedObj = JSON.parse(json) as unknown;
    assertNoUndefinedKeys(parsedObj);

    const restored = deserializeBanqiGame(json);
    expect(restored.currentTurn).toBe(game.currentTurn);
    expect(computeBanqiPositionHash(restored)).toBe(computeBanqiPositionHash(game));

    // Exact internal board preservation
    const origSnap = game.exportSnapshot();
    const restSnap = restored.exportSnapshot();
    expect(restSnap.p).toEqual(origSnap.p);
    expect(restSnap.p).toHaveLength(32);
    expect(restSnap.hm).toBe(origSnap.hm);
    expect(restSnap.fm).toBe(origSnap.fm);
    expect(restSnap.cap).toEqual(origSnap.cap);
    expect(restSnap.pks).toEqual(origSnap.pks);

    // Public view MUST mask all 30 unrevealed pieces while keeping 2 Generals visible
    const pub = restored.getPublicView();
    const occupied = pub.board.filter((p) => p !== null);
    expect(occupied).toHaveLength(32);
    const revealed = occupied.filter((p) => p!.revealed);
    const hidden = occupied.filter((p) => !p!.revealed);
    expect(revealed).toHaveLength(2);
    expect(revealed.every((p) => p!.actualType === 'k')).toBe(true);
    expect(hidden).toHaveLength(30);
    expect(hidden.every((p) => p!.actualType === null)).toBe(true);
  });

  it('preserves flip reveal, captured hidden piece identity, and lastMove metadata', () => {
    const game = new BanqiGame(createSeededRng(42), 'asian-rules');

    // Play a flip move (red pawn e3->e4) and a black flip move (e6->e5), then red pawn captures black pawn (e4->e5)
    const redFlip = game.moveUcci('e3e4');
    expect(redFlip.wasHiddenMove).toBe(true);
    expect(redFlip.revealedType).not.toBeNull();

    const flipPayload = buildLastMovePayload(redFlip.ucci, redFlip.captured?.actualType, {
      flipped: redFlip.wasHiddenMove,
      revealedType: redFlip.revealedType,
      capturedWasHidden: redFlip.captured?.wasHidden,
      capturedActualType: redFlip.captured?.actualType,
    });
    assertNoUndefinedKeys(flipPayload);
    expect(flipPayload.flipped).toBe(true);
    expect(flipPayload.revealedType).toBe(redFlip.revealedType);
    expect('captured' in flipPayload).toBe(false);
    expect('capturedWasHidden' in flipPayload).toBe(false);

    // Find a direct capture of a hidden piece by advancing a legal game path
    let captureFound = false;
    let sim = new BanqiGame(createSeededRng(99), 'asian-rules');
    let lastRec = null;
    for (let ply = 0; ply < 40; ply++) {
      const legal = sim.legalMoves();
      const capHiddenMove = legal.find((m) => {
        const target = sim.getPublicView().board[m.to.rank * 9 + m.to.file];
        return target !== undefined && target !== null && !target.revealed;
      });
      const chosen = capHiddenMove ?? legal[0]!;
      const rec = sim.move(chosen);
      if (rec.captured && rec.captured.wasHidden) {
        lastRec = rec;
        captureFound = true;
        break;
      }
    }
    expect(captureFound).toBe(true);
    expect(lastRec?.captured?.wasHidden).toBe(true);

    const capPayload = buildLastMovePayload(lastRec!.ucci, lastRec!.captured!.actualType, {
      flipped: lastRec!.wasHiddenMove,
      revealedType: lastRec!.revealedType,
      capturedWasHidden: lastRec!.captured!.wasHidden,
      capturedActualType: lastRec!.captured!.actualType,
    });
    assertNoUndefinedKeys(capPayload);
    expect(capPayload.capturedWasHidden).toBe(true);
    expect(capPayload.capturedActualType).toBe(lastRec!.captured!.actualType);

    // Round-trip after capture and verify public tray reveals captured piece identity
    const json = serializeBanqiGame(sim);
    const bytes = new TextEncoder().encode(json).length;
    expect(bytes).toBeLessThan(10_000);
    const restored = deserializeBanqiGame(json);
    const trays = computeCapturedFromBanqi(restored);
    const allCaps = [...trays.byRed, ...trays.byBlack];
    expect(allCaps.some((c) => c.wasHidden && c.type === lastRec!.captured!.actualType)).toBe(true);

    // Moved piece remains revealed after deserialize
    const movedSquareIdx = lastRec!.move.to.rank * 9 + lastRec!.move.to.file;
    const movedPub = restored.getPublicView().board[movedSquareIdx];
    expect(movedPub?.revealed).toBe(true);
    expect(movedPub?.actualType).not.toBeNull();
  });

  it('strips undefined fields recursively via sanitizeForFirestore', () => {
    const dirty = {
      a: 1,
      b: undefined,
      c: null,
      d: { ok: 'yes', drop: undefined },
      e: [{ keep: true, nope: undefined }],
    };
    const clean = sanitizeForFirestore(dirty);
    assertNoUndefinedKeys(clean);
    expect(clean).toEqual({
      a: 1,
      c: null,
      d: { ok: 'yes' },
      e: [{ keep: true }],
    });
  });

  it('computes Banqi rematch with side swap, round increment, and freshly shuffled board', () => {
    const init1 = createInitialBanqiMatchBoard(createSeededRng(101));
    const room = makeBaseRoom('banqi');
    const match = makeBaseMatch(init1.board, 'banqi');

    const { nextMatch, nextRoomPatch } = computeRematchState(
      match,
      room,
      'ignored-for-banqi',
      5_000,
    );
    assertNoUndefinedKeys(nextMatch);
    assertNoUndefinedKeys(nextRoomPatch);

    expect(nextMatch.gameMode).toBe('banqi');
    expect(nextRoomPatch.gameMode).toBe('banqi');
    expect(nextMatch.round).toBe(2);
    expect(nextRoomPatch.round).toBe(2);
    expect(nextMatch.ply).toBe(0);
    expect(nextMatch.currentTurn).toBe('red');
    expect(nextMatch.redUid).toBe('guest-uid');
    expect(nextMatch.blackUid).toBe('host-uid');
    expect(nextRoomPatch.hostColor).toBe('black');
    expect(nextMatch.lastMove).toBeNull();
    expect(nextMatch.result).toEqual({ status: 'playing' });

    const restored = deserializeBanqiGame(nextMatch.board);
    const pub = restored.getPublicView();
    const occupied = pub.board.filter((p) => p !== null);
    expect(occupied).toHaveLength(32);
    expect(occupied.filter((p) => p!.revealed)).toHaveLength(2);
    expect(occupied.filter((p) => !p!.revealed)).toHaveLength(30);

    // Ensure two fresh rematch boards are shuffled independently
    const rematch2 = computeRematchState(match, room, '', 6_000);
    expect(rematch2.nextMatch.board).not.toBe(nextMatch.board);
  });

  it('keeps backward compatibility when gameMode is omitted on legacy docs', () => {
    expect(resolveOnlineGameMode(undefined)).toBe('xiangqi');
    expect(resolveOnlineGameMode(null)).toBe('xiangqi');
    expect(resolveOnlineGameMode('xiangqi')).toBe('xiangqi');
    expect(resolveOnlineGameMode('banqi')).toBe('banqi');

    const legacyRoom = makeBaseRoom(undefined);
    const legacyMatch = makeBaseMatch(START_FEN, undefined);
    const { nextMatch } = computeRematchState(legacyMatch, legacyRoom, 'hash-start', 9_000);
    expect(nextMatch.gameMode).toBe('xiangqi');
    expect(nextMatch.board).toBe(START_FEN);
  });

  it('formats Banqi termination reasons clearly in Vietnamese', () => {
    expect(formatMatchResultReason('sixty-move')).toContain('60 nước');
    expect(formatMatchResultReason('repetition')).toContain('lặp nước');
    expect(formatMatchResultReason('perpetual-check')).toContain('chiếu dai');
  });

  it('rejects corrupted Banqi JSON snapshots cleanly', () => {
    expect(() => deserializeBanqiGame('{bad json')).toThrow();
    expect(() => deserializeBanqiGame('{"v":2,"p":[]}')).toThrow();
  });
});
