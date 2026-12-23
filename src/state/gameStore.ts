import { create } from 'zustand';
import { SoundManager } from '../audio/SoundManager';
import type { DifficultyId } from '../config/aiLevels';
import type { TimeControlId } from '../config/timeControls';
import { BanqiEngineManager } from '../engine/banqi/engineManager';
import type { EngineStatusInfo, SearchScore } from '../engine/types';
import { XiangqiEngineManager } from '../engine/xiangqi/engineManager';
import {
  clearActiveMatch,
  loadActiveMatch,
  loadMatchHistory,
  recordCompletedMatch,
  saveActiveMatch,
  type CompletedMatchRecord,
  type SavedActiveMatch,
} from '../persistence/matchStorage';
import {
  loadSettings,
  saveSettings,
  type CameraAngleMode,
  type GraphicsQuality,
  type UserSettings,
} from '../persistence/settingsStore';
import type { BoardRenderer3D, RenderPieceItem } from '../renderer/BoardRenderer3D';
import { BanqiGame } from '../rules/banqi/game';
import { findBanqiGeneral } from '../rules/banqi/moveGen';
import {
  oppositeColor,
  squareIndex,
  type Color,
  type GameMode,
  type GameStatus,
  type Move,
  type Piece,
  type PieceType,
  type RepetitionRule,
  type Square,
} from '../rules/types';
import { findGeneral, ucciToMove } from '../rules/xiangqi/board';
import { XiangqiGame } from '../rules/xiangqi/game';
import { GameClock, type ClockSnapshot } from '../timer/GameClock';

export interface DisplayMoveEntry {
  ply: number;
  color: Color;
  ucci: string;
  notation: string;
  check: boolean;
  revealedType?: PieceType | null;
}

export interface CapturedTrayItem {
  type: PieceType;
  color: Color;
  wasHidden?: boolean;
}

export interface WarningAlert {
  id: number;
  severity: 'error' | 'warning' | 'info';
  title: string;
  message: string;
}

export interface PieceTooltipInfo {
  label: string;
  sublabel?: string;
  clientX: number;
  clientY: number;
}

export interface ActiveCaptureFlight {
  id: number;
  attackerColor: Color;
  capturedColor: Color;
  capturedType: PieceType;
  wasHidden?: boolean;
  startX: number;
  startY: number;
  startDiameterPx: number;
  durationMs: number;
}

export type ConfirmActionType = 'resign' | 'restart' | 'menu' | null;

interface GameStoreState {
  screen: 'menu' | 'setup' | 'game';
  pendingMode: GameMode;
  mode: GameMode;
  difficulty: DifficultyId;
  playerColor: Color;
  settings: UserSettings;

  savedMatch: SavedActiveMatch | null;
  matchHistory: CompletedMatchRecord[];

  engineStatus: EngineStatusInfo;
  engineTelemetry: {
    depth: number;
    score: SearchScore | null;
    nodes: number;
    nps: number;
  } | null;

  aiThinking: boolean;
  isAnimating: boolean;
  activeCaptureFlight: ActiveCaptureFlight | null;
  pendingCaptureTray: { attackerColor: Color; count: number } | null;
  justArrivedTray: { attackerColor: Color; index: number } | null;
  hintLoading: boolean;
  hintMove: Move | null;
  selectedSquare: Square | null;
  legalMovesForSelected: Move[];
  hoveredPieceTooltip: PieceTooltipInfo | null;

  turn: Color;
  status: GameStatus;
  moveHistory: DisplayMoveEntry[];
  capturedByRed: CapturedTrayItem[];
  capturedByBlack: CapturedTrayItem[];
  canUndo: boolean;
  undoBlockedReason: string | null;
  drawCooldownPly: number;

  paused: boolean;
  checkBannerVisible: boolean;
  checkingSquares: Square[];
  revealBannerText: string | null;
  warningAlert: WarningAlert | null;
  clockSnapshot: ClockSnapshot;

  confirmModal: ConfirmActionType;
  settingsOpen: boolean;
  rulesOpen: boolean;
  rulesSection: string | null;

  openSetup: (mode: GameMode) => void;
  backToMenuFromSetup: () => void;
  startMatch: (opts: {
    mode: GameMode;
    difficulty: DifficultyId;
    playerColor: Color;
    timeControlId?: TimeControlId;
    soundEnabled?: boolean;
    reducedMotion?: boolean;
  }) => void;
  resumeSavedMatch: () => void;
  discardSavedMatch: () => void;
  attachRenderer: (renderer: BoardRenderer3D | null) => void;
  handleSquareSelect: (sq: Square) => boolean;
  handleMoveAttempt: (move: Move) => void;
  handlePieceHover: (info: { square: Square; clientX: number; clientY: number } | null) => void;
  handleLockedBoardClick: () => void;
  completeCaptureFlight: (flightId: number) => void;
  dismissWarning: () => void;
  requestHint: () => void;
  undoLastTurn: () => void;
  offerDraw: () => void;
  togglePause: () => void;
  resignMatch: () => void;
  restartMatch: () => void;
  returnToMenu: () => void;
  toggleSound: () => void;
  toggleCameraAngle: () => void;
  updateSettings: (patch: Partial<UserSettings>) => void;
  setConfirmModal: (action: ConfirmActionType) => void;
  setSettingsOpen: (open: boolean) => void;
  setRulesOpen: (open: boolean, sectionId?: string) => void;
  preloadXiangqiEngine: () => void;
}

const PIECE_VN_MAP: Record<PieceType, string> = {
  k: 'Tướng',
  a: 'Sĩ',
  b: 'Tượng',
  n: 'Mã',
  r: 'Xe',
  c: 'Pháo',
  p: 'Tốt',
};

const initialSettings = loadSettings();
const soundManager = new SoundManager();
soundManager.setEnabled(initialSettings.soundEnabled);

let rendererRef: BoardRenderer3D | null = null;
let xiangqiGame: XiangqiGame | null = null;
let xiangqiIdGrid: (string | null)[] = new Array(90).fill(null);
let banqiGame: BanqiGame | null = null;
let matchGeneration = 0;
let revealBannerTimer: ReturnType<typeof setTimeout> | null = null;
let warningTimer: ReturnType<typeof setTimeout> | null = null;
let warningCounter = 0;
let animSafetyTimer: ReturnType<typeof setTimeout> | null = null;
let traySettleTimer: ReturnType<typeof setTimeout> | null = null;
let captureFlightCounter = 0;
let activeFlightDoneCallback: (() => void) | null = null;

function clearActiveCaptureFlightState(): void {
  activeFlightDoneCallback = null;
  if (traySettleTimer) {
    clearTimeout(traySettleTimer);
    traySettleTimer = null;
  }
}

function buildXiangqiIdGrid(board: ReadonlyArray<Piece | null>): (string | null)[] {
  return board.map((p, idx) => (p ? `xq-${p.color}-${p.type}-${idx}` : null));
}

