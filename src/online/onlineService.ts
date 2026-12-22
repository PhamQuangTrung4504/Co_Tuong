import {
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  type Unsubscribe,
} from 'firebase/firestore';
import type { Move } from '../rules/types';
import { START_FEN } from '../rules/xiangqi/board';
import { XiangqiGame } from '../rules/xiangqi/game';
import type { XiangqiMoveRecord } from '../rules/xiangqi/rules';
import { ensureAnonymousAuth, getOnlineDb } from './firebase';
import {
  buildLastMovePayload,
  generateRoomCode,
  mapXiangqiStatusToMatchResult,
  normalizeRoomCode,
  onlineColorToRuleColor,
  type MatchDoc,
  type OnlineColor,
  type OnlineTimeControl,
  type RoomDoc,
} from './types';

export type OnlineErrorCode =
  | 'INVALID_ROOM_CODE'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'NOT_PARTICIPANT'
  | 'NOT_YOUR_TURN'
  | 'ILLEGAL_MOVE'
  | 'MATCH_ENDED'
  | 'STALE_PLY'
  | 'PERMISSION_DENIED'
  | 'NETWORK'
  | 'UNKNOWN';

export class OnlineError extends Error {
  readonly code: OnlineErrorCode;

  constructor(code: OnlineErrorCode, message: string) {
    super(message);
    this.name = 'OnlineError';
    this.code = code;
  }
}

export function formatOnlineError(err: unknown): string {
  if (err instanceof OnlineError) return err.message;
  const raw = err as { code?: string; message?: string } | null;
  const code = typeof raw?.code === 'string' ? raw.code : '';
  const msg = typeof raw?.message === 'string' ? raw.message : '';

  if (code === 'unavailable' || /offline|network|failed to fetch/i.test(msg)) {
    return 'Mất kết nối tới máy chủ Firebase. Vui lòng kiểm tra mạng và thử lại.';
  }
  if (code === 'permission-denied') {
    return 'Không có quyền thực hiện thao tác này. Vui lòng kiểm tra lại phòng đấu hoặc đăng nhập ẩn danh.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Không thể xác thực ẩn danh do lỗi mạng.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Anonymous Authentication chưa được bật trên Firebase Console.';
  }
  if (code === 'not-found') {
    return 'Phòng đấu hoặc ván cờ không còn tồn tại.';
  }
  if (code === 'aborted') {
    return 'Xung đột cập nhật đồng thời. Vui lòng thử lại.';
  }
  return msg || 'Đã xảy ra lỗi khi kết nối chế độ Online.';
}

const ROOM_TTL_MS = 2 * 60 * 60 * 1000;

export async function createRoom(opts: {
  hostColor: OnlineColor;
  timeControl: OnlineTimeControl;
  displayName: string;
}): Promise<{ roomId: string; uid: string; displayName: string; room: RoomDoc }> {
  const { uid, displayName } = await ensureAnonymousAuth(opts.displayName);
  const db = getOnlineDb();

  for (let attempt = 0; attempt < 5; attempt++) {
    const roomId = generateRoomCode(6);
    const roomRef = doc(db, 'rooms', roomId);
    const now = Date.now();
    const roomData: RoomDoc = {
      hostUid: uid,
      guestUid: null,
      status: 'waiting',
      hostColor: opts.hostColor,
      timeControl: {
        initialMs: Math.max(0, Math.floor(opts.timeControl.initialMs)),
        incrementMs: Math.max(0, Math.floor(opts.timeControl.incrementMs)),
      },
      createdAt: now,
      expiresAt: now + ROOM_TTL_MS,
    };

    const created = await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (snap.exists()) return false;
      tx.set(roomRef, roomData);
      return true;
    });

    if (created) {
      return { roomId, uid, displayName, room: roomData };
    }
  }

  throw new OnlineError('UNKNOWN', 'Không thể tạo mã phòng mới. Vui lòng thử lại.');
}

