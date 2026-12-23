import type { Unsubscribe } from 'firebase/firestore';
import { create } from 'zustand';
import { SoundManager } from '../audio/SoundManager';
import type { UserSettings } from '../persistence/settingsStore';
import type { BoardRenderer3D, RenderPieceItem } from '../renderer/BoardRenderer3D';
import { BanqiGame } from '../rules/banqi/game';
import { findBanqiGeneral } from '../rules/banqi/moveGen';
import {
  oppositeColor,
  squareIndex,
  type Color,
  type Move,
  type Piece,
  type PieceType,
  type Square,
} from '../rules/types';
import { findGeneral, ucciToMove } from '../rules/xiangqi/board';
import { XiangqiGame } from '../rules/xiangqi/game';
import {
  computeBanqiPositionHash,
  computeCapturedFromBanqi,
  deserializeBanqiGame,
} from './banqiCodec';
import {
  useGameStore,
  type ActiveCaptureFlight,
  type CapturedTrayItem,
  type DisplayMoveEntry,
  type PieceTooltipInfo,
  type WarningAlert,
} from '../state/gameStore';
import type { ClockSnapshot } from '../timer/GameClock';
import {
  ensureAnonymousAuth,
  fetchUserDisplayName,
  loadSavedDisplayName,
  saveDisplayName,
} from './firebase';
import {
  acceptRematch,
  cancelRematchRequest,
  claimOnlineTimeout,
  cleanupFinishedRoomData,
  cleanupRoom,
  createRoom,
  evictDisconnectedGuest,
  formatOnlineError,
  joinRoom,
  kickGuest,
  leaveRoomAsGuest,
  leaveRoomAsHost,
  offerOnlineDraw,
  reconnectRoom,
  requestRematch,
  resignOnlineMatch,
  respondOnlineDraw,
  sendChatMessage,
  sendFinishedCleanupKeepalive,
  sendPageHideKeepalive,
  sendPresenceHeartbeat,
  setPresenceVisibility,
  submitOnlineMove,
  subscribeChat,
  subscribeMatch,
  subscribeRoom,
} from './onlineService';
import {
  CHAT_COOLDOWN_MS,
  checkLocalPeerAway,
  computeCapturedFromFen,
  computeLiveOnlineClock,
  computeRematchRemainingSec,
  createLocalPeerTracker,
  HEARTBEAT_INTERVAL_MS,
  normalizeRoomCode,
  ONLINE_TIME_PRESETS,
  onlineColorToRuleColor,
  REMATCH_TIMEOUT_MS,
  resolveOnlineGameMode,
  shouldAutoCleanupFinishedRoom,
  updateLocalPeerTracker,
  type ChatMessage,
  type LocalPeerTracker,
  type MatchDoc,
  type OnlineColor,
  type OnlineGameMode,
  type OnlineTimeControl,
  type RoomDoc,
} from './types';

export type OnlinePhase = 'lobby' | 'waiting' | 'playing' | 'finished';

const SESSION_ROOM_KEY = 'ky_dao_online_room_id';

const PIECE_VN_MAP: Record<PieceType, string> = {
  k: 'Tướng',
  a: 'Sĩ',
  b: 'Tượng',
  n: 'Mã',
  r: 'Xe',
  c: 'Pháo',
  p: 'Tốt',
};

const EMPTY_CLOCK: ClockSnapshot = {
  running: false,
  paused: false,
  activeColor: 'w',
  presetId: 'unlimited',
  totalRemainingMs: { w: null, b: null },
  turnRemainingMs: null,
  turnLimitMs: null,
  totalLimitMs: null,
  expired: null,
};

interface OnlineStoreState {
  active: boolean;
  phase: OnlinePhase;
  uid: string | null;
  displayName: string;
  opponentName: string;
  roomId: string | null;
  room: RoomDoc | null;
  match: MatchDoc | null;
  myColor: Color | null;
  initialTab: 'create' | 'join';
  initialGameMode: OnlineGameMode;
  prefillCode: string;

  selectedSquare: Square | null;
  legalMovesForSelected: Move[];
  turn: Color;
  inCheck: boolean;
  checkingSquares: Square[];
  moveHistory: DisplayMoveEntry[];
  capturedByRed: CapturedTrayItem[];
  capturedByBlack: CapturedTrayItem[];

  activeCaptureFlight: ActiveCaptureFlight | null;
  pendingCaptureTray: { attackerColor: Color; count: number } | null;
  justArrivedTray: { attackerColor: Color; index: number } | null;
  hoveredPieceTooltip: PieceTooltipInfo | null;
  revealBannerText: string | null;

  chatMessages: ChatMessage[];
  unreadChatCount: number;
  chatOpen: boolean;
  lastChatSentAt: number;

  peerDisconnected: boolean;
  peerDisconnectReason: string | null;
  peerTabHidden: boolean;
  hostAwayBannerVisible: boolean;

  isAnimating: boolean;
  isResetAnimating: boolean;
  isSubmittingMove: boolean;
  loading: boolean;
  warningAlert: WarningAlert | null;
  errorMessage: string | null;
  noticeToast: string | null;
  connectionLost: boolean;
  confirmResignOpen: boolean;
  confirmKickOpen: boolean;
  clockSnapshot: ClockSnapshot;
  finishedSnapshot: { match: MatchDoc; room: RoomDoc; myColor: Color | null } | null;
  rematchCountdownSec: number;
  roomCleanedUp: boolean;
  rematchBusy: boolean;

  bootstrapFromUrlOrSession: () => void;
  openOnlineLobby: (opts?: {
    tab?: 'create' | 'join';
    prefillCode?: string;
    gameMode?: OnlineGameMode;
  }) => void;
  closeOnlineMode: (notice?: string) => void;
  setDisplayName: (name: string) => void;
  clearError: () => void;
  dismissWarning: () => void;
  dismissNoticeToast: () => void;
  setConfirmResignOpen: (open: boolean) => void;
  setConfirmKickOpen: (open: boolean) => void;
  setChatOpen: (open: boolean) => void;

  createNewRoom: (opts: {
    hostColor: OnlineColor;
    timeControl: OnlineTimeControl;
    gameMode?: OnlineGameMode;
  }) => Promise<void>;
  joinExistingRoom: (rawCode: string) => Promise<void>;
  cancelWaitingRoom: () => Promise<void>;
  leaveMatch: (opts?: { cleanup?: boolean; returnToLobby?: boolean }) => Promise<void>;
  kickCurrentGuest: () => Promise<void>;
  resolveDisconnectedGuest: (mode: 'wait_new' | 'claim_win') => Promise<void>;
  continueWaitingForHost: () => void;
  sendChat: (text: string) => Promise<void>;

  attachRenderer: (renderer: BoardRenderer3D | null) => void;
  syncRendererSettings: (settings: UserSettings) => void;
  handleSquareSelect: (sq: Square) => boolean;
  handleMoveAttempt: (move: Move) => void;
  handlePieceHover: (info: { square: Square; clientX: number; clientY: number } | null) => void;
  handleLockedBoardClick: () => void;
  completeCaptureFlight: (flightId: number) => void;

  sendDrawOffer: () => Promise<void>;
  respondDraw: (accept: boolean) => Promise<void>;
  resignMatch: () => Promise<void>;
  requestRematchAction: () => Promise<void>;
  cancelRematchAction: () => Promise<void>;
  acceptRematchAction: () => Promise<void>;
  declineRematchAction: () => Promise<void>;
  quickCreateNewRoomAfterFinish: () => Promise<void>;
}

const soundManager = new SoundManager();
let rendererRef: BoardRenderer3D | null = null;
let onlineGame: XiangqiGame | null = null;
let onlineBanqiGame: BanqiGame | null = null;
let onlineIdGrid: (string | null)[] = new Array(90).fill(null);
let localPly = -1;
let localRound = 1;
let rematchCountdownIntervalId: ReturnType<typeof setInterval> | null = null;
let revealBannerTimer: ReturnType<typeof setTimeout> | null = null;
let resetAnimSafetyTimer: ReturnType<typeof setTimeout> | null = null;
let localTurnObservedAtMs: number | null = null;
let localTurnObservedForPly = -1;
let localRematchDeadlineMs: number | null = null;

let roomUnsub: Unsubscribe | null = null;
let matchUnsub: Unsubscribe | null = null;
let chatUnsub: Unsubscribe | null = null;
let roomSubId: string | null = null;
let matchSubId: string | null = null;
let chatSubId: string | null = null;

let clockIntervalId: ReturnType<typeof setInterval> | null = null;
let heartbeatIntervalId: ReturnType<typeof setInterval> | null = null;
let presenceCheckIntervalId: ReturnType<typeof setInterval> | null = null;
let lifecycleBound = false;
let pageHideSentForRoom: string | null = null;

let lastClockKey = '';
let timeoutClaimedForPly = -1;
let warningTimer: ReturnType<typeof setTimeout> | null = null;
let noticeTimer: ReturnType<typeof setTimeout> | null = null;
let warningCounter = 0;
let animSafetyTimer: ReturnType<typeof setTimeout> | null = null;
let traySettleTimer: ReturnType<typeof setTimeout> | null = null;
let captureFlightCounter = 0;
let bootstrapStarted = false;
let opponentNameFetchedForUid: string | null = null;
let lastSeenChatCount = 0;
let chatInitialized = false;
let peerTracker: LocalPeerTracker | null = null;
let peerTrackerRoomId: string | null = null;

function syncSoundEnabled(): void {
  soundManager.setEnabled(useGameStore.getState().settings.soundEnabled);
}

function saveSessionRoomId(roomId: string | null): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    if (roomId) {
      sessionStorage.setItem(SESSION_ROOM_KEY, roomId);
    } else {
      sessionStorage.removeItem(SESSION_ROOM_KEY);
    }
  } catch {
    // Ignore privacy mode restrictions
  }
}