function toXiangqiRenderItems(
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

let xiangqiEngine: XiangqiEngineManager | null = null;
let banqiEngine: BanqiEngineManager | null = null;
let lastTelemetryEmitMs = 0;
let lastTelemetryDepth = -1;
let lastClockTickKey = '';

function clockDisplayKey(s: ClockSnapshot): string {
  const wSec = s.totalRemainingMs.w === null ? 'inf' : String(Math.ceil(s.totalRemainingMs.w / 1000));
  const bSec = s.totalRemainingMs.b === null ? 'inf' : String(Math.ceil(s.totalRemainingMs.b / 1000));
  const tSec = s.turnRemainingMs === null ? 'inf' : String(Math.ceil(s.turnRemainingMs / 1000));
  return `${s.running}|${s.paused}|${s.activeColor}|${wSec}|${bSec}|${tSec}|${s.expired?.kind ?? ''}`;
}

function getXiangqiEngine(): XiangqiEngineManager {
  if (!xiangqiEngine) {
    xiangqiEngine = new XiangqiEngineManager({
      onStatusChange: (status) => {
        if (useGameStore.getState().mode === 'xiangqi') {
          useGameStore.setState({ engineStatus: status });
        }
      },
      onTelemetry: (info) => {
        const now = Date.now();
        if (info.depth !== lastTelemetryDepth || now - lastTelemetryEmitMs >= 140) {
          lastTelemetryDepth = info.depth;
          lastTelemetryEmitMs = now;
          useGameStore.setState({ engineTelemetry: info });
        }
      },
    });
  }
  return xiangqiEngine;
}

function getBanqiEngine(): BanqiEngineManager {
  if (!banqiEngine) {
    banqiEngine = new BanqiEngineManager({
      onTelemetry: (info) => {
        useGameStore.setState({ engineTelemetry: info });
      },
    });
  }
  return banqiEngine;
}

const gameClock = new GameClock(initialSettings.timeControlId);

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      gameClock.sync();
    }
  });
}