export async function joinRoom(
  rawRoomId: string,
  requestedDisplayName: string,
): Promise<{
  roomId: string;
  uid: string;
  displayName: string;
  room: RoomDoc;
  match: MatchDoc | null;
  role: 'host' | 'guest';
}> {
  const roomId = normalizeRoomCode(rawRoomId);
  if (roomId.length < 4) {
    throw new OnlineError(
      'INVALID_ROOM_CODE',
      'Mã phòng không hợp lệ. Vui lòng nhập mã gồm 6 ký tự.',
    );
  }

  const { uid, displayName } = await ensureAnonymousAuth(requestedDisplayName);
  const db = getOnlineDb();
  const roomRef = doc(db, 'rooms', roomId);
  const matchRef = doc(db, 'matches', roomId);

  const outcome = await runTransaction(db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    if (!roomSnap.exists()) {
      throw new OnlineError('ROOM_NOT_FOUND', `Không tìm thấy phòng "${roomId}".`);
    }

    const room = roomSnap.data() as RoomDoc;

    // Reconnect existing host
    if (room.hostUid === uid) {
      const matchSnap = room.status !== 'waiting' ? await tx.get(matchRef) : null;
      return {
        room,
        match: matchSnap?.exists() ? (matchSnap.data() as MatchDoc) : null,
        role: 'host' as const,
      };
    }

    // Reconnect existing guest
    if (room.guestUid === uid) {
      const matchSnap = await tx.get(matchRef);
      return {
        room,
        match: matchSnap.exists() ? (matchSnap.data() as MatchDoc) : null,
        role: 'guest' as const,
      };
    }

    if (room.status !== 'waiting' || room.guestUid !== null) {
      throw new OnlineError(
        'ROOM_FULL',
        `Phòng "${roomId}" đã đủ 2 người chơi hoặc đã kết thúc.`,
      );
    }

    const now = Date.now();
    const initialGame = new XiangqiGame(START_FEN);
    const redUid = room.hostColor === 'red' ? room.hostUid : uid;
    const blackUid = room.hostColor === 'red' ? uid : room.hostUid;

    const updatedRoom: RoomDoc = {
      ...room,
      guestUid: uid,
      status: 'playing',
    };

    const initialMatch: MatchDoc = {
      hostUid: room.hostUid,
      guestUid: uid,
      redUid,
      blackUid,
      board: initialGame.fen,
      currentTurn: 'red',
      ply: 0,
      lastMove: null,
      positionHash: initialGame.zobrist.toString(16),
      clock: {
        redRemainingMs: room.timeControl.initialMs,
        blackRemainingMs: room.timeControl.initialMs,
        turnStartedAt: now,
      },
      drawOfferBy: null,
      result: { status: 'playing' },
      updatedAt: now,
    };

    tx.update(roomRef, {
      guestUid: uid,
      status: 'playing',
    });
    tx.set(matchRef, initialMatch);

    return {
      room: updatedRoom,
      match: initialMatch,
      role: 'guest' as const,
    };
  });

  return {
    roomId,
    uid,
    displayName,
    room: outcome.room,
    match: outcome.match,
    role: outcome.role,
  };
}

export async function reconnectRoom(
  rawRoomId: string,
): Promise<{
  roomId: string;
  uid: string;
  displayName: string;
  room: RoomDoc;
  match: MatchDoc | null;
} | null> {
  const roomId = normalizeRoomCode(rawRoomId);
  if (roomId.length < 4) return null;

  const { uid, displayName } = await ensureAnonymousAuth();
  const db = getOnlineDb();
  const roomSnap = await getDoc(doc(db, 'rooms', roomId));
  if (!roomSnap.exists()) return null;

  const room = roomSnap.data() as RoomDoc;
  if (room.hostUid !== uid && room.guestUid !== uid) {
    return null;
  }

  let match: MatchDoc | null = null;
  if (room.status !== 'waiting') {
    const matchSnap = await getDoc(doc(db, 'matches', roomId));
    if (matchSnap.exists()) {
      match = matchSnap.data() as MatchDoc;
    }
  }

  return { roomId, uid, displayName, room, match };
}

export async function fetchMatchOnce(roomId: string): Promise<MatchDoc | null> {
  const db = getOnlineDb();
  const snap = await getDoc(doc(db, 'matches', roomId));
  return snap.exists() ? (snap.data() as MatchDoc) : null;
}