function loadSessionRoomId(): string | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    return sessionStorage.getItem(SESSION_ROOM_KEY);
  } catch {
    return null;
  }
}

function clearRoomQueryParam(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('room')) return;
    url.searchParams.delete('room');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Ignore history API restrictions
  }
}

function showNoticeToast(message: string): void {
  if (noticeTimer) clearTimeout(noticeTimer);
  useOnlineStore.setState({ noticeToast: message });
  noticeTimer = setTimeout(() => {
    if (useOnlineStore.getState().noticeToast === message) {
      useOnlineStore.setState({ noticeToast: null });
    }
  }, 6000);
}

function clearMatchAndChatSubscriptions(): void {
  if (matchUnsub) {
    matchUnsub();
    matchUnsub = null;
  }
  matchSubId = null;
  if (chatUnsub) {
    chatUnsub();
    chatUnsub = null;
  }
  chatSubId = null;
  lastSeenChatCount = 0;
  chatInitialized = false;
}

function clearAllSubscriptions(): void {
  if (roomUnsub) {
    roomUnsub();
    roomUnsub = null;
  }
  roomSubId = null;
  clearMatchAndChatSubscriptions();
}

function stopClockTicker(): void {
  if (clockIntervalId !== null) {
    clearInterval(clockIntervalId);
    clockIntervalId = null;
  }
  lastClockKey = '';
}

function stopRematchCountdown(): void {
  if (rematchCountdownIntervalId !== null) {
    clearInterval(rematchCountdownIntervalId);
    rematchCountdownIntervalId = null;
  }
}

function markRoomCleanedUpLocally(): void {
  clearAllSubscriptions();
  stopClockTicker();
  stopPresenceLifecycle();
  stopRematchCountdown();
  saveSessionRoomId(null);
  clearRoomQueryParam();
  useOnlineStore.setState({
    roomCleanedUp: true,
    rematchCountdownSec: 0,
    rematchBusy: false,
  });
}

function startRematchCountdown(expiresAt: number | null | undefined): void {
  stopRematchCountdown();
  const hasRemoteExpiry =
    typeof expiresAt === 'number' && Number.isFinite(expiresAt) && expiresAt > 0;
  const effectiveExpiresAt = hasRemoteExpiry
    ? localRematchDeadlineMs !== null
      ? Math.max(expiresAt, localRematchDeadlineMs)
      : expiresAt
    : localRematchDeadlineMs;

  if (typeof effectiveExpiresAt !== 'number' || !Number.isFinite(effectiveExpiresAt) || effectiveExpiresAt <= 0) {
    return;
  }

  const update = () => {
    const s = useOnlineStore.getState();
    if (!s.active || s.phase !== 'finished' || s.roomCleanedUp || !s.roomId) {
      stopRematchCountdown();
      return;
    }
    const now = Date.now();
    const targetDeadline =
      localRematchDeadlineMs !== null
        ? Math.max(effectiveExpiresAt, localRematchDeadlineMs)
        : effectiveExpiresAt;
    const sec = computeRematchRemainingSec(targetDeadline, now);
    if (sec !== s.rematchCountdownSec) {
      useOnlineStore.setState({ rematchCountdownSec: sec });
    }
    if (shouldAutoCleanupFinishedRoom(targetDeadline, now)) {
      const targetRoomId = s.roomId;
      markRoomCleanedUpLocally();
      void cleanupFinishedRoomData(targetRoomId);
    }
  };
  update();
  rematchCountdownIntervalId = setInterval(update, 1000);
}

function syncPeerTrackerFromRoom(
  roomId: string,
  room: RoomDoc,
  uid: string,
  hasNewActivity = false,
): void {
  const isHost = room.hostUid === uid;
  const peerLastSeen = isHost ? room.guestLastSeenAt : (room.hostLastSeenAt ?? room.createdAt);
  const peerHidden = isHost ? room.guestHiddenAt : room.hostHiddenAt;
  const now = Date.now();
  if (!peerTracker || peerTrackerRoomId !== roomId) {
    peerTrackerRoomId = roomId;
    peerTracker = createLocalPeerTracker(peerLastSeen, peerHidden, now);
  } else {
    peerTracker = updateLocalPeerTracker(peerTracker, peerLastSeen, peerHidden, now, hasNewActivity);
  }
}

function notePeerActivity(): void {
  const s = useOnlineStore.getState();
  if (!s.roomId || !s.room || !s.uid) return;
  syncPeerTrackerFromRoom(s.roomId, s.room, s.uid, true);
  if (s.hostAwayBannerVisible || s.peerDisconnected) {
    useOnlineStore.setState({
      hostAwayBannerVisible: false,
      peerDisconnected: false,
      peerDisconnectReason: null,
    });
  }
}

function onVisibilityChange(): void {
  const s = useOnlineStore.getState();
  if (!s.active || !s.roomId || !s.room || !s.uid) return;
  if (s.phase !== 'waiting' && s.phase !== 'playing') return;
  const isHost = s.room.hostUid === s.uid;
  const hidden = typeof document !== 'undefined' ? document.hidden : false;
  if (!hidden) {
    pageHideSentForRoom = null;
    if (s.match) {
      const turnOverride =
        localTurnObservedForPly === s.match.ply ? localTurnObservedAtMs : null;
      const snap = computeLiveOnlineClock(
        s.match.clock,
        s.match.currentTurn,
        s.room.timeControl,
        s.match.result.status === 'playing',
        Date.now(),
        turnOverride,
      );
      useOnlineStore.setState({ clockSnapshot: snap });
    }
  }
  void setPresenceVisibility(s.roomId, isHost, hidden).catch(() => undefined);
}

function onPageHideOrUnload(e: Event): void {
  const pageEvent = e as PageTransitionEvent;
  if (pageEvent?.persisted) return;
  const s = useOnlineStore.getState();
  if (!s.active || !s.roomId || !s.room || !s.uid) return;
  if (pageHideSentForRoom === s.roomId) return;
  if (s.phase === 'finished' && !s.roomCleanedUp) {
    pageHideSentForRoom = s.roomId;
    sendFinishedCleanupKeepalive(s.roomId);
    return;
  }
  if (s.phase !== 'waiting' && s.phase !== 'playing') return;
  pageHideSentForRoom = s.roomId;
  const isHost = s.room.hostUid === s.uid;
  sendPageHideKeepalive(s.roomId, isHost);
}

function stopPresenceLifecycle(): void {
  if (heartbeatIntervalId !== null) {
    clearInterval(heartbeatIntervalId);
    heartbeatIntervalId = null;
  }
  if (presenceCheckIntervalId !== null) {
    clearInterval(presenceCheckIntervalId);
    presenceCheckIntervalId = null;
  }
  if (lifecycleBound && typeof window !== 'undefined' && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHideOrUnload);
    window.removeEventListener('beforeunload', onPageHideOrUnload);
    lifecycleBound = false;
  }
  pageHideSentForRoom = null;
}

function evaluatePeerPresence(): void {
  const s = useOnlineStore.getState();
  if (!s.active || !s.room || !s.uid || !s.roomId) return;
  if (s.phase !== 'waiting' && s.phase !== 'playing') return;

  const now = Date.now();
  const isHost = s.room.hostUid === s.uid;

  if (!isHost) {
    const kicked = Array.isArray(s.room.kickedUids) && s.room.kickedUids.includes(s.uid);
    if (kicked || (s.room.guestUid !== s.uid && s.room.status === 'waiting')) {
      exitRoomToMenu('Bạn đã bị chủ phòng mời ra khỏi bàn');
      return;
    }
    if (s.room.status === 'closed') {
      exitRoomToMenu('Chủ phòng đã rời phòng — phòng đã đóng');
      return;
    }
    const nextPeerTabHidden = typeof s.room.hostHiddenAt === 'number';
    if (nextPeerTabHidden !== s.peerTabHidden) {
      useOnlineStore.setState({ peerTabHidden: nextPeerTabHidden });
    }
    if (peerTracker && s.phase === 'playing') {
      const check = checkLocalPeerAway(peerTracker, now);
      if (check.away && !s.hostAwayBannerVisible) {
        useOnlineStore.setState({ hostAwayBannerVisible: true });
      } else if (!check.away && s.hostAwayBannerVisible) {
        useOnlineStore.setState({ hostAwayBannerVisible: false });
      }
    }
    return;
  }

  // Host monitoring guest presence (never kicks on short tab switches!)
  if (s.room.guestUid && s.phase === 'playing') {
    const nextPeerTabHidden = typeof s.room.guestHiddenAt === 'number';
    if (nextPeerTabHidden !== s.peerTabHidden) {
      useOnlineStore.setState({ peerTabHidden: nextPeerTabHidden });
    }
    const guestLeft = typeof s.room.guestLeftAt === 'number';
    const check = peerTracker ? checkLocalPeerAway(peerTracker, now) : { away: false, reason: null };
    if (guestLeft || check.away) {
      if (!s.peerDisconnected) {
        useOnlineStore.setState({
          peerDisconnected: true,
          peerDisconnectReason: guestLeft
            ? 'Đối thủ đã rời khỏi phòng'
            : 'Đối thủ đang tạm vắng / mất kết nối quá 3 phút',
        });
      }
    } else if (s.peerDisconnected) {
      useOnlineStore.setState({
        peerDisconnected: false,
        peerDisconnectReason: null,
      });
    }
  } else if (s.peerDisconnected || s.peerTabHidden) {
    useOnlineStore.setState({
      peerDisconnected: false,
      peerDisconnectReason: null,
      peerTabHidden: false,
    });
  }
}