function showRevealToast(text: string): void {
  if (revealBannerTimer) clearTimeout(revealBannerTimer);
  useGameStore.setState({ revealBannerText: text });
  revealBannerTimer = setTimeout(() => {
    useGameStore.setState({ revealBannerText: null });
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
  useGameStore.setState({
    warningAlert: { id, severity, title, message },
  });
  warningTimer = setTimeout(() => {
    if (useGameStore.getState().warningAlert?.id === id) {
      useGameStore.setState({ warningAlert: null });
    }
  }, durationMs);
}

function syncCheckIndicator(mode: GameMode, status: GameStatus, turn: Color): Square[] {
  if (!status.inCheck) {
    rendererRef?.setCheckState(null, []);
    return [];
  }
  if (mode === 'xiangqi' && xiangqiGame) {
    const genSq = findGeneral(xiangqiGame.getPosition().board, turn);
    const attackers = xiangqiGame.getCheckingSquares(turn);
    rendererRef?.setCheckState(genSq, attackers);
    return attackers;
  }
  if (mode === 'banqi' && banqiGame) {
    const genSq = findBanqiGeneral(banqiGame.getPublicView().board, turn);
    const attackers = banqiGame.getCheckingSquares(turn);
    rendererRef?.setCheckState(genSq, attackers);
    return attackers;
  }
  return [];
}

function updateRendererLock(): void {
  const s = useGameStore.getState();
  rendererRef?.setInteractionLocked(
    s.paused ||
      s.aiThinking ||
      s.isAnimating ||
      s.status.over ||
      s.turn !== s.playerColor,
  );
}

function refreshUndoState(mode: GameMode, playerColor: Color, aiThinking: boolean): {
  canUndo: boolean;
  reason: string | null;
} {
  if (mode === 'xiangqi' && xiangqiGame) {
    if (xiangqiGame.status().over) return { canUndo: false, reason: 'Ván đấu đã kết thúc.' };
    if (aiThinking && xiangqiGame.moves.length >= 1) return { canUndo: true, reason: null };
    const needed = xiangqiGame.turn === playerColor ? 2 : 1;
    return xiangqiGame.moves.length >= needed
      ? { canUndo: true, reason: null }
      : { canUndo: false, reason: 'Chưa có nước đi để quay lại.' };
  }
  if (mode === 'banqi' && banqiGame) {
    const steps = banqiGame.currentTurn === playerColor ? 2 : 1;
    const check = banqiGame.canUndoSteps(steps);
    return { canUndo: check.allowed, reason: check.reason ?? null };
  }
  return { canUndo: false, reason: null };
}

function computeCapturedFromXiangqi(game: XiangqiGame): {
  byRed: CapturedTrayItem[];
  byBlack: CapturedTrayItem[];
} {
  const byRed: CapturedTrayItem[] = [];
  const byBlack: CapturedTrayItem[] = [];
  for (const m of game.moves) {
    if (!m.captured) continue;
    if (m.piece.color === 'w') {
      byRed.push({ type: m.captured.type, color: m.captured.color });
    } else {
      byBlack.push({ type: m.captured.type, color: m.captured.color });
    }
  }
  return { byRed, byBlack };
}

function computeCapturedFromBanqi(game: BanqiGame): {
  byRed: CapturedTrayItem[];
  byBlack: CapturedTrayItem[];
} {
  const view = game.getPublicView();
  return {
    byRed: view.captured.b.map((c) => ({
      type: c.actualType,
      color: 'b',
      wasHidden: c.wasHidden,
    })),
    byBlack: view.captured.w.map((c) => ({
      type: c.actualType,
      color: 'w',
      wasHidden: c.wasHidden,
    })),
  };
}

function persistXiangqiProgress(state: GameStoreState): void {
  if (state.mode !== 'xiangqi' || !xiangqiGame) return;
  if (xiangqiGame.status().over || xiangqiGame.moves.length === 0) {
    clearActiveMatch();
    useGameStore.setState({ savedMatch: null });
    return;
  }
  const snap = gameClock.snapshot();
  saveActiveMatch({
    mode: 'xiangqi',
    difficulty: state.difficulty,
    playerColor: state.playerColor,
    timeControlId: state.settings.timeControlId,
    repetitionRule: state.settings.repetitionRule,
    movesUcci: xiangqiGame.getUcciMoveList(),
    totalRemainingMs: snap.totalRemainingMs,
    turnRemainingMs: snap.turnRemainingMs,
  });
  useGameStore.setState({ savedMatch: loadActiveMatch() });
}

function finalizeMatchRecord(
  mode: GameMode,
  difficulty: DifficultyId,
  playerColor: Color,
  status: GameStatus,
  movesCount: number,
): void {
  clearActiveMatch();
  if (status.winner) {
    recordCompletedMatch({
      mode,
      difficulty,
      playerColor,
      winner: status.winner,
      reason: status.reason,
      movesCount,
    });
  }
  useGameStore.setState({
    savedMatch: null,
    matchHistory: loadMatchHistory(),
  });
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  screen: 'menu',
  pendingMode: 'xiangqi',
  mode: 'xiangqi',
  difficulty: initialSettings.defaultDifficulty,
  playerColor: initialSettings.defaultPlayerColor,
  settings: initialSettings,

  savedMatch: loadActiveMatch(),
  matchHistory: loadMatchHistory(),

  engineStatus: getXiangqiEngine().getStatus(),
  engineTelemetry: null,

  aiThinking: false,
  isAnimating: false,
  activeCaptureFlight: null,
  pendingCaptureTray: null,
  justArrivedTray: null,
  hintLoading: false,
  hintMove: null,
  selectedSquare: null,
  legalMovesForSelected: [],
  hoveredPieceTooltip: null,

  turn: 'w',
  status: {
    over: false,
    winner: null,
    reason: null,
    inCheck: false,
    legalMoveCount: 44,
  },
  moveHistory: [],
  capturedByRed: [],
  capturedByBlack: [],
  canUndo: false,
  undoBlockedReason: null,
  drawCooldownPly: 0,

  paused: false,
  checkBannerVisible: false,
  checkingSquares: [],
  revealBannerText: null,
  warningAlert: null,
  clockSnapshot: gameClock.snapshot(),

  confirmModal: null,
  settingsOpen: false,
  rulesOpen: false,
  rulesSection: null,

  preloadXiangqiEngine() {
    void getXiangqiEngine().init();
  },

  openSetup(mode) {
    set({ pendingMode: mode, screen: 'setup' });
  },

  backToMenuFromSetup() {
    set({ screen: 'menu' });
  },

  attachRenderer(renderer) {
    rendererRef = renderer;
    if (!renderer) return;

    const state = get();
    renderer.setPerspective(state.playerColor);
    renderer.setCameraAngle(state.settings.cameraAngle);
    renderer.setQuality(state.settings.graphicsQuality);
    renderer.setReducedMotion(state.settings.reducedMotion);

    if (state.mode === 'xiangqi' && xiangqiGame) {
      const pos = xiangqiGame.getPosition();
      renderer.syncBoard(toXiangqiRenderItems(pos.board, xiangqiIdGrid), true);
      renderer.setLastMove(xiangqiGame.lastMove?.move ?? null);
    } else if (state.mode === 'banqi' && banqiGame) {
      renderer.syncBoard(toBanqiRenderItems(banqiGame), true);
      renderer.setLastMove(banqiGame.lastMove?.move ?? null);
    }

    syncCheckIndicator(state.mode, state.status, state.turn);
    updateRendererLock();
  },

  startMatch({ mode, difficulty, playerColor, timeControlId, soundEnabled, reducedMotion }) {
    matchGeneration++;
    const gen = matchGeneration;
    if (animSafetyTimer) {
      clearTimeout(animSafetyTimer);
      animSafetyTimer = null;
    }
    clearActiveCaptureFlightState();
    rendererRef?.cancelAnimations();

    getXiangqiEngine().cancel();
    getBanqiEngine().cancel();
    clearActiveMatch();

    const currentSettings = get().settings;
    const activeTimeId = timeControlId ?? currentSettings.timeControlId;
    const nextSettings: UserSettings = {
      ...currentSettings,
      defaultDifficulty: difficulty,
      defaultPlayerColor: playerColor,
      timeControlId: activeTimeId,
      soundEnabled: soundEnabled ?? currentSettings.soundEnabled,
      reducedMotion: reducedMotion ?? currentSettings.reducedMotion,
    };
    saveSettings(nextSettings);
    soundManager.setEnabled(nextSettings.soundEnabled);

    const repetitionRule: RepetitionRule = nextSettings.repetitionRule;

    if (mode === 'xiangqi') {
      xiangqiGame = new XiangqiGame(undefined, repetitionRule);
      banqiGame = null;
      xiangqiIdGrid = buildXiangqiIdGrid(xiangqiGame.getPosition().board);
      void getXiangqiEngine().init();
    } else {
      banqiGame = new BanqiGame(undefined, repetitionRule);
      xiangqiGame = null;
    }

    const initialStatus =
      mode === 'xiangqi' ? xiangqiGame!.status() : banqiGame!.status();

    gameClock.reset(activeTimeId, 'w');
    gameClock.start('w');

    set({
      screen: 'game',
      mode,
      difficulty,
      playerColor,
      settings: nextSettings,
      savedMatch: null,
      engineStatus:
        mode === 'xiangqi' ? getXiangqiEngine().getStatus() : getBanqiEngine().getStatus(),
      engineTelemetry: null,
      aiThinking: false,
      isAnimating: false,
      activeCaptureFlight: null,
      pendingCaptureTray: null,
      justArrivedTray: null,
      hintLoading: false,
      hintMove: null,
      selectedSquare: null,
      legalMovesForSelected: [],
      hoveredPieceTooltip: null,
      turn: 'w',
      status: initialStatus,
      moveHistory: [],
      capturedByRed: [],
      capturedByBlack: [],
      canUndo: false,
      undoBlockedReason: null,
      drawCooldownPly: 0,
      paused: false,
      checkBannerVisible: false,
      checkingSquares: [],
      revealBannerText: null,
      warningAlert: null,
      clockSnapshot: gameClock.snapshot(),
      confirmModal: null,
    });

    if (rendererRef) {
      rendererRef.setPerspective(playerColor);
      rendererRef.setReducedMotion(nextSettings.reducedMotion);
      rendererRef.setHintMove(null);
      rendererRef.setLastMove(null);
      rendererRef.setCheckState(null, []);
      rendererRef.setSelection(null, [], () => false);
      if (mode === 'xiangqi' && xiangqiGame) {
        rendererRef.syncBoard(
          toXiangqiRenderItems(xiangqiGame.getPosition().board, xiangqiIdGrid),
          true,
        );
      } else if (mode === 'banqi' && banqiGame) {
        rendererRef.syncBoard(toBanqiRenderItems(banqiGame), true);
      }
      updateRendererLock();
    }

    if (playerColor === 'b') {
      void triggerAiTurn(gen);
    }
  },

  resumeSavedMatch() {
    const saved = loadActiveMatch();
    if (!saved) return;

    matchGeneration++;
    const gen = matchGeneration;
    if (animSafetyTimer) {
      clearTimeout(animSafetyTimer);
      animSafetyTimer = null;
    }
    clearActiveCaptureFlightState();
    rendererRef?.cancelAnimations();

    getXiangqiEngine().cancel();
    getBanqiEngine().cancel();

    try {
      const restored = new XiangqiGame(undefined, saved.repetitionRule);
      const idGrid = buildXiangqiIdGrid(restored.getPosition().board);

      for (const ucci of saved.movesUcci) {
        const move = ucciToMove(ucci);
        const fromIdx = squareIndex(move.from.file, move.from.rank);
        const toIdx = squareIndex(move.to.file, move.to.rank);
        const movingId = idGrid[fromIdx];
        restored.move(move);
        idGrid[toIdx] = movingId ?? null;
        idGrid[fromIdx] = null;
      }

      xiangqiGame = restored;
      banqiGame = null;
      xiangqiIdGrid = idGrid;
      void getXiangqiEngine().init();

      const nextStatus = restored.status();
      const caps = computeCapturedFromXiangqi(restored);
      const undoInfo = refreshUndoState('xiangqi', saved.playerColor, false);

      gameClock.reset(saved.timeControlId, restored.turn);
      gameClock.restoreState({
        totalRemainingMs: saved.totalRemainingMs,
        turnRemainingMs: saved.turnRemainingMs,
        activeColor: restored.turn,
      });
      if (!nextStatus.over) {
        gameClock.start(restored.turn);
      }

      const checkingSquares = syncCheckIndicator('xiangqi', nextStatus, restored.turn);

      set({
        screen: 'game',
        mode: 'xiangqi',
        difficulty: saved.difficulty,
        playerColor: saved.playerColor,
        engineStatus: getXiangqiEngine().getStatus(),
        engineTelemetry: null,
        aiThinking: false,
        isAnimating: false,
        activeCaptureFlight: null,
        pendingCaptureTray: null,
        justArrivedTray: null,
        hintLoading: false,
        hintMove: null,
        selectedSquare: null,
        legalMovesForSelected: [],
        hoveredPieceTooltip: null,
        turn: restored.turn,
        status: nextStatus,
        moveHistory: restored.moves.map((m, i) => ({
          ply: i + 1,
          color: m.piece.color,
          ucci: m.ucci,
          notation: m.notation,
          check: m.check,
        })),
        capturedByRed: caps.byRed,
        capturedByBlack: caps.byBlack,
        canUndo: undoInfo.canUndo,
        undoBlockedReason: undoInfo.reason,
        paused: false,
        checkBannerVisible: nextStatus.inCheck,
        checkingSquares,
        warningAlert: null,
        clockSnapshot: gameClock.snapshot(),
      });

      if (!nextStatus.over && restored.turn !== saved.playerColor) {
        void triggerAiTurn(gen);
      }
    } catch {
      clearActiveMatch();
      set({ savedMatch: null });
      showWarningAlert('error', 'Không thể khôi phục ván cũ', 'Dữ liệu ván lưu không hợp lệ đã được dọn dẹp.');
    }
  },

  discardSavedMatch() {
    clearActiveMatch();
    set({ savedMatch: null });
  },

  handleSquareSelect(sq) {
    soundManager.unlock();
    const state = get();
    if (
      state.screen !== 'game' ||
      state.paused ||
      state.aiThinking ||
      state.isAnimating ||
      state.status.over ||
      state.turn !== state.playerColor
    ) {
      return false;
    }

    // Clicking the already selected square deselects cleanly
    if (
      state.selectedSquare &&
      state.selectedSquare.file === sq.file &&
      state.selectedSquare.rank === sq.rank
    ) {
      rendererRef?.setSelection(null, [], () => false);
      set({ selectedSquare: null, legalMovesForSelected: [] });
      return true;
    }

    if (state.mode === 'xiangqi' && xiangqiGame) {
      const pos = xiangqiGame.getPosition();
      const piece = pos.board[squareIndex(sq.file, sq.rank)];
      if (!piece || piece.color !== state.playerColor) {
        if (!state.selectedSquare) {
          if (piece) {
            showWarningAlert('info', 'Chưa đúng phe', 'Bạn không thể chọn quân của đối phương.', 1800);
          }
          rendererRef?.setSelection(null, [], () => false);
          set({ selectedSquare: null, legalMovesForSelected: [] });
        }
        return false;
      }
      const legal = xiangqiGame.legalMovesFrom(sq);
      soundManager.playSelect();
      rendererRef?.setSelection(
        sq,
        legal,
        (target) => pos.board[squareIndex(target.file, target.rank)] !== null,
      );
      set({ selectedSquare: sq, legalMovesForSelected: legal });
      return true;
    }

    if (state.mode === 'banqi' && banqiGame) {
      const view = banqiGame.getPublicView();
      const piece = view.board[squareIndex(sq.file, sq.rank)];
      if (!piece || piece.color !== state.playerColor) {
        if (!state.selectedSquare) {
          if (piece) {
            showWarningAlert('info', 'Chưa đúng phe', 'Bạn không thể chọn quân của đối phương.', 1800);
          }
          rendererRef?.setSelection(null, [], () => false);
          set({ selectedSquare: null, legalMovesForSelected: [] });
        }
        return false;
      }
      const legal = banqiGame.legalMovesFrom(sq);
      soundManager.playSelect();
      rendererRef?.setSelection(
        sq,
        legal,
        (target) => view.board[squareIndex(target.file, target.rank)] !== null,
      );
      set({ selectedSquare: sq, legalMovesForSelected: legal });
      return true;
    }

    return false;
  },

  handleMoveAttempt(move) {
    soundManager.unlock();
    const state = get();
    if (state.screen !== 'game') return;

    if (state.paused) {
      showWarningAlert('info', 'Ván đấu đang tạm dừng', 'Nhấn Tiếp tục để tiếp tục đi quân.', 1800);
      return;
    }
    if (state.status.over) {
      showWarningAlert('info', 'Ván đấu đã kết thúc', 'Hãy bắt đầu ván mới để tiếp tục chơi.', 2000);
      return;
    }
    if (state.aiThinking || state.turn !== state.playerColor) {
      showWarningAlert('info', 'Chưa đến lượt của bạn', 'Vui lòng chờ AI hoàn tất nước đi.', 1800);
      return;
    }
    if (state.isAnimating) {
      return;
    }

    const validation =
      state.mode === 'xiangqi' && xiangqiGame
        ? xiangqiGame.validateMove(move)
        : state.mode === 'banqi' && banqiGame
          ? banqiGame.validateMove(move)
          : { valid: false, title: 'Lỗi trạng thái', message: 'Không tìm thấy bàn cờ.' };

    if (!validation.valid) {
      const severity = validation.code === 'still-in-check' ? 'error' : 'warning';
      showWarningAlert(
        severity,
        validation.title ?? 'Nước đi không hợp lệ',
        validation.message ?? 'Không thể thực hiện nước đi này.',
        validation.code === 'still-in-check' ? 3000 : 2400,
      );
      return;
    }

    commitMoveAndProceed(move, matchGeneration);
  },

  handlePieceHover(info) {
    if (!info) {
      if (get().hoveredPieceTooltip !== null) {
        set({ hoveredPieceTooltip: null });
      }
      return;
    }

    const state = get();
    const sqIdx = squareIndex(info.square.file, info.square.rank);

    if (state.mode === 'xiangqi' && xiangqiGame) {
      const piece = xiangqiGame.getPosition().board[sqIdx];
      if (!piece) {
        set({ hoveredPieceTooltip: null });
        return;
      }
      const sideLabel = piece.color === 'w' ? 'Đỏ' : 'Đen';
      set({
        hoveredPieceTooltip: {
          label: `${PIECE_VN_MAP[piece.type]} (${sideLabel})`,
          clientX: info.clientX,
          clientY: info.clientY,
        },
      });
    } else if (state.mode === 'banqi' && banqiGame) {
      const piece = banqiGame.getPublicView().board[sqIdx];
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
    }
  },

  handleLockedBoardClick() {
    const state = get();
    if (state.status.over) return;
    if (state.paused) {
      showWarningAlert('info', 'Đang tạm dừng', 'Nhấn Tiếp tục ván đấu để chơi tiếp.', 1800);
    } else if (state.aiThinking || state.turn !== state.playerColor) {
      showWarningAlert('info', 'AI đang tính toán', 'Vui lòng chờ đối thủ hoàn tất nước đi.', 1800);
    }
  },

  completeCaptureFlight(flightId) {
    const cur = get().activeCaptureFlight;
    if (!cur || cur.id !== flightId) return;
    soundManager.playTrayArrive();
    const attacker = cur.attackerColor;
    const arrivedList = attacker === 'w' ? get().capturedByRed : get().capturedByBlack;
    const arrivedIndex = Math.max(0, arrivedList.length - 1);
    const doneCb = activeFlightDoneCallback;
    activeFlightDoneCallback = null;
    set({
      activeCaptureFlight: null,
      pendingCaptureTray: null,
      justArrivedTray: { attackerColor: attacker, index: arrivedIndex },
    });
    if (traySettleTimer) clearTimeout(traySettleTimer);
    traySettleTimer = setTimeout(() => {
      traySettleTimer = null;
      set({ justArrivedTray: null });
    }, 240);
    doneCb?.();
  },

  dismissWarning() {
    if (warningTimer) clearTimeout(warningTimer);
    set({ warningAlert: null });
  },

  requestHint() {
    soundManager.unlock();
    const state = get();
    if (
      state.screen !== 'game' ||
      state.paused ||
      state.aiThinking ||
      state.isAnimating ||
      state.hintLoading ||
      state.status.over ||
      state.turn !== state.playerColor
    ) {
      return;
    }

    const gen = matchGeneration;
    set({ hintLoading: true });

    const run = async () => {
      try {
        if (state.mode === 'xiangqi' && xiangqiGame) {
          const res = await getXiangqiEngine().getHint({
            fen: xiangqiGame.fen,
            historyUcci: xiangqiGame.getUcciMoveList(),
            recentZobristKeys: xiangqiGame.moves.map((m) => m.zobristAfter),
            difficulty: state.difficulty,
          });
          if (gen !== matchGeneration || get().status.over) return;
          rendererRef?.setHintMove(res.move);
          set({ hintMove: res.move, hintLoading: false });
        } else if (state.mode === 'banqi' && banqiGame) {
          const res = await getBanqiEngine().getHint({
            publicView: banqiGame.getPublicView(),
            difficulty: state.difficulty,
          });
          if (gen !== matchGeneration || get().status.over) return;
          rendererRef?.setHintMove(res.move);
          set({ hintMove: res.move, hintLoading: false });
        }
      } catch {
        if (gen === matchGeneration) {
          set({ hintLoading: false });
        }
      }
    };

    void run();
  },

  undoLastTurn() {
    soundManager.unlock();
    const state = get();
    if (state.screen !== 'game' || state.status.over || state.isAnimating || state.aiThinking) {
      return;
    }

    if (state.mode === 'xiangqi' && xiangqiGame) {
      const stepsToUndo = xiangqiGame.turn === state.playerColor ? 2 : 1;
      if (xiangqiGame.moves.length < stepsToUndo) return;

      for (let i = 0; i < stepsToUndo; i++) {
        xiangqiGame.undo();
      }

      const pos = xiangqiGame.getPosition();
      xiangqiIdGrid = buildXiangqiIdGrid(pos.board);
      const nextStatus = xiangqiGame.status();
      const caps = computeCapturedFromXiangqi(xiangqiGame);
      const undoInfo = refreshUndoState('xiangqi', state.playerColor, false);

      gameClock.switchTurn(xiangqiGame.turn);
      if (state.paused) gameClock.pause();

      clearActiveCaptureFlightState();
      rendererRef?.cancelAnimations();
      rendererRef?.setHintMove(null);
      rendererRef?.setSelection(null, [], () => false);
      rendererRef?.syncBoard(toXiangqiRenderItems(pos.board, xiangqiIdGrid), false);
      rendererRef?.setLastMove(xiangqiGame.lastMove?.move ?? null);
      const checkingSquares = syncCheckIndicator('xiangqi', nextStatus, xiangqiGame.turn);

      set({
        aiThinking: false,
        activeCaptureFlight: null,
        pendingCaptureTray: null,
        justArrivedTray: null,
        hintMove: null,
        selectedSquare: null,
        legalMovesForSelected: [],
        turn: xiangqiGame.turn,
        status: nextStatus,
        checkBannerVisible: nextStatus.inCheck,
        checkingSquares,
        warningAlert: null,
        moveHistory: xiangqiGame.moves.map((m, i) => ({
          ply: i + 1,
          color: m.piece.color,
          ucci: m.ucci,
          notation: m.notation,
          check: m.check,
        })),
        capturedByRed: caps.byRed,
        capturedByBlack: caps.byBlack,
        canUndo: undoInfo.canUndo,
        undoBlockedReason: undoInfo.reason,
      });
      updateRendererLock();
      persistXiangqiProgress(get());
    } else if (state.mode === 'banqi' && banqiGame) {
      const steps = banqiGame.currentTurn === state.playerColor ? 2 : 1;
      const check = banqiGame.canUndoSteps(steps);
      if (!check.allowed) {
        set({ canUndo: false, undoBlockedReason: check.reason ?? null });
        if (check.reason) showWarningAlert('warning', 'Không thể hoàn tác', check.reason, 2800);
        return;
      }

      banqiGame.undoSteps(steps);
      const nextStatus = banqiGame.status();
      const caps = computeCapturedFromBanqi(banqiGame);
      const undoInfo = refreshUndoState('banqi', state.playerColor, false);

      gameClock.switchTurn(banqiGame.currentTurn);
      if (state.paused) gameClock.pause();

      clearActiveCaptureFlightState();
      rendererRef?.cancelAnimations();
      rendererRef?.setHintMove(null);
      rendererRef?.setSelection(null, [], () => false);
      rendererRef?.syncBoard(toBanqiRenderItems(banqiGame), false);
      rendererRef?.setLastMove(banqiGame.lastMove?.move ?? null);
      const checkingSquares = syncCheckIndicator('banqi', nextStatus, banqiGame.currentTurn);

      set({
        aiThinking: false,
        activeCaptureFlight: null,
        pendingCaptureTray: null,
        justArrivedTray: null,
        hintMove: null,
        selectedSquare: null,
        legalMovesForSelected: [],
        turn: banqiGame.currentTurn,
        status: nextStatus,
        checkBannerVisible: nextStatus.inCheck,
        checkingSquares,
        warningAlert: null,
        moveHistory: banqiGame.moves.map((m, i) => ({
          ply: i + 1,
          color: m.color,
          ucci: m.ucci,
          notation: m.notation,
          check: m.check,
          revealedType: m.revealedType,
        })),
        capturedByRed: caps.byRed,
        capturedByBlack: caps.byBlack,
        canUndo: undoInfo.canUndo,
        undoBlockedReason: undoInfo.reason,
      });
      updateRendererLock();
    }
  },

  offerDraw() {
    const state = get();
    if (
      state.screen !== 'game' ||
      state.status.over ||
      state.paused ||
      state.aiThinking ||
      state.isAnimating
    ) {
      return;
    }

    if (state.moveHistory.length < 16) {
      showWarningAlert(
        'info',
        'Chưa thể cầu hòa',
        'Cần đi ít nhất 16 nửa nước trước khi đề nghị hòa cờ.',
        2400,
      );
      return;
    }

    if (state.moveHistory.length < state.drawCooldownPly) {
      showWarningAlert(
        'info',
        'Vui lòng đợi thêm nước đi',
        'AI vừa từ chối cầu hòa, hãy đánh thêm vài nước trước khi đề nghị lại.',
        2200,
      );
      return;
    }

    // Evaluate whether AI considers position balanced or losing (from AI perspective)
    const aiColor = oppositeColor(state.playerColor);
    const score = state.engineTelemetry?.score;
    let aiAccepts = false;
    if (score) {
      if (score.type === 'cp') {
        const aiPerspectiveCp = aiColor === 'w' ? score.value : -score.value;
        aiAccepts = aiPerspectiveCp <= 35;
      } else {
        const aiPerspectiveMate = aiColor === 'w' ? score.value : -score.value;
        aiAccepts = aiPerspectiveMate < 0;
      }
    } else {
      aiAccepts = state.moveHistory.length >= 40;
    }

    if (!aiAccepts) {
      set({ drawCooldownPly: state.moveHistory.length + 6 });
      showWarningAlert(
        'info',
        'AI từ chối cầu hòa',
        'Đối thủ đánh giá vẫn còn cơ hội chiến thắng trong thế cờ này.',
        2600,
      );
      return;
    }

    matchGeneration++;
    getXiangqiEngine().cancel();
    getBanqiEngine().cancel();
    gameClock.stop();

    let nextStatus: GameStatus;
    if (state.mode === 'xiangqi' && xiangqiGame) {
      nextStatus = xiangqiGame.agreeDraw();
    } else if (state.mode === 'banqi' && banqiGame) {
      nextStatus = banqiGame.agreeDraw();
    } else {
      return;
    }

    rendererRef?.setSelection(null, [], () => false);
    soundManager.playGameOver(false);
    set({
      status: nextStatus,
      aiThinking: false,
      canUndo: false,
    });
    updateRendererLock();
    finalizeMatchRecord(
      state.mode,
      state.difficulty,
      state.playerColor,
      nextStatus,
      state.moveHistory.length,
    );
  },

  togglePause() {
    const state = get();
    if (state.screen !== 'game' || state.status.over) return;
    const nextPaused = !state.paused;
    if (nextPaused) {
      gameClock.pause();
    } else {
      gameClock.resume();
    }
    set({ paused: nextPaused });
    updateRendererLock();
  },

  resignMatch() {
    const state = get();
    if (state.screen !== 'game' || state.status.over) return;
    matchGeneration++;
    getXiangqiEngine().cancel();
    getBanqiEngine().cancel();
    gameClock.stop();

    let nextStatus: GameStatus;
    if (state.mode === 'xiangqi' && xiangqiGame) {
      nextStatus = xiangqiGame.resign(state.playerColor);
    } else if (state.mode === 'banqi' && banqiGame) {
      nextStatus = banqiGame.resign(state.playerColor);
    } else {
      return;
    }

    rendererRef?.setSelection(null, [], () => false);
    soundManager.playGameOver(false);

    set({
      status: nextStatus,
      aiThinking: false,
      paused: false,
      confirmModal: null,
      canUndo: false,
    });
    updateRendererLock();
    finalizeMatchRecord(
      state.mode,
      state.difficulty,
      state.playerColor,
      nextStatus,
      state.moveHistory.length,
    );
  },

  restartMatch() {
    const state = get();
    get().startMatch({
      mode: state.mode,
      difficulty: state.difficulty,
      playerColor: state.playerColor,
      timeControlId: state.settings.timeControlId,
    });
  },

  returnToMenu() {
    matchGeneration++;
    if (animSafetyTimer) {
      clearTimeout(animSafetyTimer);
      animSafetyTimer = null;
    }
    clearActiveCaptureFlightState();
    rendererRef?.cancelAnimations();
    getXiangqiEngine().cancel();
    getBanqiEngine().cancel();
    gameClock.stop();
    xiangqiGame = null;
    banqiGame = null;
    rendererRef = null;
    set({
      screen: 'menu',
      savedMatch: loadActiveMatch(),
      aiThinking: false,
      isAnimating: false,
      activeCaptureFlight: null,
      pendingCaptureTray: null,
      justArrivedTray: null,
      paused: false,
      confirmModal: null,
      selectedSquare: null,
      legalMovesForSelected: [],
      hoveredPieceTooltip: null,
      hintMove: null,
      warningAlert: null,
    });
  },

  toggleSound() {
    const cur = get().settings;
    const next = { ...cur, soundEnabled: !cur.soundEnabled };
    soundManager.setEnabled(next.soundEnabled);
    if (next.soundEnabled) soundManager.unlock();
    saveSettings(next);
    set({ settings: next });
  },

  toggleCameraAngle() {
    const cur = get().settings;
    const nextAngle: CameraAngleMode =
      cur.cameraAngle === 'classic-3d' ? 'top-down' : 'classic-3d';
    const next = { ...cur, cameraAngle: nextAngle };
    saveSettings(next);
    rendererRef?.setCameraAngle(nextAngle);
    set({ settings: next });
  },

  updateSettings(patch) {
    const cur = get().settings;
    const next = { ...cur, ...patch };
    saveSettings(next);
    soundManager.setEnabled(next.soundEnabled);
    rendererRef?.setCameraAngle(next.cameraAngle);
    rendererRef?.setQuality(next.graphicsQuality as GraphicsQuality);
    rendererRef?.setReducedMotion(next.reducedMotion);
    set({
      settings: next,
      difficulty: patch.defaultDifficulty ?? get().difficulty,
    });
  },

  setConfirmModal(action) {
    set({ confirmModal: action });
  },

  setSettingsOpen(open) {
    set({ settingsOpen: open });
  },

  setRulesOpen(open, sectionId) {
    set({ rulesOpen: open, rulesSection: open ? (sectionId ?? null) : null });
  },
}));