export async function submitOnlineMove(
  roomId: string,
  uid: string,
  expectedPly: number,
  move: Move,
  timeControl: OnlineTimeControl,
): Promise<{ match: MatchDoc; record: XiangqiMoveRecord | null; timedOut: boolean }> {
  const db = getOnlineDb();
  const matchRef = doc(db, 'matches', roomId);
  const roomRef = doc(db, 'rooms', roomId);

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(matchRef);
    if (!snap.exists()) {
      throw new OnlineError('ROOM_NOT_FOUND', 'Không tìm thấy ván đấu.');
    }

    const current = snap.data() as MatchDoc;
    if (current.result.status !== 'playing') {
      throw new OnlineError('MATCH_ENDED', 'Ván đấu đã kết thúc.');
    }

    if (current.ply !== expectedPly) {
      throw new OnlineError('STALE_PLY', 'Trạng thái bàn cờ đã cập nhật. Vui lòng thử lại.');
    }

    const expectedUid = current.currentTurn === 'red' ? current.redUid : current.blackUid;
    if (expectedUid !== uid) {
      throw new OnlineError('NOT_YOUR_TURN', 'Chưa đến lượt đi của bạn.');
    }

    const game = new XiangqiGame(current.board);
    const ruleTurn = onlineColorToRuleColor(current.currentTurn);
    if (game.turn !== ruleTurn || !game.isLegal(move)) {
      throw new OnlineError('ILLEGAL_MOVE', 'Nước đi không hợp lệ.');
    }

    const now = Date.now();
    let redRemainingMs = current.clock.redRemainingMs;
    let blackRemainingMs = current.clock.blackRemainingMs;

    if (timeControl.initialMs > 0) {
      const elapsed = Math.max(0, now - current.clock.turnStartedAt);
      if (current.currentTurn === 'red') {
        redRemainingMs = redRemainingMs - elapsed;
        if (redRemainingMs <= 0) {
          const timeoutMatch: MatchDoc = {
            ...current,
            clock: {
              redRemainingMs: 0,
              blackRemainingMs,
              turnStartedAt: now,
            },
            drawOfferBy: null,
            result: { status: 'black_win', reason: 'timeout-total' },
            updatedAt: now,
          };
          tx.update(matchRef, {
            clock: timeoutMatch.clock,
            drawOfferBy: null,
            result: timeoutMatch.result,
            updatedAt: now,
          });
          tx.update(roomRef, { status: 'finished' });
          return { match: timeoutMatch, record: null, timedOut: true };
        }
        redRemainingMs += Math.max(0, timeControl.incrementMs);
      } else {
        blackRemainingMs = blackRemainingMs - elapsed;
        if (blackRemainingMs <= 0) {
          const timeoutMatch: MatchDoc = {
            ...current,
            clock: {
              redRemainingMs,
              blackRemainingMs: 0,
              turnStartedAt: now,
            },
            drawOfferBy: null,
            result: { status: 'red_win', reason: 'timeout-total' },
            updatedAt: now,
          };
          tx.update(matchRef, {
            clock: timeoutMatch.clock,
            drawOfferBy: null,
            result: timeoutMatch.result,
            updatedAt: now,
          });
          tx.update(roomRef, { status: 'finished' });
          return { match: timeoutMatch, record: null, timedOut: true };
        }
        blackRemainingMs += Math.max(0, timeControl.incrementMs);
      }
    }

    const record = game.move(move);
    const status = game.status();
    const result = mapXiangqiStatusToMatchResult(status);
    const nextTurn: OnlineColor = current.currentTurn === 'red' ? 'black' : 'red';
    const lastMove = buildLastMovePayload(record.ucci, record.captured?.type);
    const clock = {
      redRemainingMs: Math.max(0, Math.floor(redRemainingMs)),
      blackRemainingMs: Math.max(0, Math.floor(blackRemainingMs)),
      turnStartedAt: now,
    };

    const nextMatch: MatchDoc = {
      ...current,
      board: record.fenAfter,
      currentTurn: nextTurn,
      ply: current.ply + 1,
      lastMove,
      positionHash: record.zobristAfter.toString(16),
      clock,
      drawOfferBy: null,
      result,
      updatedAt: now,
    };

    tx.update(matchRef, {
      board: nextMatch.board,
      currentTurn: nextMatch.currentTurn,
      ply: nextMatch.ply,
      lastMove: nextMatch.lastMove,
      positionHash: nextMatch.positionHash,
      clock: nextMatch.clock,
      drawOfferBy: null,
      result: nextMatch.result,
      updatedAt: nextMatch.updatedAt,
    });

    if (result.status !== 'playing') {
      tx.update(roomRef, { status: 'finished' });
    }

    return { match: nextMatch, record, timedOut: false };
  });
}

export async function resignOnlineMatch(roomId: string, uid: string): Promise<void> {
  const db = getOnlineDb();
  const matchRef = doc(db, 'matches', roomId);
  const roomRef = doc(db, 'rooms', roomId);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(matchRef);
    if (!snap.exists()) return;
    const current = snap.data() as MatchDoc;
    if (current.result.status !== 'playing') return;

    const winnerStatus =
      current.redUid === uid
        ? 'black_win'
        : current.blackUid === uid
          ? 'red_win'
          : null;
    if (!winnerStatus) {
      throw new OnlineError('NOT_PARTICIPANT', 'Bạn không phải người chơi trong phòng này.');
    }

    const now = Date.now();
    tx.update(matchRef, {
      drawOfferBy: null,
      result: { status: winnerStatus, reason: 'resign' },
      updatedAt: now,
    });
    tx.update(roomRef, { status: 'finished' });
  });
}

