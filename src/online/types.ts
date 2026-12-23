import type { Color, GameStatus, PieceType } from '../rules/types';
import { parseFen, START_FEN } from '../rules/xiangqi/board';
import type { CapturedTrayItem } from '../state/gameStore';
import type { ClockSnapshot } from '../timer/GameClock';
import { createInitialBanqiMatchBoard } from './banqiCodec';

export type OnlineGameMode = 'xiangqi' | 'banqi';
export type OnlineColor = 'red' | 'black';
export type RoomStatus = 'waiting' | 'playing' | 'finished' | 'closed';
export type MatchResultStatus = 'playing' | 'red_win' | 'black_win' | 'draw';

export function resolveOnlineGameMode(mode?: string | null): OnlineGameMode {
  return mode === 'banqi' ? 'banqi' : 'xiangqi';
}

export interface UserDoc {
  displayName: string;
  lastSeen: number;
}

export interface OnlineTimeControl {
  initialMs: number;
  incrementMs: number;
}

export interface RoomDoc {
  hostUid: string;
  guestUid: string | null;
  status: RoomStatus;
  gameMode?: OnlineGameMode;
  hostColor: OnlineColor;
  timeControl: OnlineTimeControl;
  createdAt: number;
  expiresAt: number;
  hostLastSeenAt: number;
  guestLastSeenAt: number | null;
  hostHiddenAt: number | null;
  guestHiddenAt: number | null;
  guestLeftAt?: number | null;
  kickedUids: string[];
  closedReason?: string | null;
  round?: number;
  rematchRequestedBy?: string | null;
  rematchExpiresAt?: number | null;
}

export interface ChatMessage {
  id: string;
  senderUid: string;
  senderName: string;
  text: string;
  createdAt: number;
}

export interface ChatDoc {
  hostUid: string;
  guestUid: string;
  messages: ChatMessage[];
}

export const HEARTBEAT_INTERVAL_MS = 30_000;
export const PEER_AWAY_TIMEOUT_MS = 180_000;
export const STALE_SEEN_MS = 180_000;
export const REMATCH_TIMEOUT_MS = 60_000;
export const CHAT_MAX_MESSAGES = 50;
export const CHAT_MAX_LENGTH = 200;
export const CHAT_COOLDOWN_MS = 1_000;
export const QUICK_CHAT_PHRASES: ReadonlyArray<string> = [
  'Nước hay!',
  'Chờ chút nhé',
  'Xin hòa nhé',
  'Ván sau nhé',
];

export interface MatchLastMove {
  from: string;
  to: string;
  captured?: string;
  flipped?: boolean;
  revealedType?: PieceType;
  capturedWasHidden?: boolean;
  capturedActualType?: PieceType;
}

export interface MatchClock {
  redRemainingMs: number;
  blackRemainingMs: number;
  turnStartedAt: number;
}

export interface MatchResult {
  status: MatchResultStatus;
  reason?: string;
}

export interface MatchDoc {
  hostUid: string;
  guestUid: string;
  redUid: string;
  blackUid: string;
  gameMode?: OnlineGameMode;
  board: string;
  currentTurn: OnlineColor;
  ply: number;
  lastMove: MatchLastMove | null;
  positionHash: string;
  clock: MatchClock;
  drawOfferBy: string | null;
  result: MatchResult;
  updatedAt: number;
  round?: number;
}

export type OnlineTimePresetId = '15m_0s' | '10m_5s' | '5m_3s' | 'unlimited';

export interface OnlineTimePreset {
  id: OnlineTimePresetId;
  label: string;
  detail: string;
  timeControl: OnlineTimeControl;
}

export const ONLINE_TIME_PRESET_ORDER: OnlineTimePresetId[] = [
  '15m_0s',
  '10m_5s',
  '5m_3s',
  'unlimited',
];