function startPresenceLifecycle(): void {
  stopPresenceLifecycle();
  pageHideSentForRoom = null;

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHideOrUnload);
    window.addEventListener('beforeunload', onPageHideOrUnload);
    lifecycleBound = true;
  }

  // Lightweight 20s heartbeat only while tab is visible
  heartbeatIntervalId = setInterval(() => {
    const s = useOnlineStore.getState();
    if (!s.active || !s.roomId || !s.room || !s.uid) {
      stopPresenceLifecycle();
      return;
    }
    if (s.phase !== 'waiting' && s.phase !== 'playing') return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const isHost = s.room.hostUid === s.uid;
    void sendPresenceHeartbeat(s.roomId, isHost).catch(() => undefined);
  }, HEARTBEAT_INTERVAL_MS);

  // Pure client-side 1s presence check (0 Firestore writes)
  presenceCheckIntervalId = setInterval(() => {
    evaluatePeerPresence();
  }, 1000);
}

function startClockTicker(): void {
  stopClockTicker();
  clockIntervalId = setInterval(() => {
    const s = useOnlineStore.getState();
    if (!s.active || !s.match || !s.room) {
      stopClockTicker();
      return;
    }
    const isPlaying = s.match.result.status === 'playing';
    const turnOverride =
      localTurnObservedForPly === s.match.ply ? localTurnObservedAtMs : null;
    const snap = computeLiveOnlineClock(
      s.match.clock,
      s.match.currentTurn,
      s.room.timeControl,
      isPlaying,
      Date.now(),
      turnOverride,
    );
    const wSec =
      snap.totalRemainingMs.w === null ? 'inf' : String(Math.ceil(snap.totalRemainingMs.w / 1000));
    const bSec =
      snap.totalRemainingMs.b === null ? 'inf' : String(Math.ceil(snap.totalRemainingMs.b / 1000));
    const key = `${snap.running}|${snap.activeColor}|${wSec}|${bSec}|${snap.expired?.color ?? ''}`;
    if (key !== lastClockKey) {
      lastClockKey = key;
      useOnlineStore.setState({ clockSnapshot: snap });
    }
    if (
      isPlaying &&
      snap.expired &&
      s.roomId &&
      timeoutClaimedForPly !== s.match.ply
    ) {
      timeoutClaimedForPly = s.match.ply;
      const elapsedOverride =
        turnOverride !== null ? Math.max(0, Date.now() - turnOverride) : undefined;
      void claimOnlineTimeout(s.roomId, s.room.timeControl, elapsedOverride).catch(() => {
        timeoutClaimedForPly = -1;
      });
    }
  }, 150);
}

function clearCaptureFlightTimers(): void {
  if (traySettleTimer) {
    clearTimeout(traySettleTimer);
    traySettleTimer = null;
  }
}

function buildXiangqiIdGrid(board: ReadonlyArray<Piece | null>): (string | null)[] {
  return board.map((p, idx) => (p ? `onq-${p.color}-${p.type}-${idx}` : null));
}

function toRenderItems(
  board: ReadonlyArray<Piece | null>,
  idGrid: ReadonlyArray<string | null>,
): RenderPieceItem[] {
  const items: RenderPieceItem[] = [];
  for (let sq = 0; sq < 90; sq++) {
    const p = board[sq];
    const id = idGrid[sq];
    if (!p || !id) continue;
    items.push({
      id,
      color: p.color,
      displayType: p.type,
      revealed: true,
      square: { file: sq % 9, rank: Math.floor(sq / 9) },
    });
  }
  return items;
}

/**
 * Strictly reads `getPublicView()` so unrevealed Banqi pieces never carry
 * `actualType` into Three.js meshes or DOM attributes.
 */
function toBanqiRenderItems(game: BanqiGame): RenderPieceItem[] {
  const publicView = game.getPublicView();
  const items: RenderPieceItem[] = [];
  for (let sq = 0; sq < 90; sq++) {
    const p = publicView.board[sq];
    if (!p) continue;
    items.push({
      id: p.id,
      color: p.color,
      displayType: p.revealed ? p.actualType : null,
      revealed: p.revealed,
      square: { file: sq % 9, rank: Math.floor(sq / 9) },
    });
  }
  return items;
}

function showRevealToast(text: string): void {
  if (revealBannerTimer) clearTimeout(revealBannerTimer);
  useOnlineStore.setState({ revealBannerText: text });
  revealBannerTimer = setTimeout(() => {
    if (useOnlineStore.getState().revealBannerText === text) {
      useOnlineStore.setState({ revealBannerText: null });
    }
  }, 2400);
}

function showWarningAlert(
  severity: WarningAlert['severity'],
  title: string,
  message: string,
  durationMs = 2800,
): void {
  if (warningTimer) clearTimeout(warningTimer);
  const id = ++warningCounter;
  useOnlineStore.setState({ warningAlert: { id, severity, title, message } });
  warningTimer = setTimeout(() => {
    if (useOnlineStore.getState().warningAlert?.id === id) {
      useOnlineStore.setState({ warningAlert: null });
    }
  }, durationMs);
}

function updateRendererLock(): void {
  const s = useOnlineStore.getState();
  const isPlaying = s.phase === 'playing' && s.match?.result.status === 'playing';
  const myTurn = s.myColor !== null && s.turn === s.myColor;
  rendererRef?.setInteractionLocked(
    !isPlaying || !myTurn || s.isAnimating || s.isResetAnimating || s.isSubmittingMove,
  );
}

function syncCheckMarkers(): void {
  if (onlineBanqiGame) {
    const st = onlineBanqiGame.status();
    if (!st.inCheck) {
      rendererRef?.setCheckState(null, []);
      useOnlineStore.setState({ inCheck: false, checkingSquares: [] });
      return;
    }
    const genSq = findBanqiGeneral(
      onlineBanqiGame.getPublicView().board,
      onlineBanqiGame.currentTurn,
    );
    const attackers = onlineBanqiGame.getCheckingSquares(onlineBanqiGame.currentTurn);
    rendererRef?.setCheckState(genSq, attackers);
    useOnlineStore.setState({ inCheck: true, checkingSquares: attackers });
    return;
  }
  if (!onlineGame) {
    rendererRef?.setCheckState(null, []);
    return;
  }
  const st = onlineGame.status();
  if (!st.inCheck) {
    rendererRef?.setCheckState(null, []);
    useOnlineStore.setState({ inCheck: false, checkingSquares: [] });
    return;
  }
  const genSq = findGeneral(onlineGame.getPosition().board, onlineGame.turn);
  const attackers = onlineGame.getCheckingSquares(onlineGame.turn);
  rendererRef?.setCheckState(genSq, attackers);
  useOnlineStore.setState({ inCheck: true, checkingSquares: attackers });
}

function resolveMyColor(match: MatchDoc, uid: string): Color | null {
  if (match.redUid === uid) return 'w';
  if (match.blackUid === uid) return 'b';
  return null;
}

function maybeLoadOpponentName(match: MatchDoc, uid: string): void {
  const opponentUid = match.redUid === uid ? match.blackUid : match.redUid;
  if (!opponentUid || opponentNameFetchedForUid === opponentUid) return;
  opponentNameFetchedForUid = opponentUid;
  void fetchUserDisplayName(opponentUid).then((name) => {
    if (name && useOnlineStore.getState().active) {
      useOnlineStore.setState({ opponentName: name });
    }
  });
}

function resetLocalBoardState(): void {
  onlineGame = null;
  onlineBanqiGame = null;
  onlineIdGrid = new Array(90).fill(null);
  localPly = -1;
  localRound = 1;
  localTurnObservedAtMs = null;
  localTurnObservedForPly = -1;
  localRematchDeadlineMs = null;
  timeoutClaimedForPly = -1;
  opponentNameFetchedForUid = null;
  peerTracker = null;
  peerTrackerRoomId = null;
  stopRematchCountdown();
  clearCaptureFlightTimers();
  if (resetAnimSafetyTimer) {
    clearTimeout(resetAnimSafetyTimer);
    resetAnimSafetyTimer = null;
  }
  if (revealBannerTimer) {
    clearTimeout(revealBannerTimer);
    revealBannerTimer = null;
  }
  if (animSafetyTimer) {
    clearTimeout(animSafetyTimer);
    animSafetyTimer = null;
  }
}

function exitRoomToMenu(noticeMessage?: string): void {
  clearAllSubscriptions();
  stopClockTicker();
  stopPresenceLifecycle();
  saveSessionRoomId(null);
  clearRoomQueryParam();
  resetLocalBoardState();
  useOnlineStore.setState({
    active: false,
    phase: 'lobby',
    roomId: null,
    room: null,
    match: null,
    myColor: null,
    moveHistory: [],
    capturedByRed: [],
    capturedByBlack: [],
    chatMessages: [],
    unreadChatCount: 0,
    chatOpen: false,
    peerDisconnected: false,
    peerDisconnectReason: null,
    peerTabHidden: false,
    hostAwayBannerVisible: false,
    errorMessage: null,
    connectionLost: false,
    confirmResignOpen: false,
    confirmKickOpen: false,
    loading: false,
    revealBannerText: null,
    finishedSnapshot: null,
    rematchCountdownSec: 0,
    roomCleanedUp: false,
    rematchBusy: false,
  });
  if (noticeMessage) {
    showNoticeToast(noticeMessage);
  }
}