export async function offerOnlineDraw(roomId: string, uid: string): Promise<void> {
  const db = getOnlineDb();
  const matchRef = doc(db, 'matches', roomId);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(matchRef);
    if (!snap.exists()) return;
    const current = snap.data() as MatchDoc;
    if (current.result.status !== 'playing') return;
    if (current.redUid !== uid && current.blackUid !== uid) {
      throw new OnlineError('NOT_PARTICIPANT', 'Bạn không phải người chơi trong phòng này.');
    }

    tx.update(matchRef, {
      drawOfferBy: uid,
      updatedAt: Date.now(),
    });
  });
}

export async function respondOnlineDraw(
  roomId: string,
  uid: string,
  accept: boolean,
): Promise<void> {
  const db = getOnlineDb();
  const matchRef = doc(db, 'matches', roomId);
  const roomRef = doc(db, 'rooms', roomId);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(matchRef);
    if (!snap.exists()) return;
    const current = snap.data() as MatchDoc;
    if (current.result.status !== 'playing') return;
    if (!current.drawOfferBy || current.drawOfferBy === uid) return;

    const now = Date.now();
    if (accept) {
      tx.update(matchRef, {
        drawOfferBy: null,
        result: { status: 'draw', reason: 'agreed-draw' },
        updatedAt: now,
      });
      tx.update(roomRef, { status: 'finished' });
    } else {
      tx.update(matchRef, {
        drawOfferBy: null,
        updatedAt: now,
      });
    }
  });
}

export async function claimOnlineTimeout(
  roomId: string,
  timeControl: OnlineTimeControl,
): Promise<void> {
  if (timeControl.initialMs <= 0) return;
  const db = getOnlineDb();
  const matchRef = doc(db, 'matches', roomId);
  const roomRef = doc(db, 'rooms', roomId);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(matchRef);
    if (!snap.exists()) return;
    const current = snap.data() as MatchDoc;
    if (current.result.status !== 'playing') return;

    const now = Date.now();
    const elapsed = Math.max(0, now - current.clock.turnStartedAt);
    const activeRemaining =
      current.currentTurn === 'red'
        ? current.clock.redRemainingMs - elapsed
        : current.clock.blackRemainingMs - elapsed;

    if (activeRemaining > 0) return;

    const nextClock =
      current.currentTurn === 'red'
        ? { ...current.clock, redRemainingMs: 0, turnStartedAt: now }
        : { ...current.clock, blackRemainingMs: 0, turnStartedAt: now };

    const resultStatus = current.currentTurn === 'red' ? 'black_win' : 'red_win';
    tx.update(matchRef, {
      clock: nextClock,
      drawOfferBy: null,
      result: { status: resultStatus, reason: 'timeout-total' },
      updatedAt: now,
    });
    tx.update(roomRef, { status: 'finished' });
  });
}

export async function cleanupRoom(roomId: string, uid: string): Promise<void> {
  const db = getOnlineDb();
  const roomRef = doc(db, 'rooms', roomId);
  const matchRef = doc(db, 'matches', roomId);

  try {
    const roomSnap = await getDoc(roomRef);
    if (!roomSnap.exists()) return;
    const room = roomSnap.data() as RoomDoc;

    if (room.hostUid !== uid && room.guestUid !== uid) return;

    if (room.status === 'waiting' && room.hostUid === uid) {
      await deleteDoc(roomRef);
      return;
    }

    if (room.status === 'finished') {
      await Promise.allSettled([deleteDoc(matchRef), deleteDoc(roomRef)]);
    }
  } catch {
    // Cleanup is best-effort; ignore missing/permission race after peer deleted it
  }
}

export function subscribeRoom(
  roomId: string,
  onData: (room: RoomDoc | null) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const db = getOnlineDb();
  return onSnapshot(
    doc(db, 'rooms', roomId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as RoomDoc) : null);
    },
    (err) => {
      onError(err);
    },
  );
}

export function subscribeMatch(
  roomId: string,
  onData: (match: MatchDoc | null) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const db = getOnlineDb();
  return onSnapshot(
    doc(db, 'matches', roomId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as MatchDoc) : null);
    },
    (err) => {
      onError(err);
    },
  );
}
