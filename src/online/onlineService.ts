import {
  arrayUnion,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { BanqiMoveRecord } from '../rules/banqi/types';
import type { Move } from '../rules/types';
import { START_FEN } from '../rules/xiangqi/board';
import { XiangqiGame } from '../rules/xiangqi/game';
import type { XiangqiMoveRecord } from '../rules/xiangqi/rules';
import {
  computeBanqiPositionHash,
  createInitialBanqiMatchBoard,
  deserializeBanqiGame,
  sanitizeForFirestore,
  serializeBanqiGame,
} from './banqiCodec';
import {
  ensureAnonymousAuth,
  firebaseConfig,
  getCachedIdToken,
  getOnlineDb,
} from './firebase';
import {
  appendChatMessage,
  buildFirestoreRestPatchBody,
  buildLastMovePayload,
  CHAT_MAX_MESSAGES,
  computeRematchState,
  generateRoomCode,
  isRoomJoinable,
  mapXiangqiStatusToMatchResult,
  normalizeRoomCode,
  onlineColorToRuleColor,
  REMATCH_TIMEOUT_MS,
  resolveOnlineGameMode,
  STALE_SEEN_MS,
  type ChatDoc,
  type ChatMessage,
  type MatchDoc,
  type OnlineColor,
  type OnlineGameMode,
  type OnlineTimeControl,
  type RoomDoc,
  type RoomStatus,
} from './types';

export type OnlineErrorCode =
  | 'INVALID_ROOM_CODE'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'ROOM_CLOSED'
  | 'ROOM_KICKED'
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
  gameMode?: OnlineGameMode;
}): Promise<{ roomId: string; uid: string; displayName: string; room: RoomDoc }> {
  const { uid, displayName } = await ensureAnonymousAuth(opts.displayName);
  const db = getOnlineDb();
  const gameMode = resolveOnlineGameMode(opts.gameMode);

  for (let attempt = 0; attempt < 5; attempt++) {
    const roomId = generateRoomCode(6);
    const roomRef = doc(db, 'rooms', roomId);
    const now = Date.now();
    const roomData: RoomDoc = sanitizeForFirestore({
      hostUid: uid,
      guestUid: null,
      status: 'waiting',
      gameMode,
      hostColor: opts.hostColor,
      timeControl: {
        initialMs: Math.max(0, Math.floor(opts.timeControl.initialMs)),
        incrementMs: Math.max(0, Math.floor(opts.timeControl.incrementMs)),
      },
      createdAt: now,
      expiresAt: now + ROOM_TTL_MS,
      hostLastSeenAt: now,
      guestLastSeenAt: null,
      hostHiddenAt: null,
      guestHiddenAt: null,
      guestLeftAt: null,
      kickedUids: [],
      closedReason: null,
      round: 1,
      rematchRequestedBy: null,
      rematchExpiresAt: null,
    });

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
  const chatRef = doc(db, 'chats', roomId);

  const outcome = await runTransaction(db, async (tx) => {
    const roomSnap = await tx.get(roomRef);
    if (!roomSnap.exists()) {
      throw new OnlineError('ROOM_NOT_FOUND', `Không tìm thấy phòng "${roomId}".`);
    }

    const room = roomSnap.data() as RoomDoc;
    const now = Date.now();
    const joinCheck = isRoomJoinable(room, uid, now);
    if (!joinCheck.ok) {
      const errCode: OnlineErrorCode =
        joinCheck.code === 'kicked'
          ? 'ROOM_KICKED'
          : joinCheck.code === 'full'
            ? 'ROOM_FULL'
            : 'ROOM_CLOSED';
      throw new OnlineError(errCode, joinCheck.message);
    }

    // Reconnect existing host
    if (room.hostUid === uid) {
      const matchSnap = room.status !== 'waiting' ? await tx.get(matchRef) : null;
      tx.update(roomRef, {
        hostLastSeenAt: now,
        hostHiddenAt: null,
      });
      return {
        room: { ...room, hostLastSeenAt: now, hostHiddenAt: null },
        match: matchSnap?.exists() ? (matchSnap.data() as MatchDoc) : null,
        role: 'host' as const,
      };
    }

    // Reconnect existing guest
    if (room.guestUid === uid) {
      const matchSnap = await tx.get(matchRef);
      tx.update(roomRef, {
        guestLastSeenAt: now,
        guestHiddenAt: null,
        guestLeftAt: null,
      });
      return {
        room: { ...room, guestLastSeenAt: now, guestHiddenAt: null, guestLeftAt: null },
        match: matchSnap.exists() ? (matchSnap.data() as MatchDoc) : null,
        role: 'guest' as const,
      };
    }

    const gameMode = resolveOnlineGameMode(room.gameMode);
    let initialBoard: string;
    let initialPositionHash: string;
    if (gameMode === 'banqi') {
      const fresh = createInitialBanqiMatchBoard();
      initialBoard = fresh.board;
      initialPositionHash = fresh.positionHash;
    } else {
      const initialGame = new XiangqiGame(START_FEN);
      initialBoard = initialGame.fen;
      initialPositionHash = initialGame.zobrist.toString(16);
    }

    const redUid = room.hostColor === 'red' ? room.hostUid : uid;
    const blackUid = room.hostColor === 'red' ? uid : room.hostUid;

    const updatedRoom: RoomDoc = {
      ...room,
      gameMode,
      guestUid: uid,
      status: 'playing',
      guestLastSeenAt: now,
      guestHiddenAt: null,
      guestLeftAt: null,
    };

    const initialMatch: MatchDoc = sanitizeForFirestore({
      hostUid: room.hostUid,
      guestUid: uid,
      redUid,
      blackUid,
      gameMode,
      board: initialBoard,
      currentTurn: 'red',
      ply: 0,
      lastMove: null,
      positionHash: initialPositionHash,
      clock: {
        redRemainingMs: room.timeControl.initialMs,
        blackRemainingMs: room.timeControl.initialMs,
        turnStartedAt: now,
      },
      drawOfferBy: null,
      result: { status: 'playing' },
      updatedAt: now,
      round: typeof room.round === 'number' ? room.round : 1,
    });

    const initialChat: ChatDoc = {
      hostUid: room.hostUid,
      guestUid: uid,
      messages: [],
    };

    tx.update(roomRef, {
      guestUid: uid,
      status: 'playing',
      guestLastSeenAt: now,
      guestHiddenAt: null,
      guestLeftAt: null,
    });
    tx.set(matchRef, initialMatch);
    tx.set(chatRef, initialChat);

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
  blockedReason?: string;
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

  const now = Date.now();
  if (room.status === 'closed' || room.status === 'finished') {
    return null;
  }
  const kicked = Array.isArray(room.kickedUids) ? room.kickedUids : [];
  if (kicked.includes(uid)) {
    return null;
  }
  const hostLastSeen =
    typeof room.hostLastSeenAt === 'number' ? room.hostLastSeenAt : room.createdAt;
  if (room.hostUid !== uid && now - hostLastSeen > STALE_SEEN_MS) {
    return null;
  }

  let match: MatchDoc | null = null;
  if (room.status === 'playing') {
    const matchSnap = await getDoc(doc(db, 'matches', roomId));
    if (matchSnap.exists()) {
      match = matchSnap.data() as MatchDoc;
    }
  }

  // Refresh own presence immediately on reconnect
  const isHost = room.hostUid === uid;
  void sendPresenceHeartbeat(roomId, isHost).catch(() => undefined);

  return { roomId, uid, displayName, room, match };
}

export async function sendPresenceHeartbeat(roomId: string, isHost: boolean): Promise<void> {
  const db = getOnlineDb();
  const now = Date.now();
  const patch = isHost
    ? { hostLastSeenAt: now, hostHiddenAt: null }
    : { guestLastSeenAt: now, guestHiddenAt: null, guestLeftAt: null };
  await updateDoc(doc(db, 'rooms', roomId), patch);
}

export async function setPresenceVisibility(
  roomId: string,
  isHost: boolean,
  hidden: boolean,
): Promise<void> {
  const db = getOnlineDb();
  const now = Date.now();
  const patch = isHost
    ? hidden
      ? { hostHiddenAt: now }
      : { hostHiddenAt: null, hostLastSeenAt: now }
    : hidden
      ? { guestHiddenAt: now }
      : { guestHiddenAt: null, guestLeftAt: null, guestLastSeenAt: now };
  await updateDoc(doc(db, 'rooms', roomId), patch);
}

/**
 * Best-effort soft keepalive REST PATCH triggered on `pagehide` / `beforeunload`.
 * NEVER writes `status: "closed"` because `pagehide` also fires on F5 reload
 * and iOS/Zalo WebView app switching.
 */
export function sendPageHideKeepalive(roomId: string, isHost: boolean): void {
  const token = getCachedIdToken();
  if (!token || typeof fetch !== 'function') return;

  const now = Date.now();
  const fields: Record<string, string | number | null> = isHost
    ? { hostHiddenAt: now }
    : { guestHiddenAt: now };

  const maskParams = Object.keys(fields)
    .map((key) => `updateMask.fieldPaths=${encodeURIComponent(key)}`)
    .join('&');
  const url = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents/rooms/${encodeURIComponent(roomId)}?${maskParams}`;
  const body = JSON.stringify(buildFirestoreRestPatchBody(fields));

  try {
    void fetch(url, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Best-effort only during tab teardown
  }
}

/**
 * Best-effort keepalive REST DELETE triggered on `pagehide` when a match is already finished.
 */
export function sendFinishedCleanupKeepalive(roomId: string): void {
  const token = getCachedIdToken();
  if (!token || typeof fetch !== 'function') return;

  const base = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/(default)/documents`;
  const headers = { Authorization: `Bearer ${token}` };

  for (const col of ['matches', 'chats', 'rooms']) {
    try {
      void fetch(`${base}/${col}/${encodeURIComponent(roomId)}`, {
        method: 'DELETE',
        headers,
        keepalive: true,
      }).catch(() => undefined);
    } catch {
      // Best-effort only
    }
  }
}

/**
 * Fault-tolerant cleanup for finished room documents (`matches`, `chats`, `rooms`).
 * Wraps each delete independently so peer-first deletion never triggers a UI error.
 */
export async function cleanupFinishedRoomData(roomId: string): Promise<void> {
  const db = getOnlineDb();
  for (const col of ['matches', 'chats', 'rooms'] as const) {
    try {
      await deleteDoc(doc(db, col, roomId));
    } catch {
      // Ignore already-deleted or permission race if opponent cleaned up first
    }
  }
}

export async function requestRematch(roomId: string, uid: string): Promise<void> {
  const db = getOnlineDb();
  const roomRef = doc(db, 'rooms', roomId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) {
      throw new OnlineError('ROOM_NOT_FOUND', 'Phòng đấu đã được dọn dẹp.');
    }
    const room = snap.data() as RoomDoc;
    if (room.status !== 'finished') {
      throw new OnlineError('UNKNOWN', 'Chưa thể yêu cầu tái đấu ở trạng thái hiện tại.');
    }
    const now = Date.now();
    const expiresAt =
      typeof room.rematchExpiresAt === 'number' && room.rematchExpiresAt > now
        ? room.rematchExpiresAt
        : now + REMATCH_TIMEOUT_MS;
    tx.update(roomRef, {
      rematchRequestedBy: uid,
      rematchExpiresAt: expiresAt,
    });
  });
}

export async function cancelRematchRequest(roomId: string, uid: string): Promise<void> {
  const db = getOnlineDb();
  const roomRef = doc(db, 'rooms', roomId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.rematchRequestedBy === uid) {
      tx.update(roomRef, { rematchRequestedBy: null });
    }
  });
}