export const ONLINE_TIME_PRESETS: Record<OnlineTimePresetId, OnlineTimePreset> = {
  '15m_0s': {
    id: '15m_0s',
    label: '15 phút',
    detail: 'Cờ tiêu chuẩn',
    timeControl: { initialMs: 15 * 60_000, incrementMs: 0 },
  },
  '10m_5s': {
    id: '10m_5s',
    label: '10p + 5s',
    detail: 'Cộng 5 giây mỗi nước',
    timeControl: { initialMs: 10 * 60_000, incrementMs: 5_000 },
  },
  '5m_3s': {
    id: '5m_3s',
    label: '5p + 3s',
    detail: 'Cờ chớp nhanh',
    timeControl: { initialMs: 5 * 60_000, incrementMs: 3_000 },
  },
  unlimited: {
    id: 'unlimited',
    label: 'Không giới hạn',
    detail: 'Chơi thoải mái',
    timeControl: { initialMs: 0, incrementMs: 0 },
  },
};

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(length = 6): string {
  let code = '';
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoObj?.getRandomValues) {
    const bytes = new Uint8Array(length);
    cryptoObj.getRandomValues(bytes);
    for (let i = 0; i < length; i++) {
      code += ROOM_CODE_ALPHABET[bytes[i]! % ROOM_CODE_ALPHABET.length];
    }
    return code;
  }
  for (let i = 0; i < length; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * Accepts a raw code or a full invite URL containing `?room=XXXXXX`.
 */
export function normalizeRoomCode(input: string): string {
  const trimmed = input.trim();
  const match = /[?&]room=([A-Za-z0-9]+)/i.exec(trimmed);
  const candidate = match?.[1] ?? trimmed;
  return candidate.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

export function onlineColorToRuleColor(color: OnlineColor): Color {
  return color === 'red' ? 'w' : 'b';
}

export function ruleColorToOnlineColor(color: Color): OnlineColor {
  return color === 'w' ? 'red' : 'black';
}

export function buildInviteUrl(
  roomId: string,
  origin?: string,
  pathname?: string,
): string {
  const safeOrigin =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  const safePath =
    pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
  return `${safeOrigin}${safePath}?room=${encodeURIComponent(roomId)}`;
}

const INITIAL_COUNTS: Record<PieceType, number> = {
  k: 1,
  a: 2,
  b: 2,
  n: 2,
  r: 2,
  c: 2,
  p: 5,
};

const CAPTURE_ORDER: PieceType[] = ['r', 'c', 'n', 'b', 'a', 'p', 'k'];

/**
 * Reconstructs captured trays deterministically from a Xiangqi FEN so
 * refresh/reconnect accurately restores every captured piece sprite.
 */
export function computeCapturedFromFen(fen: string): {
  byRed: CapturedTrayItem[];
  byBlack: CapturedTrayItem[];
} {
  const remainingW: Record<PieceType, number> = { k: 0, a: 0, b: 0, n: 0, r: 0, c: 0, p: 0 };
  const remainingB: Record<PieceType, number> = { k: 0, a: 0, b: 0, n: 0, r: 0, c: 0, p: 0 };

  const pos = parseFen(fen);
  for (const piece of pos.board) {
    if (!piece) continue;
    if (piece.color === 'w') {
      remainingW[piece.type]++;
    } else {
      remainingB[piece.type]++;
    }
  }

  const byRed: CapturedTrayItem[] = [];
  const byBlack: CapturedTrayItem[] = [];

  for (const t of CAPTURE_ORDER) {
    const missingB = Math.max(0, INITIAL_COUNTS[t] - remainingB[t]);
    for (let i = 0; i < missingB; i++) {
      byRed.push({ type: t, color: 'b' });
    }
    const missingW = Math.max(0, INITIAL_COUNTS[t] - remainingW[t]);
    for (let i = 0; i < missingW; i++) {
      byBlack.push({ type: t, color: 'w' });
    }
  }

  return { byRed, byBlack };
}

export function computeTurnElapsedMs(
  turnStartedAt: number,
  nowMs: number,
  clientElapsedMs?: number | null,
): number {
  if (
    typeof clientElapsedMs === 'number' &&
    Number.isFinite(clientElapsedMs) &&
    clientElapsedMs >= 0
  ) {
    return Math.floor(clientElapsedMs);
  }
  return Math.max(0, Math.floor(nowMs - turnStartedAt));
}

export function shouldAutoCleanupFinishedRoom(
  expiresAt: number | null | undefined,
  nowMs: number,
): boolean {
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= 0) {
    return false;
  }
  return nowMs >= expiresAt;
}

export function computeExtendedRematchExpiresAt(
  prevExpiresAt: number | null | undefined,
  nowMs: number,
  minGraceMs = 30_000,
): number {
  const prev =
    typeof prevExpiresAt === 'number' && Number.isFinite(prevExpiresAt) && prevExpiresAt > 0
      ? prevExpiresAt
      : 0;
  return Math.max(prev, nowMs + Math.max(0, Math.floor(minGraceMs)));
}

export function computeFinishedRoomPatch(nowMs: number): {
  status: 'finished';
  rematchRequestedBy: null;
  rematchExpiresAt: number;
} {
  return {
    status: 'finished',
    rematchRequestedBy: null,
    rematchExpiresAt: nowMs + REMATCH_TIMEOUT_MS,
  };
}

export function computeLiveOnlineClock(
  clock: MatchClock,
  currentTurn: OnlineColor,
  timeControl: OnlineTimeControl,
  isPlaying: boolean,
  nowMs: number,
  turnStartedOverrideMs?: number | null,
): ClockSnapshot {
  const activeColor = onlineColorToRuleColor(currentTurn);
  if (timeControl.initialMs <= 0) {
    return {
      running: isPlaying,
      paused: false,
      activeColor,
      presetId: 'unlimited',
      totalRemainingMs: { w: null, b: null },
      turnRemainingMs: null,
      turnLimitMs: null,
      totalLimitMs: null,
      expired: null,
    };
  }

  const effectiveStart =
    typeof turnStartedOverrideMs === 'number' && Number.isFinite(turnStartedOverrideMs)
      ? turnStartedOverrideMs
      : clock.turnStartedAt;
  const elapsed = isPlaying ? Math.max(0, nowMs - effectiveStart) : 0;
  const redMs =
    currentTurn === 'red'
      ? Math.max(0, clock.redRemainingMs - elapsed)
      : Math.max(0, clock.redRemainingMs);
  const blackMs =
    currentTurn === 'black'
      ? Math.max(0, clock.blackRemainingMs - elapsed)
      : Math.max(0, clock.blackRemainingMs);

  let expired: ClockSnapshot['expired'] = null;
  if (isPlaying) {
    if (currentTurn === 'red' && redMs <= 0) {
      expired = { color: 'w', kind: 'total' };
    } else if (currentTurn === 'black' && blackMs <= 0) {
      expired = { color: 'b', kind: 'total' };
    }
  }

  return {
    running: isPlaying && !expired,
    paused: false,
    activeColor,
    presetId: '15m_1m',
    totalRemainingMs: { w: redMs, b: blackMs },
    turnRemainingMs: null,
    turnLimitMs: null,
    totalLimitMs: timeControl.initialMs,
    expired,
  };
}

export function buildLastMovePayload(
  ucci: string,
  capturedType?: PieceType | null,
  banqiMeta?: {
    flipped?: boolean;
    revealedType?: PieceType | null;
    capturedWasHidden?: boolean;
    capturedActualType?: PieceType | null;
  },
): MatchLastMove {
  const clean = ucci.trim().toLowerCase();
  const payload: MatchLastMove = {
    from: clean.slice(0, 2),
    to: clean.slice(2, 4),
  };
  if (capturedType) {
    payload.captured = capturedType;
  }
  if (banqiMeta) {
    if (banqiMeta.flipped === true) {
      payload.flipped = true;
    }
    if (banqiMeta.revealedType) {
      payload.revealedType = banqiMeta.revealedType;
    }
    if (banqiMeta.capturedWasHidden === true) {
      payload.capturedWasHidden = true;
    }
    if (banqiMeta.capturedActualType) {
      payload.capturedActualType = banqiMeta.capturedActualType;
    }
  }
  return payload;
}

export function mapXiangqiStatusToMatchResult(status: GameStatus): MatchResult {
  if (!status.over) {
    return { status: 'playing' };
  }
  const resultStatus: MatchResultStatus =
    status.winner === 'w'
      ? 'red_win'
      : status.winner === 'b'
        ? 'black_win'
        : 'draw';
  return {
    status: resultStatus,
    reason: status.reason ?? 'ended',
  };
}

export function formatOnlineTimeControlLabel(tc: OnlineTimeControl): string {
  if (tc.initialMs <= 0) return 'Không giới hạn';
  const mins = Math.round(tc.initialMs / 60_000);
  if (tc.incrementMs > 0) {
    const incSec = Math.round(tc.incrementMs / 1000);
    return `${mins}p + ${incSec}s`;
  }
  return `${mins} phút`;
}

export function formatMatchResultReason(reason?: string): string {
  switch (reason) {
    case 'checkmate':
      return 'Chiếu bí';
    case 'stalemate':
      return 'Hết nước đi (Khốn bí)';
    case 'resign':
      return 'Đầu hàng';
    case 'agreed-draw':
      return 'Thỏa thuận hòa';
    case 'timeout-total':
    case 'timeout-turn':
      return 'Hết giờ thi đấu';
    case 'sixty-move':
    case 'sixty-move-draw':
      return 'Hòa theo luật 60 nước không ăn quân';
    case 'insufficient-material':
      return 'Hòa do không đủ lực chiếu bí';
    case 'repetition':
    case 'repetition-draw':
      return 'Hòa do lặp nước 3 lần';
    case 'perpetual-check':
    case 'perpetual-check-loss':
      return 'Thua do chiếu dai phạm luật';
    case 'perpetual-chase-loss':
      return 'Thua do đuổi dai phạm luật';
    case 'opponent_left':
      return 'Đối thủ đã rời phòng';
    default:
      return 'Ván đấu đã kết thúc';
  }
}

export type RoomJoinCheckResult =
  | { ok: true }
  | {
      ok: false;
      code: 'closed' | 'finished' | 'stale' | 'kicked' | 'full';
      message: string;
    };

export function isRoomJoinable(
  room: RoomDoc,
  uid: string,
  nowMs: number,
): RoomJoinCheckResult {
  if (room.status === 'closed') {
    return {
      ok: false,
      code: 'closed',
      message: 'Phòng này đã đóng do chủ phòng rời đi.',
    };
  }
  if (room.status === 'finished') {
    return {
      ok: false,
      code: 'finished',
      message: 'Ván đấu trong phòng này đã kết thúc.',
    };
  }
  const kicked = Array.isArray(room.kickedUids) ? room.kickedUids : [];
  if (kicked.includes(uid)) {
    return {
      ok: false,
      code: 'kicked',
      message: 'Bạn đã bị chủ phòng mời ra khỏi phòng này.',
    };
  }
  const lastSeen =
    typeof room.hostLastSeenAt === 'number' ? room.hostLastSeenAt : room.createdAt;
  if (room.hostUid !== uid && nowMs - lastSeen > STALE_SEEN_MS) {
    return {
      ok: false,
      code: 'stale',
      message: 'Phòng đã đóng hoặc chủ phòng đã rời đi quá lâu.',
    };
  }
  if (
    room.hostUid !== uid &&
    room.guestUid !== uid &&
    (room.status !== 'waiting' || room.guestUid !== null)
  ) {
    return {
      ok: false,
      code: 'full',
      message: 'Phòng đã đủ 2 người chơi.',
    };
  }
  return { ok: true };
}

export interface LocalPeerTracker {
  lastSeenRemote: number | null;
  lastActivityLocalMs: number;
  hiddenSinceLocalMs: number | null;
}

export function createLocalPeerTracker(
  peerLastSeenRemote: number | null | undefined,
  peerHiddenRemote: number | null | undefined,
  nowLocalMs: number,
): LocalPeerTracker {
  const seen = typeof peerLastSeenRemote === 'number' ? peerLastSeenRemote : null;
  const hidden = typeof peerHiddenRemote === 'number';
  return {
    lastSeenRemote: seen,
    lastActivityLocalMs: nowLocalMs,
    hiddenSinceLocalMs: hidden ? nowLocalMs : null,
  };
}

/**
 * Updates peer presence using ONLY the local monotonic/wall clock so ±60s
 * clock skew between two devices can never falsely flag a player as away.
 */
export function updateLocalPeerTracker(
  tracker: LocalPeerTracker,
  peerLastSeenRemote: number | null | undefined,
  peerHiddenRemote: number | null | undefined,
  nowLocalMs: number,
  hasNewActivity = false,
): LocalPeerTracker {
  const seen = typeof peerLastSeenRemote === 'number' ? peerLastSeenRemote : null;
  const hidden = typeof peerHiddenRemote === 'number';
  const seenChanged = seen !== null && seen !== tracker.lastSeenRemote;
  const returnedVisible = tracker.hiddenSinceLocalMs !== null && !hidden;

  return {
    lastSeenRemote: seenChanged ? seen : tracker.lastSeenRemote,
    lastActivityLocalMs:
      seenChanged || returnedVisible || hasNewActivity
        ? nowLocalMs
        : tracker.lastActivityLocalMs,
    hiddenSinceLocalMs: hidden
      ? (tracker.hiddenSinceLocalMs ?? nowLocalMs)
      : null,
  };
}

export function checkLocalPeerAway(
  tracker: LocalPeerTracker,
  nowLocalMs: number,
  timeoutMs = PEER_AWAY_TIMEOUT_MS,
): { away: boolean; reason: 'hidden' | 'stale' | null } {
  if (
    tracker.hiddenSinceLocalMs !== null &&
    nowLocalMs - tracker.hiddenSinceLocalMs > timeoutMs
  ) {
    return { away: true, reason: 'hidden' };
  }
  if (
    tracker.hiddenSinceLocalMs === null &&
    nowLocalMs - tracker.lastActivityLocalMs > timeoutMs
  ) {
    return { away: true, reason: 'stale' };
  }
  return { away: false, reason: null };
}

export function appendChatMessage(
  messages: ReadonlyArray<ChatMessage>,
  next: ChatMessage,
  maxLen = CHAT_MAX_MESSAGES,
): ChatMessage[] {
  const cleanedText = next.text.trim().slice(0, CHAT_MAX_LENGTH);
  if (!cleanedText) return [...messages].slice(-maxLen);
  const sanitized: ChatMessage = {
    id: next.id,
    senderUid: next.senderUid,
    senderName: next.senderName.trim().slice(0, 24) || 'Kỳ thủ',
    text: cleanedText,
    createdAt: next.createdAt,
  };
  return [...messages, sanitized].slice(-maxLen);
}

type RestFieldValue =
  | { stringValue: string }
  | { integerValue: string }
  | { nullValue: null };

export function buildFirestoreRestPatchBody(
  fields: Record<string, string | number | null | undefined>,
): { fields: Record<string, RestFieldValue> } {
  const encoded: Record<string, RestFieldValue> = {};
  for (const [key, val] of Object.entries(fields)) {
    if (val === undefined) continue;
    if (val === null) {
      encoded[key] = { nullValue: null };
    } else if (typeof val === 'string') {
      encoded[key] = { stringValue: val };
    } else if (Number.isFinite(val)) {
      encoded[key] = { integerValue: String(Math.floor(val)) };
    }
  }
  return { fields: encoded };
}

export function computeRematchRemainingSec(
  expiresAt: number | null | undefined,
  nowMs: number,
): number {
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt)) return 0;
  return Math.max(0, Math.ceil((expiresAt - nowMs) / 1000));
}