function hardSyncFromMatch(match: MatchDoc): void {
  if (animSafetyTimer) {
    clearTimeout(animSafetyTimer);
    animSafetyTimer = null;
  }
  clearCaptureFlightTimers();
  rendererRef?.cancelAnimations();

  const s = useOnlineStore.getState();
  const gameMode = resolveOnlineGameMode(match.gameMode ?? s.room?.gameMode);

  let lastMove: Move | null = null;
  if (match.lastMove) {
    try {
      lastMove = ucciToMove(`${match.lastMove.from}${match.lastMove.to}`);
    } catch {
      lastMove = null;
    }
  }

  if (gameMode === 'banqi') {
    onlineGame = null;
    onlineIdGrid = new Array(90).fill(null);
    try {
      onlineBanqiGame = deserializeBanqiGame(match.board);
    } catch {
      useOnlineStore.setState({
        connectionLost: true,
        errorMessage: 'Không thể đọc trạng thái bàn cờ Cờ Úp.',
      });
      return;
    }
    localPly = match.ply;

    const captured = computeCapturedFromBanqi(onlineBanqiGame);
    const turn = onlineColorToRuleColor(match.currentTurn);
    const status = onlineBanqiGame.status();

    if (rendererRef) {
      rendererRef.setPerspective(s.myColor ?? 'w');
      rendererRef.syncBoard(toBanqiRenderItems(onlineBanqiGame), false);
      rendererRef.setSelection(null, [], () => false);
      rendererRef.setLastMove(lastMove);
    }

    useOnlineStore.setState({
      turn,
      selectedSquare: null,
      legalMovesForSelected: [],
      inCheck: status.inCheck,
      checkingSquares: status.inCheck ? onlineBanqiGame.getCheckingSquares(turn) : [],
      capturedByRed: captured.byRed,
      capturedByBlack: captured.byBlack,
      isAnimating: false,
      activeCaptureFlight: null,
      pendingCaptureTray: null,
      justArrivedTray: null,
      revealBannerText: null,
    });

    syncCheckMarkers();
    updateRendererLock();
    return;
  }

  onlineBanqiGame = null;
  onlineGame = new XiangqiGame(match.board);
  onlineIdGrid = buildXiangqiIdGrid(onlineGame.getPosition().board);
  localPly = match.ply;

  const captured = computeCapturedFromFen(match.board);
  const turn = onlineColorToRuleColor(match.currentTurn);
  const status = onlineGame.status();

  if (rendererRef) {
    rendererRef.setPerspective(s.myColor ?? 'w');
    rendererRef.syncBoard(toRenderItems(onlineGame.getPosition().board, onlineIdGrid), false);
    rendererRef.setSelection(null, [], () => false);
    rendererRef.setLastMove(lastMove);
  }

  useOnlineStore.setState({
    turn,
    selectedSquare: null,
    legalMovesForSelected: [],
    inCheck: status.inCheck,
    checkingSquares: status.inCheck ? onlineGame.getCheckingSquares(turn) : [],
    capturedByRed: captured.byRed,
    capturedByBlack: captured.byBlack,
    isAnimating: false,
    activeCaptureFlight: null,
    pendingCaptureTray: null,
    justArrivedTray: null,
    revealBannerText: null,
  });

  syncCheckMarkers();
  updateRendererLock();
}

function applyIncrementalMatchUpdate(match: MatchDoc): void {
  const gameMode = resolveOnlineGameMode(match.gameMode ?? useOnlineStore.getState().room?.gameMode);

  if (gameMode === 'banqi') {
    if (!onlineBanqiGame || !match.lastMove || match.ply !== localPly + 1) {
      hardSyncFromMatch(match);
      return;
    }

    let move: Move;
    try {
      move = ucciToMove(`${match.lastMove.from}${match.lastMove.to}`);
    } catch {
      hardSyncFromMatch(match);
      return;
    }

    if (!onlineBanqiGame.isLegal(move)) {
      hardSyncFromMatch(match);
      return;
    }

    const record = onlineBanqiGame.move(move);
    localPly = match.ply;

    if (computeBanqiPositionHash(onlineBanqiGame) !== match.positionHash) {
      hardSyncFromMatch(match);
      return;
    }

    const captured = computeCapturedFromBanqi(onlineBanqiGame);
    const turn = onlineColorToRuleColor(match.currentTurn);
    const prevHistory = useOnlineStore.getState().moveHistory;
    const entry: DisplayMoveEntry = {
      ply: match.ply,
      color: record.color,
      ucci: record.ucci,
      notation: record.notation,
      check: record.check,
      revealedType: record.revealedType,
    };

    if (record.revealedType) {
      const sideLabel = record.color === 'w' ? 'Đỏ' : 'Đen';
      showRevealToast(`${sideLabel} lật được quân ${PIECE_VN_MAP[record.revealedType]}`);
    }

    useOnlineStore.setState({
      turn,
      selectedSquare: null,
      legalMovesForSelected: [],
      moveHistory: [...prevHistory, entry],
      capturedByRed: captured.byRed,
      capturedByBlack: captured.byBlack,
      isAnimating: Boolean(rendererRef),
    });

    rendererRef?.setSelection(null, [], () => false);
    rendererRef?.setLastMove(record.move);

    syncSoundEnabled();
    if (!rendererRef) {
      if (record.check) soundManager.playCheck();
      else if (record.wasHiddenMove) soundManager.playFlip();
      else if (record.captured) soundManager.playCapture();
      else soundManager.playMove();
      syncCheckMarkers();
      updateRendererLock();
      return;
    }

    updateRendererLock();
    const capInfo = record.captured;
    if (capInfo) {
      useOnlineStore.setState({
        pendingCaptureTray: { attackerColor: record.color, count: 1 },
      });
    }

    if (animSafetyTimer) clearTimeout(animSafetyTimer);
    const finishAnim = () => {
      if (animSafetyTimer) {
        clearTimeout(animSafetyTimer);
        animSafetyTimer = null;
      }
      useOnlineStore.setState({ isAnimating: false });
      syncCheckMarkers();
      updateRendererLock();
    };
    animSafetyTimer = setTimeout(finishAnim, 1800);

    rendererRef.animateMove(
      {
        pieceId: record.movedPieceId,
        from: record.move.from,
        to: record.move.to,
        capturedId: capInfo?.id ?? null,
        flipReveal: record.revealedType
          ? { color: record.color, revealedType: record.revealedType }
          : null,
        soundHooks: {
          onPickup: () => soundManager.playPickup(),
          onFlip: () => {
            if (record.check) soundManager.playCheck();
            else soundManager.playFlip();
          },
          onImpact: () => {
            if (record.check) soundManager.playCheck();
            else soundManager.playCapture();
          },
          onLanding: () => {
            if (record.check) soundManager.playCheck();
            else if (!record.wasHiddenMove && !capInfo) soundManager.playMove();
          },
        },
        onCaptureHandoff: capInfo
          ? (info) => {
              const flightId = ++captureFlightCounter;
              const reduced = useGameStore.getState().settings.reducedMotion;
              useOnlineStore.setState({
                activeCaptureFlight: {
                  id: flightId,
                  attackerColor: record.color,
                  capturedColor: capInfo.color,
                  capturedType: capInfo.actualType,
                  wasHidden: capInfo.wasHidden,
                  startX: info.startX,
                  startY: info.startY,
                  startDiameterPx: info.startDiameterPx,
                  durationMs: reduced ? 160 : 380,
                },
              });
            }
          : undefined,
      },
      finishAnim,
    );
    return;
  }

  if (!onlineGame || !match.lastMove || match.ply !== localPly + 1) {
    hardSyncFromMatch(match);
    return;
  }

  let move: Move;
  try {
    move = ucciToMove(`${match.lastMove.from}${match.lastMove.to}`);
  } catch {
    hardSyncFromMatch(match);
    return;
  }

  if (!onlineGame.isLegal(move)) {
    hardSyncFromMatch(match);
    return;
  }

  const fromIdx = squareIndex(move.from.file, move.from.rank);
  const toIdx = squareIndex(move.to.file, move.to.rank);
  const movingId = onlineIdGrid[fromIdx];
  const capturedId = onlineIdGrid[toIdx];

  if (!movingId) {
    hardSyncFromMatch(match);
    return;
  }

  const record = onlineGame.move(move);
  localPly = match.ply;

  if (onlineGame.fen !== match.board) {
    hardSyncFromMatch(match);
    return;
  }

  onlineIdGrid[toIdx] = movingId;
  onlineIdGrid[fromIdx] = null;

  const captured = computeCapturedFromFen(match.board);
  const turn = onlineColorToRuleColor(match.currentTurn);
  const prevHistory = useOnlineStore.getState().moveHistory;
  const entry: DisplayMoveEntry = {
    ply: match.ply,
    color: record.piece.color,
    ucci: record.ucci,
    notation: record.notation,
    check: record.check,
  };

  useOnlineStore.setState({
    turn,
    selectedSquare: null,
    legalMovesForSelected: [],
    moveHistory: [...prevHistory, entry],
    capturedByRed: captured.byRed,
    capturedByBlack: captured.byBlack,
    isAnimating: Boolean(rendererRef),
  });

  rendererRef?.setSelection(null, [], () => false);
  rendererRef?.setLastMove(record.move);

  syncSoundEnabled();
  if (!rendererRef) {
    if (record.captured) soundManager.playCapture();
    else soundManager.playMove();
    if (record.check) soundManager.playCheck();
    syncCheckMarkers();
    updateRendererLock();
    return;
  }

  updateRendererLock();
  const capturedPiece = record.captured;
  if (capturedPiece) {
    useOnlineStore.setState({
      pendingCaptureTray: { attackerColor: record.piece.color, count: 1 },
    });
  }

  if (animSafetyTimer) clearTimeout(animSafetyTimer);
  const finishAnim = () => {
    if (animSafetyTimer) {
      clearTimeout(animSafetyTimer);
      animSafetyTimer = null;
    }
    useOnlineStore.setState({ isAnimating: false });
    syncCheckMarkers();
    updateRendererLock();
  };
  animSafetyTimer = setTimeout(finishAnim, 1800);

  rendererRef.animateMove(
    {
      pieceId: movingId,
      from: record.move.from,
      to: record.move.to,
      capturedId,
      soundHooks: {
        onPickup: () => soundManager.playPickup(),
        onImpact: () => soundManager.playCapture(),
        onLanding: () => {
          if (!capturedPiece) soundManager.playMove();
          if (record.check) soundManager.playCheck();
        },
      },
      onCaptureHandoff: capturedPiece
        ? (info) => {
            const flightId = ++captureFlightCounter;
            const reduced = useGameStore.getState().settings.reducedMotion;
            useOnlineStore.setState({
              activeCaptureFlight: {
                id: flightId,
                attackerColor: record.piece.color,
                capturedColor: capturedPiece.color,
                capturedType: capturedPiece.type,
                startX: info.startX,
                startY: info.startY,
                startDiameterPx: info.startDiameterPx,
                durationMs: reduced ? 160 : 380,
              },
            });
          }
        : undefined,
    },
    finishAnim,
  );
}