export async function acceptRematch(roomId: string, uid: string): Promise<MatchDoc> {
  const db = getOnlineDb();
  const roomRef = doc(db, 'rooms', roomId);
  const matchRef = doc(db, 'matches', roomId);
  const chatRef = doc(db, 'chats', roomId);

  return runTransaction(db, async (tx) => {
    const [roomSnap, matchSnap] = await Promise.all([tx.get(roomRef), tx.get(matchRef)]);
    if (!roomSnap.exists() || !matchSnap.exists()) {
      throw new OnlineError('ROOM_NOT_FOUND', 'Phòng đấu đã được dọn dẹp.');
    }
    const room = roomSnap.data() as RoomDoc;
    const match = matchSnap.data() as MatchDoc;
    if (room.status !== 'finished' || match.result.status === 'playing') {
      throw new OnlineError('UNKNOWN', 'Không thể bắt đầu ván tái đấu.');
    }
    if (!room.rematchRequestedBy || room.rematchRequestedBy === uid) {
      throw new OnlineError('UNKNOWN', 'Yêu cầu tái đấu không còn hiệu lực.');
    }
    if (room.hostUid !== uid && room.guestUid !== uid) {
      throw new OnlineError('NOT_PARTICIPANT', 'Bạn không phải người chơi trong phòng này.');
    }

    const now = Date.now();
    const gameMode = resolveOnlineGameMode(match.gameMode ?? room.gameMode);
    let nextPositionHash: string;
    let nextBoardOverride: string | undefined;
    if (gameMode === 'banqi') {
      const fresh = createInitialBanqiMatchBoard();
      nextPositionHash = fresh.positionHash;
      nextBoardOverride = fresh.board;
    } else {
      const initialGame = new XiangqiGame();
      nextPositionHash = initialGame.zobrist.toString(16);
      nextBoardOverride = undefined;
    }
    const { nextMatch, nextRoomPatch } = computeRematchState(
      match,
      room,
      nextPositionHash,
      now,
      nextBoardOverride,
    );

    tx.set(matchRef, sanitizeForFirestore(nextMatch));
    tx.update(roomRef, sanitizeForFirestore(nextRoomPatch));
    tx.set(chatRef, {
      hostUid: room.hostUid,
      guestUid: match.guestUid,
      messages: [],
    });

    return nextMatch;
  });
}