gameClock.setCallbacks({
  onTick: (snapshot) => {
    const key = clockDisplayKey(snapshot);
    if (key !== lastClockTickKey) {
      lastClockTickKey = key;
      useGameStore.setState({ clockSnapshot: snapshot });
    }
  },
  onWarning: (color, secondsLeft) => {
    const state = useGameStore.getState();
    if (color === state.playerColor) {
      soundManager.playClockWarning(secondsLeft <= 10);
      if (secondsLeft === 10 || secondsLeft === 5) {
        showWarningAlert(
          'warning',
          `Sắp hết giờ (${secondsLeft} giây)!`,
          'Hãy thực hiện nước đi trước khi đồng hồ về 00:00.',
          2000,
        );
      }
    }
  },
  onTimeout: (color, kind) => {
    const state = useGameStore.getState();
    if (state.screen !== 'game' || state.status.over) return;
    matchGeneration++;
    getXiangqiEngine().cancel();
    getBanqiEngine().cancel();

    let nextStatus: GameStatus;
    if (state.mode === 'xiangqi' && xiangqiGame) {
      nextStatus = xiangqiGame.timeout(color, kind);
    } else if (state.mode === 'banqi' && banqiGame) {
      nextStatus = banqiGame.timeout(color, kind);
    } else {
      return;
    }

    if (animSafetyTimer) {
      clearTimeout(animSafetyTimer);
      animSafetyTimer = null;
    }
    clearActiveCaptureFlightState();
    rendererRef?.cancelAnimations();
    rendererRef?.setSelection(null, [], () => false);
    soundManager.playGameOver(nextStatus.winner === state.playerColor);
    useGameStore.setState({
      status: nextStatus,
      aiThinking: false,
      isAnimating: false,
      activeCaptureFlight: null,
      pendingCaptureTray: null,
      justArrivedTray: null,
      selectedSquare: null,
      legalMovesForSelected: [],
      canUndo: false,
    });
    updateRendererLock();
    finalizeMatchRecord(
      state.mode,
      state.difficulty,
      state.playerColor,
      nextStatus,
      state.moveHistory.length,
    );
  },
});