function syncRematchWithAnimation(match: MatchDoc, myColor: Color | null): void {
  if (animSafetyTimer) {
    clearTimeout(animSafetyTimer);
    animSafetyTimer = null;
  }
  if (resetAnimSafetyTimer) {
    clearTimeout(resetAnimSafetyTimer);
    resetAnimSafetyTimer = null;
  }
  clearCaptureFlightTimers();

  const gameMode = resolveOnlineGameMode(match.gameMode ?? useOnlineStore.getState().room?.gameMode);
  const turn = onlineColorToRuleColor(match.currentTurn);

  let nextItems: RenderPieceItem[] = [];
  if (gameMode === 'banqi') {
    onlineGame = null;
    onlineIdGrid = new Array(90).fill(null);
    try {
      onlineBanqiGame = deserializeBanqiGame(match.board);
    } catch {
      hardSyncFromMatch(match);
      return;
    }
    localPly = match.ply;
    nextItems = toBanqiRenderItems(onlineBanqiGame);
  } else {
    onlineBanqiGame = null;
    onlineGame = new XiangqiGame(match.board);
    onlineIdGrid = buildXiangqiIdGrid(onlineGame.getPosition().board);
    localPly = match.ply;
    nextItems = toRenderItems(onlineGame.getPosition().board, onlineIdGrid);
  }

  localTurnObservedForPly = match.ply;
  localTurnObservedAtMs = Date.now();

  if (!rendererRef) {
    useOnlineStore.setState({
      turn,
      isAnimating: false,
      isResetAnimating: false,
    });
    syncCheckMarkers();
    updateRendererLock();
    return;
  }

  useOnlineStore.setState({
    turn,
    isAnimating: false,
    isResetAnimating: true,
  });
  updateRendererLock();

  let done = false;
  const finishReset = () => {
    if (done) return;
    done = true;
    if (resetAnimSafetyTimer) {
      clearTimeout(resetAnimSafetyTimer);
      resetAnimSafetyTimer = null;
    }
    useOnlineStore.setState({ isResetAnimating: false });
    syncCheckMarkers();
    updateRendererLock();
  };

  resetAnimSafetyTimer = setTimeout(finishReset, 1800);

  rendererRef.playShuffleResetAnimation(nextItems, {
    mode: gameMode,
    nextPerspective: myColor ?? 'w',
    onShuffleStart: () => {
      syncSoundEnabled();
      soundManager.playShuffle();
    },
    onComplete: finishReset,
  });
}

function handleMatchSnapshot(match: MatchDoc | null): void {
  const s = useOnlineStore.getState();
  if (!s.active || !s.uid) return;

  if (!match) {
    if (s.phase === 'finished') {
      markRoomCleanedUpLocally();
      return;
    }
    if (s.room && s.room.hostUid === s.uid && s.room.status === 'waiting') {
      return;
    }
    useOnlineStore.setState({
      connectionLost: true,
      errorMessage: 'Ván đấu đã kết thúc hoặc bị đóng bởi đối thủ.',
    });
    return;
  }

  const myColor = resolveMyColor(match, s.uid);
  const incomingRound = typeof match.round === 'number' ? match.round : 1;
  const isRematchReset =
    incomingRound > localRound ||
    (s.phase === 'finished' && match.result.status === 'playing' && match.ply === 0);

  if (isRematchReset) {
    stopRematchCountdown();
    localRound = incomingRound;
    localPly = -1;
    localRematchDeadlineMs = null;
    timeoutClaimedForPly = -1;
    lastSeenChatCount = 0;
    chatInitialized = false;
    useOnlineStore.setState({
      selectedSquare: null,
      legalMovesForSelected: [],
      inCheck: false,
      checkingSquares: [],
      capturedByRed: [],
      capturedByBlack: [],
      activeCaptureFlight: null,
      pendingCaptureTray: null,
      justArrivedTray: null,
      revealBannerText: null,
      moveHistory: [],
      finishedSnapshot: null,
      rematchCountdownSec: 0,
      roomCleanedUp: false,
      rematchBusy: false,
      peerDisconnected: false,
      peerDisconnectReason: null,
      chatMessages: [],
      unreadChatCount: 0,
    });
    showWarningAlert(
      'info',
      `Ván ${incomingRound} bắt đầu!`,
      `Hai bên đã đổi màu quân (${myColor === 'w' ? 'bạn cầm Quân Đỏ đi trước' : 'bạn cầm Quân Đen'}).`,
    );
  }

  const phase: OnlinePhase = match.result.status === 'playing' ? 'playing' : 'finished';
  const prevResult = s.match?.result.status;
  const now = Date.now();

  if (phase === 'playing' && match.ply !== localTurnObservedForPly) {
    localTurnObservedForPly = match.ply;
    localTurnObservedAtMs = now;
  }

  const room = s.room;
  const tc = room?.timeControl ?? ONLINE_TIME_PRESETS['15m_0s'].timeControl;
  const turnOverride =
    localTurnObservedForPly === match.ply ? localTurnObservedAtMs : null;
  const clockSnapshot = computeLiveOnlineClock(
    match.clock,
    match.currentTurn,
    tc,
    phase === 'playing',
    now,
    turnOverride,
  );

  const updatedRoom: RoomDoc | null = room
    ? {
        ...room,
        status: phase === 'finished' ? 'finished' : isRematchReset ? 'playing' : room.status,
        round: incomingRound,
        ...(isRematchReset ? { rematchRequestedBy: null, rematchExpiresAt: null } : {}),
      }
    : null;

  if (phase === 'finished') {
    if (prevResult === 'playing' || localRematchDeadlineMs === null) {
      localRematchDeadlineMs = now + REMATCH_TIMEOUT_MS;
    }
    if (updatedRoom?.rematchRequestedBy) {
      localRematchDeadlineMs = Math.max(localRematchDeadlineMs ?? 0, now + 30_000);
    }
  } else {
    localRematchDeadlineMs = null;
  }

  const expiresAt =
    typeof updatedRoom?.rematchExpiresAt === 'number' && updatedRoom.rematchExpiresAt > 0
      ? updatedRoom.rematchExpiresAt
      : localRematchDeadlineMs;

  useOnlineStore.setState({
    match,
    myColor,
    phase,
    clockSnapshot,
    connectionLost: false,
    room: updatedRoom,
    ...(phase === 'finished' && updatedRoom
      ? {
          finishedSnapshot: { match, room: updatedRoom, myColor },
          roomCleanedUp: false,
        }
      : {}),
  });

  maybeLoadOpponentName(match, s.uid);

  if (isRematchReset) {
    syncRematchWithAnimation(match, myColor);
  } else if (localPly < 0 || match.ply > localPly + 1 || match.ply < localPly) {
    hardSyncFromMatch(match);
  } else if (match.ply === localPly + 1) {
    notePeerActivity();
    applyIncrementalMatchUpdate(match);
  } else {
    updateRendererLock();
  }

  if (phase === 'finished') {
    startRematchCountdown(expiresAt);
  }

  if (prevResult === 'playing' && phase === 'finished') {
    syncSoundEnabled();
    const summary = getOnlineResultSummary(match, myColor);
    soundManager.playGameOver(summary.tone === 'win');
    updateRendererLock();
  }
}

function ensureChatSubscription(roomId: string): void {
  if (chatSubId === roomId && chatUnsub) return;
  if (chatUnsub) {
    chatUnsub();
    chatUnsub = null;
  }
  chatSubId = roomId;
  lastSeenChatCount = 0;
  chatInitialized = false;

  chatUnsub = subscribeChat(
    roomId,
    (chat) => {
      const s = useOnlineStore.getState();
      if (!s.active) return;
      const msgs = Array.isArray(chat?.messages) ? chat.messages : [];
      if (!chatInitialized) {
        chatInitialized = true;
        lastSeenChatCount = msgs.length;
        useOnlineStore.setState({
          chatMessages: msgs,
          unreadChatCount: s.chatOpen ? 0 : s.unreadChatCount,
        });
        return;
      }
      const added = Math.max(0, msgs.length - lastSeenChatCount);
      let newFromOpponent = 0;
      if (added > 0 && s.uid) {
        for (const m of msgs.slice(-added)) {
          if (m.senderUid !== s.uid) {
            newFromOpponent++;
          }
        }
        if (newFromOpponent > 0) {
          notePeerActivity();
        }
      }
      lastSeenChatCount = msgs.length;
      useOnlineStore.setState({
        chatMessages: msgs,
        unreadChatCount: s.chatOpen ? 0 : s.unreadChatCount + newFromOpponent,
      });
    },
    () => {
      // Chat is auxiliary; never tear down match on transient chat error
    },
  );
}

function ensureMatchSubscription(roomId: string): void {
  if (matchSubId === roomId && matchUnsub) return;
  if (matchUnsub) {
    matchUnsub();
    matchUnsub = null;
  }
  matchSubId = roomId;

  matchUnsub = subscribeMatch(
    roomId,
    (match) => handleMatchSnapshot(match),
    (err) => {
      useOnlineStore.setState({
        connectionLost: true,
        errorMessage: formatOnlineError(err),
      });
    },
  );
  ensureChatSubscription(roomId);
  startClockTicker();
}