export async function leaveRoomAsHost(roomId: string): Promise<void> {
  const db = getOnlineDb();
  const batch = writeBatch(db);
  batch.update(doc(db, 'rooms', roomId), {
    status: 'closed',
    closedReason: 'host_left',
    hostHiddenAt: Date.now(),
  });
  batch.delete(doc(db, 'matches', roomId));
  batch.delete(doc(db, 'chats', roomId));
  try {
    await batch.commit();
  } catch {
    // Fallback if match/chat already deleted
    await updateDoc(doc(db, 'rooms', roomId), {
      status: 'closed',
      closedReason: 'host_left',
    }).catch(() => undefined);
  }
}

export async function leaveRoomAsGuest(
  roomId: string,
  roomStatus: RoomStatus,
  hostColor: OnlineColor,
): Promise<void> {
  const db = getOnlineDb();
  const roomRef = doc(db, 'rooms', roomId);

  if (roomStatus === 'waiting') {
    await updateDoc(roomRef, {
      guestUid: null,
      guestLastSeenAt: null,
      guestHiddenAt: null,
      guestLeftAt: null,
    }).catch(() => undefined);
    return;
  }

  if (roomStatus === 'playing') {
    const matchRef = doc(db, 'matches', roomId);
    const winnerStatus = hostColor === 'red' ? 'red_win' : 'black_win';
    await runTransaction(db, async (tx) => {
      const matchSnap = await tx.get(matchRef);
      const now = Date.now();
      if (matchSnap.exists()) {
        const match = matchSnap.data() as MatchDoc;
        if (match.result.status === 'playing') {
          tx.update(matchRef, {
            drawOfferBy: null,
            result: { status: winnerStatus, reason: 'opponent_left' },
            updatedAt: now,
          });
        }
      }
      tx.update(roomRef, {
        status: 'finished',
        guestUid: null,
        guestLastSeenAt: null,
        guestHiddenAt: null,
        guestLeftAt: now,
        rematchRequestedBy: null,
        rematchExpiresAt: now + REMATCH_TIMEOUT_MS,
      });
    }).catch(() => undefined);
  }
}