function beginAnimationLock(expectedGeneration: number, expectedDurationMs = 520): () => void {
  if (animSafetyTimer) {
    clearTimeout(animSafetyTimer);
    animSafetyTimer = null;
  }
  const { reducedMotion } = useGameStore.getState().settings;
  if (reducedMotion || !rendererRef) {
    return () => undefined;
  }

  useGameStore.setState({ isAnimating: true });
  updateRendererLock();

  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    if (animSafetyTimer) {
      clearTimeout(animSafetyTimer);
      animSafetyTimer = null;
    }
    if (expectedGeneration === matchGeneration) {
      activeFlightDoneCallback = null;
      useGameStore.setState({
        isAnimating: false,
        activeCaptureFlight: null,
        pendingCaptureTray: null,
      });
      updateRendererLock();
    }
  };

  // Generous duration-aware safety watchdog covering attacker flight + screen-space tray transfer
  animSafetyTimer = setTimeout(finish, Math.max(1250, expectedDurationMs + 600));
  return finish;
}

function measureScreenDistToTray(attackerColor: Color, startX: number, startY: number): number {
  if (typeof document === 'undefined') return 420;
  const slot = document.querySelector<HTMLElement>(`[data-capture-slot="${attackerColor}"]`);
  if (!slot) return 420;
  const r = slot.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return 420;
  return Math.hypot(r.left + r.width * 0.5 - startX, r.top + r.height * 0.5 - startY);
}