function ensureRoomSubscription(roomId: string): void {
  if (roomSubId === roomId && roomUnsub) return;
  if (roomUnsub) {
    roomUnsub();
    roomUnsub = null;
  }
  roomSubId = roomId;

  roomUnsub = subscribeRoom(
    roomId,
    (room) => {
      const s = useOnlineStore.getState();
      if (!s.active || !s.uid) return;

      if (!room) {
        if (s.phase === 'finished') {
          markRoomCleanedUpLocally();
          return;
        }
        const isHost = s.room?.hostUid === s.uid;
        exitRoomToMenu(
          isHost ? 'Phòng đấu đã được đóng.' : 'Chủ phòng đã rời phòng — phòng đã đóng',
        );
        return;
      }

      const isHost = room.hostUid === s.uid;
      const kicked = Array.isArray(room.kickedUids) && room.kickedUids.includes(s.uid);

      if (!isHost) {
        if (kicked || (room.guestUid !== s.uid && room.status === 'waiting')) {
          exitRoomToMenu('Bạn đã bị chủ phòng mời ra khỏi bàn');
          return;
        }
        if (room.status === 'closed') {
          exitRoomToMenu('Chủ phòng đã rời phòng — phòng đã đóng');
          return;
        }
      }

      syncPeerTrackerFromRoom(roomId, room, s.uid);

      useOnlineStore.setState({
        room,
        connectionLost: false,
        ...(s.phase === 'finished' && s.finishedSnapshot
          ? { finishedSnapshot: { ...s.finishedSnapshot, room } }
          : {}),
      });

      if (room.status === 'finished') {
        if (room.rematchRequestedBy) {
          localRematchDeadlineMs = Math.max(localRematchDeadlineMs ?? 0, Date.now() + 30_000);
        }
        startRematchCountdown(room.rematchExpiresAt);
      }

      if (room.status === 'playing' || room.status === 'finished') {
        ensureMatchSubscription(roomId);
      } else if (room.status === 'waiting' && isHost) {
        if (matchUnsub || chatUnsub) {
          clearMatchAndChatSubscriptions();
          stopClockTicker();
          resetLocalBoardState();
          useOnlineStore.setState({
            phase: 'waiting',
            match: null,
            opponentName: 'Đối thủ',
            moveHistory: [],
            capturedByRed: [],
            capturedByBlack: [],
            chatMessages: [],
            unreadChatCount: 0,
            chatOpen: false,
            peerDisconnected: false,
            peerDisconnectReason: null,
            confirmKickOpen: false,
            confirmResignOpen: false,
            clockSnapshot: EMPTY_CLOCK,
          });
        }
      }

      evaluatePeerPresence();
    },
    (err) => {
      useOnlineStore.setState({
        connectionLost: true,
        errorMessage: formatOnlineError(err),
      });
    },
  );
  startPresenceLifecycle();
}