export async function kickGuest(roomId: string, guestUid: string): Promise<void> {
  const db = getOnlineDb();
  const batch = writeBatch(db);
  batch.update(doc(db, 'rooms', roomId), {
    kickedUids: arrayUnion(guestUid),
    guestUid: null,
    guestLastSeenAt: null,
    guestHiddenAt: null,
    guestLeftAt: null,
    status: 'waiting',
    hostLastSeenAt: Date.now(),
  });
  batch.delete(doc(db, 'matches', roomId));
  batch.delete(doc(db, 'chats', roomId));
  await batch.commit();
}

export async function evictDisconnectedGuest(
  roomId: string,
  mode: 'wait_new' | 'claim_win',
  hostColor: OnlineColor,
): Promise<void> {
  const db = getOnlineDb();
  const now = Date.now();
  if (mode === 'wait_new') {
    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', roomId), {
      guestUid: null,
      guestLastSeenAt: null,
      guestHiddenAt: null,
      guestLeftAt: null,
      status: 'waiting',
      hostLastSeenAt: now,
    });
    batch.delete(doc(db, 'matches', roomId));
    batch.delete(doc(db, 'chats', roomId));
    await batch.commit();
    return;
  }

  const matchRef = doc(db, 'matches', roomId);
  const roomRef = doc(db, 'rooms', roomId);
  const winnerStatus = hostColor === 'red' ? 'red_win' : 'black_win';
  await runTransaction(db, async (tx) => {
    const matchSnap = await tx.get(matchRef);
    if (matchSnap.exists()) {
      const match = matchSnap.data() as MatchDoc;
      if (match.result.status === 'playing') {
        tx.update(matchRef, {
          drawOfferBy: null,
          result: { status: winnerStatus, reason: 'opponent_left' },
          updatedAt: now,
        });
      }
    }
    tx.update(roomRef, {
      status: 'finished',
      guestUid: null,
      guestLastSeenAt: null,
      guestHiddenAt: null,
      guestLeftAt: now,
      rematchRequestedBy: null,
      rematchExpiresAt: now + REMATCH_TIMEOUT_MS,
    });
  });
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
): Promise<{
  match: MatchDoc;
  record: XiangqiMoveRecord | BanqiMoveRecord | null;
  timedOut: boolean;
}> {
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

    const gameMode = resolveOnlineGameMode(current.gameMode);
    const ruleTurn = onlineColorToRuleColor(current.currentTurn);
    const banqiGame = gameMode === 'banqi' ? deserializeBanqiGame(current.board) : null;
    const xiangqiGame = gameMode === 'xiangqi' ? new XiangqiGame(current.board) : null;

    if (banqiGame) {
      if (banqiGame.currentTurn !== ruleTurn || !banqiGame.isLegal(move)) {
        throw new OnlineError('ILLEGAL_MOVE', 'Nước đi không hợp lệ.');
      }
    } else if (xiangqiGame) {
      if (xiangqiGame.turn !== ruleTurn || !xiangqiGame.isLegal(move)) {
        throw new OnlineError('ILLEGAL_MOVE', 'Nước đi không hợp lệ.');
      }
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
          tx.update(roomRef, {
            status: 'finished',
            rematchRequestedBy: null,
            rematchExpiresAt: now + REMATCH_TIMEOUT_MS,
          });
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
          tx.update(roomRef, {
            status: 'finished',
            rematchRequestedBy: null,
            rematchExpiresAt: now + REMATCH_TIMEOUT_MS,
          });
          return { match: timeoutMatch, record: null, timedOut: true };
        }
        blackRemainingMs += Math.max(0, timeControl.incrementMs);
      }
    }

    const nextTurn: OnlineColor = current.currentTurn === 'red' ? 'black' : 'red';
    let nextBoard: string;
    let nextPositionHash: string;
    let lastMove: ReturnType<typeof buildLastMovePayload>;
    let result: ReturnType<typeof mapXiangqiStatusToMatchResult>;
    let record: XiangqiMoveRecord | BanqiMoveRecord;

    if (banqiGame) {
      const bRec = banqiGame.move(move);
      record = bRec;
      result = mapXiangqiStatusToMatchResult(banqiGame.status());
      nextBoard = serializeBanqiGame(banqiGame);
      nextPositionHash = computeBanqiPositionHash(banqiGame);
      lastMove = buildLastMovePayload(bRec.ucci, bRec.captured?.actualType, {
        flipped: bRec.wasHiddenMove,
        revealedType: bRec.revealedType,
        capturedWasHidden: bRec.captured?.wasHidden,
        capturedActualType: bRec.captured?.actualType,
      });
    } else {
      const xRec = xiangqiGame!.move(move);
      record = xRec;
      result = mapXiangqiStatusToMatchResult(xiangqiGame!.status());
      nextBoard = xRec.fenAfter;
      nextPositionHash = xRec.zobristAfter.toString(16);
      lastMove = buildLastMovePayload(xRec.ucci, xRec.captured?.type);
    }

    const clock = {
      redRemainingMs: Math.max(0, Math.floor(redRemainingMs)),
      blackRemainingMs: Math.max(0, Math.floor(blackRemainingMs)),
      turnStartedAt: now,
    };

    const nextMatch: MatchDoc = sanitizeForFirestore({
      ...current,
      gameMode,
      board: nextBoard,
      currentTurn: nextTurn,
      ply: current.ply + 1,
      lastMove,
      positionHash: nextPositionHash,
      clock,
      drawOfferBy: null,
      result,
      updatedAt: now,
    });

    tx.update(
      matchRef,
      sanitizeForFirestore({
        board: nextMatch.board,
        currentTurn: nextMatch.currentTurn,
        ply: nextMatch.ply,
        lastMove: nextMatch.lastMove,
        positionHash: nextMatch.positionHash,
        clock: nextMatch.clock,
        drawOfferBy: null,
        result: nextMatch.result,
        updatedAt: nextMatch.updatedAt,
      }),
    );

    if (result.status !== 'playing') {
      tx.update(roomRef, {
        status: 'finished',
        rematchRequestedBy: null,
        rematchExpiresAt: now + REMATCH_TIMEOUT_MS,
      });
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
    tx.update(roomRef, {
      status: 'finished',
      rematchRequestedBy: null,
      rematchExpiresAt: now + REMATCH_TIMEOUT_MS,
    });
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
      tx.update(roomRef, {
        status: 'finished',
        rematchRequestedBy: null,
        rematchExpiresAt: now + REMATCH_TIMEOUT_MS,
      });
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
    tx.update(roomRef, {
      status: 'finished',
      rematchRequestedBy: null,
      rematchExpiresAt: now + REMATCH_TIMEOUT_MS,
    });
  });
}