function computeTransferDurationMs(screenDistPx: number): number {
  const norm = Math.max(0, Math.min(1, (screenDistPx - 160) / 700));
  return Math.round(360 + norm * 130);
}

function waitForAnimationIdle(expectedGeneration: number): Promise<void> {
  if (!useGameStore.getState().isAnimating || expectedGeneration !== matchGeneration) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const start = performance.now();
    const poll = () => {
      if (
        expectedGeneration !== matchGeneration ||
        (!useGameStore.getState().isAnimating && !useGameStore.getState().activeCaptureFlight) ||
        performance.now() - start > 2400
      ) {
        resolve();
        return;
      }
      setTimeout(poll, 32);
    };
    setTimeout(poll, 32);
  });
}

function commitMoveAndProceed(move: Move, expectedGeneration: number): void {
  if (expectedGeneration !== matchGeneration) return;
  const state = useGameStore.getState();

  if (state.mode === 'xiangqi' && xiangqiGame) {
    if (!xiangqiGame.validateMove(move).valid) return;

    const fromIdx = squareIndex(move.from.file, move.from.rank);
    const toIdx = squareIndex(move.to.file, move.to.rank);
    const movingId = xiangqiIdGrid[fromIdx];
    const capturedId = xiangqiIdGrid[toIdx];

    const record = xiangqiGame.move(move);
    xiangqiIdGrid[toIdx] = movingId ?? null;
    xiangqiIdGrid[fromIdx] = null;

    const nextStatus = xiangqiGame.status();
    const caps = computeCapturedFromXiangqi(xiangqiGame);
    const undoInfo = refreshUndoState('xiangqi', state.playerColor, false);

    const soundHooks = nextStatus.over
      ? undefined
      : {
          onPickup: () => soundManager.playPickup(),
          onImpact: () => {
            if (record.check) soundManager.playCheck();
            else soundManager.playCapture();
          },
          onLanding: () => {
            if (record.check) soundManager.playCheck();
            else soundManager.playMove();
          },
        };

    const hasAnimatedCapture = Boolean(
      capturedId && record.captured && rendererRef && !state.settings.reducedMotion,
    );
    let pendingTrayPatch: { attackerColor: Color; count: number } | null = null;

    if (movingId && rendererRef) {
      const finishAnim = beginAnimationLock(expectedGeneration, hasAnimatedCapture ? 980 : 520);
      if (hasAnimatedCapture && record.captured) {
        pendingTrayPatch = { attackerColor: record.piece.color, count: 1 };
        let attackerDone = false;
        let handoffFired = false;
        let flightDone = false;
        const capturedPiece = record.captured;
        const attackerColor = record.piece.color;

        const maybeFinish = () => {
          if (attackerDone && flightDone) finishAnim();
        };

        rendererRef.animateMove(
          {
            pieceId: movingId,
            from: record.move.from,
            to: record.move.to,
            capturedId,
            soundHooks,
            onCaptureHandoff: (info) => {
              if (expectedGeneration !== matchGeneration) return;
              handoffFired = true;
              const screenDist = measureScreenDistToTray(attackerColor, info.startX, info.startY);
              const flightId = ++captureFlightCounter;
              activeFlightDoneCallback = () => {
                flightDone = true;
                maybeFinish();
              };
              useGameStore.setState({
                activeCaptureFlight: {
                  id: flightId,
                  attackerColor,
                  capturedColor: capturedPiece.color,
                  capturedType: capturedPiece.type,
                  startX: info.startX,
                  startY: info.startY,
                  startDiameterPx: info.startDiameterPx,
                  durationMs: computeTransferDurationMs(screenDist),
                },
              });
            },
          },
          () => {
            attackerDone = true;
            if (!handoffFired) {
              flightDone = true;
              useGameStore.setState({ pendingCaptureTray: null });
            }
            maybeFinish();
          },
        );
      } else {
        rendererRef.animateMove(
          {
            pieceId: movingId,
            from: record.move.from,
            to: record.move.to,
            capturedId,
            soundHooks,
          },
          finishAnim,
        );
      }
    }

    rendererRef?.setSelection(null, [], () => false);
    rendererRef?.setHintMove(null);
    rendererRef?.setLastMove(record.move);
    const checkingSquares = syncCheckIndicator('xiangqi', nextStatus, xiangqiGame.turn);

    if (nextStatus.over) {
      gameClock.stop();
      soundManager.playGameOver(nextStatus.winner === state.playerColor);
    } else {
      if (!movingId || !rendererRef) {
        if (record.check) soundManager.playCheck();
        else if (record.captured) soundManager.playCapture();
        else soundManager.playMove();
      }
      gameClock.switchTurn(xiangqiGame.turn);
    }

    const isAiNext = !nextStatus.over && xiangqiGame.turn !== state.playerColor;

    useGameStore.setState({
      selectedSquare: null,
      legalMovesForSelected: [],
      hintMove: null,
      warningAlert: null,
      turn: xiangqiGame.turn,
      status: nextStatus,
      checkBannerVisible: nextStatus.inCheck,
      checkingSquares,
      moveHistory: xiangqiGame.moves.map((m, i) => ({
        ply: i + 1,
        color: m.piece.color,
        ucci: m.ucci,
        notation: m.notation,
        check: m.check,
      })),
      capturedByRed: caps.byRed,
      capturedByBlack: caps.byBlack,
      pendingCaptureTray: pendingTrayPatch,
      canUndo: undoInfo.canUndo,
      undoBlockedReason: undoInfo.reason,
    });
    updateRendererLock();

    if (nextStatus.over) {
      finalizeMatchRecord(
        'xiangqi',
        state.difficulty,
        state.playerColor,
        nextStatus,
        xiangqiGame.moves.length,
      );
    } else {
      persistXiangqiProgress(useGameStore.getState());
    }

    if (isAiNext) {
      void triggerAiTurn(expectedGeneration);
    }
  } else if (state.mode === 'banqi' && banqiGame) {
    if (!banqiGame.validateMove(move).valid) return;

    const record = banqiGame.move(move);
    const nextStatus = banqiGame.status();
    const caps = computeCapturedFromBanqi(banqiGame);
    const undoInfo = refreshUndoState('banqi', state.playerColor, false);

    const soundHooks = nextStatus.over
      ? undefined
      : {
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
            else if (!record.wasHiddenMove) soundManager.playMove();
          },
        };

    const hasBanqiCapture = Boolean(
      record.captured && rendererRef && !state.settings.reducedMotion,
    );
    let pendingBanqiTrayPatch: { attackerColor: Color; count: number } | null = null;

    if (rendererRef) {
      const finishAnim = beginAnimationLock(expectedGeneration, hasBanqiCapture ? 980 : 560);
      if (hasBanqiCapture && record.captured) {
        pendingBanqiTrayPatch = { attackerColor: record.color, count: 1 };
        let attackerDone = false;
        let handoffFired = false;
        let flightDone = false;
        const capInfo = record.captured;
        const attackerColor = record.color;

        const maybeFinish = () => {
          if (attackerDone && flightDone) finishAnim();
        };

        rendererRef.animateMove(
          {
            pieceId: record.movedPieceId,
            from: record.move.from,
            to: record.move.to,
            capturedId: capInfo.id,
            flipReveal: record.revealedType
              ? { color: record.color, revealedType: record.revealedType }
              : null,
            soundHooks,
            onCaptureHandoff: (info) => {
              if (expectedGeneration !== matchGeneration) return;
              handoffFired = true;
              const screenDist = measureScreenDistToTray(attackerColor, info.startX, info.startY);
              const flightId = ++captureFlightCounter;
              activeFlightDoneCallback = () => {
                flightDone = true;
                maybeFinish();
              };
              useGameStore.setState({
                activeCaptureFlight: {
                  id: flightId,
                  attackerColor,
                  capturedColor: oppositeColor(attackerColor),
                  capturedType: capInfo.actualType,
                  wasHidden: capInfo.wasHidden,
                  startX: info.startX,
                  startY: info.startY,
                  startDiameterPx: info.startDiameterPx,
                  durationMs: computeTransferDurationMs(screenDist),
                },
              });
            },
          },
          () => {
            attackerDone = true;
            if (!handoffFired) {
              flightDone = true;
              useGameStore.setState({ pendingCaptureTray: null });
            }
            maybeFinish();
          },
        );
      } else {
        rendererRef.animateMove(
          {
            pieceId: record.movedPieceId,
            from: record.move.from,
            to: record.move.to,
            capturedId: record.captured?.id ?? null,
            flipReveal: record.revealedType
              ? { color: record.color, revealedType: record.revealedType }
              : null,
            soundHooks,
          },
          finishAnim,
        );
      }
    }

    rendererRef?.setSelection(null, [], () => false);
    rendererRef?.setHintMove(null);
    rendererRef?.setLastMove(record.move);
    const checkingSquares = syncCheckIndicator('banqi', nextStatus, banqiGame.currentTurn);

    if (record.revealedType) {
      const sideLabel = record.color === 'w' ? 'Đỏ' : 'Đen';
      showRevealToast(`${sideLabel} lật được quân ${PIECE_VN_MAP[record.revealedType]}`);
    }

    if (nextStatus.over) {
      gameClock.stop();
      soundManager.playGameOver(nextStatus.winner === state.playerColor);
    } else {
      if (!rendererRef) {
        if (record.check) soundManager.playCheck();
        else if (record.wasHiddenMove) soundManager.playFlip();
        else if (record.captured) soundManager.playCapture();
        else soundManager.playMove();
      }
      gameClock.switchTurn(banqiGame.currentTurn);
    }

    const isAiNext = !nextStatus.over && banqiGame.currentTurn !== state.playerColor;

    useGameStore.setState({
      selectedSquare: null,
      legalMovesForSelected: [],
      hintMove: null,
      warningAlert: null,
      turn: banqiGame.currentTurn,
      status: nextStatus,
      checkBannerVisible: nextStatus.inCheck,
      checkingSquares,
      moveHistory: banqiGame.moves.map((m, i) => ({
        ply: i + 1,
        color: m.color,
        ucci: m.ucci,
        notation: m.notation,
        check: m.check,
        revealedType: m.revealedType,
      })),
      capturedByRed: caps.byRed,
      capturedByBlack: caps.byBlack,
      pendingCaptureTray: pendingBanqiTrayPatch,
      canUndo: undoInfo.canUndo,
      undoBlockedReason: undoInfo.reason,
    });
    updateRendererLock();

    if (nextStatus.over) {
      finalizeMatchRecord(
        'banqi',
        state.difficulty,
        state.playerColor,
        nextStatus,
        banqiGame.moves.length,
      );
    }

    if (isAiNext) {
      void triggerAiTurn(expectedGeneration);
    }
  }
}