export const useOnlineStore = create<OnlineStoreState>((set, get) => ({
  active: false,
  phase: 'lobby',
  uid: null,
  displayName: loadSavedDisplayName(),
  opponentName: 'Đối thủ',
  roomId: null,
  room: null,
  match: null,
  myColor: null,
  initialTab: 'create',
  initialGameMode: 'xiangqi',
  prefillCode: '',

  selectedSquare: null,
  legalMovesForSelected: [],
  turn: 'w',
  inCheck: false,
  checkingSquares: [],
  moveHistory: [],
  capturedByRed: [],
  capturedByBlack: [],

  activeCaptureFlight: null,
  pendingCaptureTray: null,
  justArrivedTray: null,
  hoveredPieceTooltip: null,
  revealBannerText: null,

  chatMessages: [],
  unreadChatCount: 0,
  chatOpen: false,
  lastChatSentAt: 0,

  peerDisconnected: false,
  peerDisconnectReason: null,
  peerTabHidden: false,
  hostAwayBannerVisible: false,

  isAnimating: false,
  isResetAnimating: false,
  isSubmittingMove: false,
  loading: false,
  warningAlert: null,
  errorMessage: null,
  noticeToast: null,
  connectionLost: false,
  confirmResignOpen: false,
  confirmKickOpen: false,
  clockSnapshot: EMPTY_CLOCK,
  finishedSnapshot: null,
  rematchCountdownSec: 0,
  roomCleanedUp: false,
  rematchBusy: false,

  bootstrapFromUrlOrSession() {
    if (bootstrapStarted || typeof window === 'undefined') return;
    bootstrapStarted = true;

    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      const code = normalizeRoomCode(roomParam);
      if (code.length >= 4) {
        set({
          active: true,
          phase: 'lobby',
          initialTab: 'join',
          prefillCode: code,
          loading: true,
          errorMessage: null,
        });
        void get().joinExistingRoom(code);
        return;
      }
      clearRoomQueryParam();
    }

    const savedRoomId = loadSessionRoomId();
    if (!savedRoomId) return;

    set({ active: true, loading: true, errorMessage: null });
    void reconnectRoom(savedRoomId)
      .then((res) => {
        if (!res) {
          saveSessionRoomId(null);
          clearRoomQueryParam();
          set({ active: false, loading: false, phase: 'lobby' });
          return;
        }
        resetLocalBoardState();
        const isPlaying = res.room.status === 'playing' && res.match;
        const isFinished = res.room.status === 'finished' && res.match;
        set({
          active: true,
          loading: false,
          uid: res.uid,
          displayName: res.displayName,
          roomId: res.roomId,
          room: res.room,
          match: res.match,
          myColor: res.match
            ? resolveMyColor(res.match, res.uid)
            : onlineColorToRuleColor(
                res.room.hostUid === res.uid
                  ? res.room.hostColor
                  : res.room.hostColor === 'red'
                    ? 'black'
                    : 'red',
              ),
          phase: isFinished ? 'finished' : isPlaying ? 'playing' : 'waiting',
          moveHistory: [],
        });
        ensureRoomSubscription(res.roomId);
        if (res.match) {
          handleMatchSnapshot(res.match);
          ensureMatchSubscription(res.roomId);
        }
      })
      .catch((err) => {
        saveSessionRoomId(null);
        clearRoomQueryParam();
        set({
          active: true,
          loading: false,
          phase: 'lobby',
          errorMessage: formatOnlineError(err),
        });
      });
  },

  openOnlineLobby(opts) {
    set({
      active: true,
      phase: 'lobby',
      initialTab: opts?.tab ?? 'create',
      initialGameMode: opts?.gameMode ?? 'xiangqi',
      prefillCode: opts?.prefillCode ?? '',
      errorMessage: null,
      connectionLost: false,
    });
    void ensureAnonymousAuth(get().displayName || undefined)
      .then(({ uid, displayName }) => {
        if (!get().uid) {
          set({ uid, displayName });
        }
      })
      .catch(() => {
        // Defer error display until user creates/joins a room
      });
  },

  closeOnlineMode(notice) {
    exitRoomToMenu(notice);
  },

  setDisplayName(name) {
    const trimmed = name.slice(0, 24);
    set({ displayName: trimmed });
    if (trimmed.trim()) saveDisplayName(trimmed);
  },

  clearError() {
    set({ errorMessage: null });
  },

  dismissWarning() {
    if (warningTimer) {
      clearTimeout(warningTimer);
      warningTimer = null;
    }
    set({ warningAlert: null });
  },

  dismissNoticeToast() {
    if (noticeTimer) {
      clearTimeout(noticeTimer);
      noticeTimer = null;
    }
    set({ noticeToast: null });
  },

  setConfirmResignOpen(open) {
    set({ confirmResignOpen: open, confirmKickOpen: open ? false : get().confirmKickOpen });
  },

  setConfirmKickOpen(open) {
    set({ confirmKickOpen: open, confirmResignOpen: open ? false : get().confirmResignOpen });
  },

  setChatOpen(open) {
    set({
      chatOpen: open,
      unreadChatCount: open ? 0 : get().unreadChatCount,
    });
  },

  async createNewRoom({ hostColor, timeControl, gameMode }) {
    set({ loading: true, errorMessage: null, connectionLost: false });
    try {
      const { roomId, uid, displayName, room } = await createRoom({
        hostColor,
        timeControl,
        gameMode: resolveOnlineGameMode(gameMode ?? get().initialGameMode),
        displayName: get().displayName,
      });
      resetLocalBoardState();
      saveSessionRoomId(roomId);
      set({
        active: true,
        phase: 'waiting',
        uid,
        displayName,
        opponentName: 'Đối thủ',
        roomId,
        room,
        match: null,
        myColor: onlineColorToRuleColor(hostColor),
        moveHistory: [],
        capturedByRed: [],
        capturedByBlack: [],
        chatMessages: [],
        unreadChatCount: 0,
        chatOpen: false,
        peerDisconnected: false,
        peerDisconnectReason: null,
        loading: false,
        clockSnapshot: EMPTY_CLOCK,
      });
      ensureRoomSubscription(roomId);
    } catch (err) {
      set({ loading: false, errorMessage: formatOnlineError(err) });
    }
  },

  async joinExistingRoom(rawCode) {
    set({ loading: true, errorMessage: null, connectionLost: false });
    try {
      const { roomId, uid, displayName, room, match } = await joinRoom(
        rawCode,
        get().displayName,
      );
      resetLocalBoardState();
      saveSessionRoomId(roomId);
      const myColor = match
        ? resolveMyColor(match, uid)
        : onlineColorToRuleColor(
            room.hostUid === uid
              ? room.hostColor
              : room.hostColor === 'red'
                ? 'black'
                : 'red',
          );
      set({
        active: true,
        uid,
        displayName,
        opponentName: 'Đối thủ',
        roomId,
        room,
        match,
        myColor,
        moveHistory: [],
        chatMessages: [],
        unreadChatCount: 0,
        peerDisconnected: false,
        peerDisconnectReason: null,
        phase: match
          ? match.result.status === 'playing'
            ? 'playing'
            : 'finished'
          : 'waiting',
        loading: false,
      });
      ensureRoomSubscription(roomId);
      if (match) {
        handleMatchSnapshot(match);
        ensureMatchSubscription(roomId);
      }
    } catch (err) {
      saveSessionRoomId(null);
      clearRoomQueryParam();
      set({
        loading: false,
        phase: 'lobby',
        errorMessage: formatOnlineError(err),
      });
    }
  },

  async cancelWaitingRoom() {
    const { roomId, uid } = get();
    clearAllSubscriptions();
    stopClockTicker();
    stopPresenceLifecycle();
    saveSessionRoomId(null);
    clearRoomQueryParam();
    resetLocalBoardState();
    set({
      phase: 'lobby',
      roomId: null,
      room: null,
      match: null,
      chatMessages: [],
      unreadChatCount: 0,
      peerDisconnected: false,
      peerDisconnectReason: null,
      errorMessage: null,
      loading: false,
    });
    if (roomId && uid) {
      await cleanupRoom(roomId, uid);
    }
  },

  async leaveMatch(opts) {
    const { roomId, uid, room, phase } = get();
    clearAllSubscriptions();
    stopClockTicker();
    stopPresenceLifecycle();
    stopRematchCountdown();
    saveSessionRoomId(null);
    clearRoomQueryParam();
    resetLocalBoardState();

    if (roomId && uid && room) {
      const isHost = room.hostUid === uid;
      if (opts?.cleanup || phase === 'finished') {
        await cleanupFinishedRoomData(roomId);
      } else if (isHost) {
        await leaveRoomAsHost(roomId);
      } else {
        await leaveRoomAsGuest(roomId, room.status, room.hostColor);
      }
    }

    if (opts?.returnToLobby) {
      const lastMode = resolveOnlineGameMode(
        get().match?.gameMode ?? get().finishedSnapshot?.match.gameMode ?? room?.gameMode,
      );
      set({
        active: true,
        phase: 'lobby',
        initialTab: 'create',
        initialGameMode: lastMode,
        roomId: null,
        room: null,
        match: null,
        myColor: null,
        moveHistory: [],
        capturedByRed: [],
        capturedByBlack: [],
        chatMessages: [],
        unreadChatCount: 0,
        chatOpen: false,
        peerDisconnected: false,
        peerDisconnectReason: null,
        errorMessage: null,
        connectionLost: false,
        confirmResignOpen: false,
        confirmKickOpen: false,
        loading: false,
        isResetAnimating: false,
        revealBannerText: null,
        finishedSnapshot: null,
        rematchCountdownSec: 0,
        roomCleanedUp: false,
        rematchBusy: false,
      });
    } else {
      exitRoomToMenu();
    }
  },

  async kickCurrentGuest() {
    const { roomId, uid, room } = get();
    set({ confirmKickOpen: false });
    if (!roomId || !uid || !room || room.hostUid !== uid || !room.guestUid) return;
    try {
      await kickGuest(roomId, room.guestUid);
      showWarningAlert('info', 'Đã mời người chơi rời phòng', 'Phòng đã quay lại trạng thái chờ đối thủ mới.');
    } catch (err) {
      set({ errorMessage: formatOnlineError(err) });
    }
  },

  async resolveDisconnectedGuest(mode) {
    const { roomId, uid, room } = get();
    if (!roomId || !uid || !room || room.hostUid !== uid) return;
    try {
      await evictDisconnectedGuest(roomId, mode, room.hostColor);
      set({ peerDisconnected: false, peerDisconnectReason: null });
    } catch (err) {
      set({ errorMessage: formatOnlineError(err) });
    }
  },

  continueWaitingForHost() {
    const { roomId, room, uid } = get();
    if (roomId && room && uid) {
      syncPeerTrackerFromRoom(roomId, room, uid, true);
    }
    set({ hostAwayBannerVisible: false });
  },

  async sendChat(text) {
    const { roomId, uid, displayName, lastChatSentAt, room } = get();
    if (!roomId || !uid) return;
    const cleaned = text.trim();
    if (!cleaned) return;
    const now = Date.now();
    if (now - lastChatSentAt < CHAT_COOLDOWN_MS) return;

    set({ lastChatSentAt: now });
    try {
      await sendChatMessage(roomId, uid, displayName || 'Kỳ thủ', cleaned);
      if (room) {
        void sendPresenceHeartbeat(roomId, room.hostUid === uid).catch(() => undefined);
      }
    } catch (err) {
      showWarningAlert('warning', 'Không gửi được tin nhắn', formatOnlineError(err));
    }
  },

  attachRenderer(renderer) {
    rendererRef = renderer;
    if (!renderer) return;

    const s = get();
    const settings = useGameStore.getState().settings;
    renderer.setPerspective(s.myColor ?? 'w');
    renderer.setCameraAngle(settings.cameraAngle);
    renderer.setQuality(settings.graphicsQuality);
    renderer.setReducedMotion(settings.reducedMotion);

    if (s.match) {
      const gameMode = resolveOnlineGameMode(s.match.gameMode ?? s.room?.gameMode);
      if (gameMode === 'banqi') {
        if (!onlineBanqiGame) {
          try {
            onlineBanqiGame = deserializeBanqiGame(s.match.board);
            onlineGame = null;
            localPly = s.match.ply;
          } catch {
            onlineBanqiGame = null;
          }
        }
        if (onlineBanqiGame) {
          renderer.syncBoard(toBanqiRenderItems(onlineBanqiGame), true);
        }
      } else {
        if (!onlineGame) {
          onlineGame = new XiangqiGame(s.match.board);
          onlineBanqiGame = null;
          onlineIdGrid = buildXiangqiIdGrid(onlineGame.getPosition().board);
          localPly = s.match.ply;
        }
        renderer.syncBoard(toRenderItems(onlineGame.getPosition().board, onlineIdGrid), true);
      }
      if (s.match.lastMove) {
        try {
          renderer.setLastMove(ucciToMove(`${s.match.lastMove.from}${s.match.lastMove.to}`));
        } catch {
          renderer.setLastMove(null);
        }
      }
      syncCheckMarkers();
    }
    updateRendererLock();
  },

  syncRendererSettings(settings) {
    soundManager.setEnabled(settings.soundEnabled);
    rendererRef?.setCameraAngle(settings.cameraAngle);
    rendererRef?.setQuality(settings.graphicsQuality);
    rendererRef?.setReducedMotion(settings.reducedMotion);
  },

  handleSquareSelect(sq) {
    const s = get();
    if (
      (!onlineGame && !onlineBanqiGame) ||
      s.phase !== 'playing' ||
      s.match?.result.status !== 'playing' ||
      s.isAnimating ||
      s.isResetAnimating ||
      s.isSubmittingMove ||
      s.myColor === null ||
      s.turn !== s.myColor
    ) {
      return false;
    }

    syncSoundEnabled();
    soundManager.unlock();

    if (onlineBanqiGame) {
      const view = onlineBanqiGame.getPublicView();
      const piece = view.board[squareIndex(sq.file, sq.rank)];

      if (s.selectedSquare) {
        if (s.selectedSquare.file === sq.file && s.selectedSquare.rank === sq.rank) {
          set({ selectedSquare: null, legalMovesForSelected: [] });
          rendererRef?.setSelection(null, [], () => false);
          return false;
        }
        const matched = s.legalMovesForSelected.find(
          (m) => m.to.file === sq.file && m.to.rank === sq.rank,
        );
        if (matched) {
          get().handleMoveAttempt(matched);
          return true;
        }
        if (!piece || piece.color !== s.myColor) {
          get().handleMoveAttempt({ from: s.selectedSquare, to: sq });
          return false;
        }
      }

      if (piece && piece.color === s.myColor) {
        const legal = onlineBanqiGame.legalMovesFrom(sq);
        set({ selectedSquare: sq, legalMovesForSelected: legal });
        rendererRef?.setSelection(
          sq,
          legal,
          (target) => view.board[squareIndex(target.file, target.rank)] !== null,
        );
        soundManager.playSelect();
        return true;
      }

      set({ selectedSquare: null, legalMovesForSelected: [] });
      rendererRef?.setSelection(null, [], () => false);
      return false;
    }

    const activeXiangqi = onlineGame!;
    const pos = activeXiangqi.getPosition();
    const piece = pos.board[squareIndex(sq.file, sq.rank)];

    if (s.selectedSquare) {
      if (s.selectedSquare.file === sq.file && s.selectedSquare.rank === sq.rank) {
        set({ selectedSquare: null, legalMovesForSelected: [] });
        rendererRef?.setSelection(null, [], () => false);
        return false;
      }
      const matched = s.legalMovesForSelected.find(
        (m) => m.to.file === sq.file && m.to.rank === sq.rank,
      );
      if (matched) {
        get().handleMoveAttempt(matched);
        return true;
      }
      if (!piece || piece.color !== s.myColor) {
        get().handleMoveAttempt({ from: s.selectedSquare, to: sq });
        return false;
      }
    }

    if (piece && piece.color === s.myColor) {
      const legal = activeXiangqi.legalMovesFrom(sq);
      set({ selectedSquare: sq, legalMovesForSelected: legal });
      rendererRef?.setSelection(
        sq,
        legal,
        (target) => pos.board[squareIndex(target.file, target.rank)] !== null,
      );
      soundManager.playSelect();
      return true;
    }

    set({ selectedSquare: null, legalMovesForSelected: [] });
    rendererRef?.setSelection(null, [], () => false);
    return false;
  },

  handleMoveAttempt(move) {
    const s = get();
    if (
      (!onlineGame && !onlineBanqiGame) ||
      !s.roomId ||
      !s.uid ||
      !s.room ||
      !s.match ||
      s.phase !== 'playing' ||
      s.match.result.status !== 'playing' ||
      s.isAnimating ||
      s.isResetAnimating ||
      s.isSubmittingMove
    ) {
      return;
    }

    if (s.myColor === null || s.turn !== s.myColor) {
      showWarningAlert('info', 'Chưa đến lượt', 'Vui lòng chờ đối thủ hoàn thành nước đi.');
      return;
    }

    const validation = onlineBanqiGame
      ? onlineBanqiGame.validateMove(move)
      : onlineGame!.validateMove(move);
    if (!validation.valid) {
      syncSoundEnabled();
      soundManager.playClockWarning(true);
      const isCheckErr =
        validation.code === 'still-in-check' ||
        validation.code === 'self-check' ||
        validation.code === 'flying-general';
      showWarningAlert(
        isCheckErr ? 'error' : 'warning',
        validation.title ?? 'Nước đi không hợp lệ',
        validation.message ?? 'Vui lòng chọn nước đi hợp lệ khác.',
      );
      return;
    }

    const expectedPly = s.match.ply;
    const clientElapsedMs =
      localTurnObservedForPly === expectedPly && localTurnObservedAtMs !== null
        ? Math.max(0, Date.now() - localTurnObservedAtMs)
        : undefined;
    set({
      isSubmittingMove: true,
      selectedSquare: null,
      legalMovesForSelected: [],
      errorMessage: null,
    });
    rendererRef?.setSelection(null, [], () => false);
    updateRendererLock();

    void submitOnlineMove(s.roomId, s.uid, expectedPly, move, s.room.timeControl, clientElapsedMs)
      .then(({ match }) => {
        set({ isSubmittingMove: false });
        if (s.roomId && s.room && s.uid) {
          void sendPresenceHeartbeat(s.roomId, s.room.hostUid === s.uid).catch(() => undefined);
        }
        handleMatchSnapshot(match);
      })
      .catch((err) => {
        set({
          isSubmittingMove: false,
          errorMessage: formatOnlineError(err),
        });
        showWarningAlert('warning', 'Không thể gửi nước đi', formatOnlineError(err));
        updateRendererLock();
      });
  },

  handlePieceHover(info) {
    if (!info || (!onlineGame && !onlineBanqiGame)) {
      if (get().hoveredPieceTooltip !== null) {
        set({ hoveredPieceTooltip: null });
      }
      return;
    }
    const sqIdx = squareIndex(info.square.file, info.square.rank);
    if (onlineBanqiGame) {
      const piece = onlineBanqiGame.getPublicView().board[sqIdx];
      if (!piece) {
        set({ hoveredPieceTooltip: null });
        return;
      }
      const sideLabel = piece.color === 'w' ? 'Đỏ' : 'Đen';
      if (piece.revealed && piece.actualType) {
        set({
          hoveredPieceTooltip: {
            label: `${PIECE_VN_MAP[piece.actualType]} (${sideLabel})`,
            sublabel:
              piece.actualType === 'a' || piece.actualType === 'b'
                ? 'Đã mở · Được phép qua sông'
                : 'Đã mở',
            clientX: info.clientX,
            clientY: info.clientY,
          },
        });
      } else {
        set({
          hoveredPieceTooltip: {
            label: `Quân Úp (${sideLabel})`,
            sublabel: `Đi nước đầu theo luật ${PIECE_VN_MAP[piece.slotType]}`,
            clientX: info.clientX,
            clientY: info.clientY,
          },
        });
      }
      return;
    }
    const piece = onlineGame!.getPosition().board[sqIdx];
    if (!piece) {
      set({ hoveredPieceTooltip: null });
      return;
    }
    set({
      hoveredPieceTooltip: {
        label: `${PIECE_VN_MAP[piece.type]} (${piece.color === 'w' ? 'Đỏ' : 'Đen'})`,
        clientX: info.clientX,
        clientY: info.clientY,
      },
    });
  },

  handleLockedBoardClick() {
    const s = get();
    if (s.phase === 'playing' && s.match?.result.status === 'playing' && s.myColor !== s.turn) {
      showWarningAlert('info', 'Lượt của đối thủ', 'Hãy chờ đối thủ đi xong nước của họ.');
    }
  },

  completeCaptureFlight(flightId) {
    const s = get();
    if (!s.activeCaptureFlight || s.activeCaptureFlight.id !== flightId) return;
    const attacker = s.activeCaptureFlight.attackerColor;
    const tray = attacker === 'w' ? s.capturedByRed : s.capturedByBlack;
    const arrivedIdx = Math.max(0, tray.length - 1);

    syncSoundEnabled();
    soundManager.playTrayArrive();

    set({
      activeCaptureFlight: null,
      pendingCaptureTray: null,
      justArrivedTray: { attackerColor: attacker, index: arrivedIdx },
    });

    clearCaptureFlightTimers();
    traySettleTimer = setTimeout(() => {
      if (get().justArrivedTray?.index === arrivedIdx) {
        set({ justArrivedTray: null });
      }
    }, 340);
  },

  async sendDrawOffer() {
    const { roomId, uid, match } = get();
    if (!roomId || !uid || !match || match.result.status !== 'playing') return;
    try {
      await offerOnlineDraw(roomId, uid);
      showWarningAlert('info', 'Đã gửi lời xin hòa', 'Đang chờ đối thủ phản hồi.');
    } catch (err) {
      set({ errorMessage: formatOnlineError(err) });
    }
  },

  async respondDraw(accept) {
    const { roomId, uid, match } = get();
    if (!roomId || !uid || !match || match.result.status !== 'playing') return;
    try {
      await respondOnlineDraw(roomId, uid, accept);
    } catch (err) {
      set({ errorMessage: formatOnlineError(err) });
    }
  },

  async resignMatch() {
    const { roomId, uid } = get();
    set({ confirmResignOpen: false });
    if (!roomId || !uid) return;
    try {
      await resignOnlineMatch(roomId, uid);
    } catch (err) {
      set({ errorMessage: formatOnlineError(err) });
    }
  },

  async requestRematchAction() {
    const { roomId, uid, roomCleanedUp } = get();
    if (!roomId || !uid || roomCleanedUp) return;
    set({ rematchBusy: true });
    try {
      await requestRematch(roomId, uid);
      set({ rematchBusy: false });
    } catch (err) {
      set({ rematchBusy: false });
      markRoomCleanedUpLocally();
      showWarningAlert('info', 'Không thể tái đấu', formatOnlineError(err));
    }
  },

  async cancelRematchAction() {
    const { roomId, uid, roomCleanedUp } = get();
    if (!roomId || !uid || roomCleanedUp) return;
    set({ rematchBusy: true });
    try {
      await cancelRematchRequest(roomId, uid);
    } catch {
      // Ignore if room already cleaned
    } finally {
      set({ rematchBusy: false });
    }
  },

  async acceptRematchAction() {
    const { roomId, uid, roomCleanedUp } = get();
    if (!roomId || !uid || roomCleanedUp) return;
    set({ rematchBusy: true });
    try {
      const nextMatch = await acceptRematch(roomId, uid);
      set({ rematchBusy: false });
      handleMatchSnapshot(nextMatch);
    } catch (err) {
      set({ rematchBusy: false });
      markRoomCleanedUpLocally();
      showWarningAlert('info', 'Không thể bắt đầu ván mới', formatOnlineError(err));
    }
  },

  async declineRematchAction() {
    const { roomId, roomCleanedUp } = get();
    if (!roomId || roomCleanedUp) return;
    markRoomCleanedUpLocally();
    await cleanupFinishedRoomData(roomId);
  },

  async quickCreateNewRoomAfterFinish() {
    const s = get();
    const prevRoom = s.room ?? s.finishedSnapshot?.room ?? null;
    const prevMatch = s.match ?? s.finishedSnapshot?.match ?? null;
    const gameMode = resolveOnlineGameMode(prevMatch?.gameMode ?? prevRoom?.gameMode);
    const hostColor: OnlineColor = prevRoom?.hostColor ?? 'red';
    const timeControl = prevRoom?.timeControl ?? ONLINE_TIME_PRESETS['15m_0s'].timeControl;

    clearAllSubscriptions();
    stopClockTicker();
    stopPresenceLifecycle();
    stopRematchCountdown();
    saveSessionRoomId(null);
    clearRoomQueryParam();
    resetLocalBoardState();

    set({
      active: true,
      phase: 'lobby',
      initialTab: 'create',
      initialGameMode: gameMode,
      roomId: null,
      room: null,
      match: null,
      myColor: null,
      moveHistory: [],
      capturedByRed: [],
      capturedByBlack: [],
      chatMessages: [],
      unreadChatCount: 0,
      chatOpen: false,
      peerDisconnected: false,
      peerDisconnectReason: null,
      errorMessage: null,
      connectionLost: false,
      confirmResignOpen: false,
      confirmKickOpen: false,
      isResetAnimating: false,
      revealBannerText: null,
      finishedSnapshot: null,
      rematchCountdownSec: 0,
      roomCleanedUp: false,
      rematchBusy: false,
    });

    await get().createNewRoom({ hostColor, timeControl, gameMode });
  },
}));

export function getOnlineResultSummary(match: MatchDoc, myColor: Color | null): {
  title: string;
  tone: 'win' | 'loss' | 'draw';
} {
  if (match.result.status === 'draw') {
    return { title: 'Ván cờ hòa!', tone: 'draw' };
  }
  const winnerColor: Color = match.result.status === 'red_win' ? 'w' : 'b';
  if (myColor === null) {
    return {
      title: winnerColor === 'w' ? 'Quân Đỏ thắng' : 'Quân Đen thắng',
      tone: 'draw',
    };
  }
  return winnerColor === myColor
    ? { title: 'Chiến thắng!', tone: 'win' }
    : { title: 'Bạn đã thua', tone: 'loss' };
}

export { oppositeColor };