export function computeRematchState(
  currentMatch: MatchDoc,
  currentRoom: RoomDoc,
  positionHash: string,
  nowMs: number,
  nextBoardOverride?: string,
): { nextMatch: MatchDoc; nextRoomPatch: Partial<RoomDoc> } {
  const prevRound =
    typeof currentMatch.round === 'number' && Number.isFinite(currentMatch.round)
      ? currentMatch.round
      : typeof currentRoom.round === 'number' && Number.isFinite(currentRoom.round)
        ? currentRoom.round
        : 1;
  const nextRound = prevRound + 1;
  const nextRedUid = currentMatch.blackUid;
  const nextBlackUid = currentMatch.redUid;
  const nextHostColor: OnlineColor =
    nextRedUid === currentRoom.hostUid ? 'red' : 'black';
  const gameMode = resolveOnlineGameMode(currentMatch.gameMode ?? currentRoom.gameMode);

  let nextBoard: string;
  let nextPositionHash: string;
  if (gameMode === 'banqi') {
    if (nextBoardOverride !== undefined) {
      nextBoard = nextBoardOverride;
      nextPositionHash = positionHash;
    } else {
      const fresh = createInitialBanqiMatchBoard();
      nextBoard = fresh.board;
      nextPositionHash = fresh.positionHash;
    }
  } else {
    nextBoard = nextBoardOverride ?? START_FEN;
    nextPositionHash = positionHash;
  }

  const nextMatch: MatchDoc = {
    hostUid: currentRoom.hostUid,
    guestUid: currentMatch.guestUid,
    redUid: nextRedUid,
    blackUid: nextBlackUid,
    gameMode,
    board: nextBoard,
    currentTurn: 'red',
    ply: 0,
    lastMove: null,
    positionHash: nextPositionHash,
    clock: {
      redRemainingMs: Math.max(0, Math.floor(currentRoom.timeControl.initialMs)),
      blackRemainingMs: Math.max(0, Math.floor(currentRoom.timeControl.initialMs)),
      turnStartedAt: nowMs,
    },
    drawOfferBy: null,
    result: { status: 'playing' },
    updatedAt: nowMs,
    round: nextRound,
  };

  const nextRoomPatch: Partial<RoomDoc> = {
    status: 'playing',
    gameMode,
    hostColor: nextHostColor,
    round: nextRound,
    rematchRequestedBy: null,
    rematchExpiresAt: null,
    hostHiddenAt: null,
    guestHiddenAt: null,
    guestLeftAt: null,
    hostLastSeenAt: nowMs,
    guestLastSeenAt: nowMs,
  };

  return { nextMatch, nextRoomPatch };
}