async function triggerAiTurn(gen: number): Promise<void> {
  const state = useGameStore.getState();
  if (gen !== matchGeneration || state.status.over) return;

  useGameStore.setState({ aiThinking: true });
  updateRendererLock();

  try {
    const snap = gameClock.snapshot();
    const aiColor = oppositeColor(state.playerColor);
    const aiTotal = snap.totalRemainingMs[aiColor];
    const maxBudget =
      snap.turnRemainingMs !== null
        ? Math.max(250, Math.min(snap.turnRemainingMs - 400, aiTotal ?? snap.turnRemainingMs))
        : undefined;

    if (state.mode === 'xiangqi' && xiangqiGame) {
      const res = await getXiangqiEngine().searchMove({
        fen: xiangqiGame.fen,
        historyUcci: xiangqiGame.getUcciMoveList(),
        recentZobristKeys: xiangqiGame.moves.map((m) => m.zobristAfter),
        difficulty: state.difficulty,
        movetimeMsOverride: maxBudget ? Math.min(maxBudget, 3500) : undefined,
      });
      if (gen !== matchGeneration || !xiangqiGame || xiangqiGame.status().over) return;
      await waitForAnimationIdle(gen);
      if (gen !== matchGeneration || !xiangqiGame || xiangqiGame.status().over) return;

      useGameStore.setState({
        aiThinking: false,
        engineTelemetry: {
          depth: res.depth,
          score: res.score,
          nodes: res.nodes,
          nps: res.nps,
        },
        engineStatus: getXiangqiEngine().getStatus(),
      });
      commitMoveAndProceed(res.move, gen);
    } else if (state.mode === 'banqi' && banqiGame) {
      const res = await getBanqiEngine().searchMove({
        publicView: banqiGame.getPublicView(),
        difficulty: state.difficulty,
        movetimeMsOverride: maxBudget ? Math.min(maxBudget, 2800) : undefined,
      });
      if (gen !== matchGeneration || !banqiGame || banqiGame.status().over) return;
      await waitForAnimationIdle(gen);
      if (gen !== matchGeneration || !banqiGame || banqiGame.status().over) return;

      useGameStore.setState({
        aiThinking: false,
        engineTelemetry: {
          depth: res.depth,
          score: res.score,
          nodes: res.nodes,
          nps: res.nps,
        },
      });
      commitMoveAndProceed(res.move, gen);
    }
  } catch {
    if (gen === matchGeneration) {
      useGameStore.setState({ aiThinking: false });
      updateRendererLock();
    }
  }
}