export async function cleanupRoom(roomId: string, uid: string): Promise<void> {
  const db = getOnlineDb();
  const roomRef = doc(db, 'rooms', roomId);
  const matchRef = doc(db, 'matches', roomId);
  const chatRef = doc(db, 'chats', roomId);

  try {
    const roomSnap = await getDoc(roomRef);
    if (!roomSnap.exists()) return;
    const room = roomSnap.data() as RoomDoc;

    if (room.hostUid !== uid && room.guestUid !== uid) return;

    if (room.hostUid === uid) {
      await Promise.allSettled([deleteDoc(chatRef), deleteDoc(matchRef), deleteDoc(roomRef)]);
      return;
    }

    if (room.status === 'finished' || room.status === 'closed') {
      await Promise.allSettled([deleteDoc(chatRef), deleteDoc(matchRef), deleteDoc(roomRef)]);
    }
  } catch {
    // Cleanup is best-effort; ignore missing/permission race after peer deleted it
  }
}

export async function sendChatMessage(
  roomId: string,
  uid: string,
  senderName: string,
  text: string,
): Promise<void> {
  const cleaned = text.trim();
  if (!cleaned) return;

  const db = getOnlineDb();
  const chatRef = doc(db, 'chats', roomId);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(chatRef);
    if (!snap.exists()) return;
    const current = snap.data() as ChatDoc;
    if (current.hostUid !== uid && current.guestUid !== uid) {
      throw new OnlineError('NOT_PARTICIPANT', 'Bạn không ở trong phòng chat này.');
    }

    const now = Date.now();
    const newMsg: ChatMessage = {
      id: `${now}-${Math.random().toString(36).slice(2, 7)}`,
      senderUid: uid,
      senderName: senderName.trim() || 'Kỳ thủ',
      text: cleaned,
      createdAt: now,
    };
    const existing = Array.isArray(current.messages) ? current.messages : [];
    const nextMessages = appendChatMessage(existing, newMsg, CHAT_MAX_MESSAGES);
    tx.update(chatRef, { messages: nextMessages });
  });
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

export function subscribeChat(
  roomId: string,
  onData: (chat: ChatDoc | null) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const db = getOnlineDb();
  return onSnapshot(
    doc(db, 'chats', roomId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as ChatDoc) : null);
    },
    (err) => {
      onError(err);
    },
  );
}