// Safe read-only test inspection bridge + move-attempt hook for E2E verification
if (typeof window !== 'undefined') {
  (
    window as unknown as {
      __KYDAO_TEST__?: {
        getSquareClientPos: (file: number, rank: number) => { x: number; y: number } | null;
        getRenderMetrics: () => ReturnType<BoardRenderer3D['getRenderMetrics']> | null;
        attemptMoveUcci: (ucci: string) => void;
        getPublicState: () => {
          screen: string;
          mode: GameMode;
          turn: Color;
          aiThinking: boolean;
          isAnimating: boolean;
          activeCaptureFlight: boolean;
          capturedByRedCount: number;
          capturedByBlackCount: number;
          moveCount: number;
          engineTier: string;
          over: boolean;
          inCheck: boolean;
          checkingCount: number;
          canUndo: boolean;
          warningTitle: string | null;
        };
      };
    }
  ).__KYDAO_TEST__ = {
    getSquareClientPos(file, rank) {
      return rendererRef ? rendererRef.getSquareClientPosition({ file, rank }) : null;
    },
    getRenderMetrics() {
      return rendererRef ? rendererRef.getRenderMetrics() : null;
    },
    attemptMoveUcci(ucci) {
      useGameStore.getState().handleMoveAttempt(ucciToMove(ucci));
    },
    getPublicState() {
      const s = useGameStore.getState();
      return {
        screen: s.screen,
        mode: s.mode,
        turn: s.turn,
        aiThinking: s.aiThinking,
        isAnimating: s.isAnimating,
        activeCaptureFlight: s.activeCaptureFlight !== null,
        capturedByRedCount: s.capturedByRed.length,
        capturedByBlackCount: s.capturedByBlack.length,
        moveCount: s.moveHistory.length,
        engineTier: s.engineStatus.tier,
        over: s.status.over,
        inCheck: s.status.inCheck,
        checkingCount: s.checkingSquares.length,
        canUndo: s.canUndo,
        warningTitle: s.warningAlert?.title ?? null,
      };
    },
  };
}
