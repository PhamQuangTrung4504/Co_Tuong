import { create } from 'zustand';
import { SoundManager } from '../audio/SoundManager';
import type { DifficultyId } from '../config/aiLevels';
import type { TimeControlId } from '../config/timeControls';
import { BanqiEngineManager } from '../engine/banqi/engineManager';
import type { EngineStatusInfo, SearchScore } from '../engine/types';
import { XiangqiEngineManager } from '../engine/xiangqi/engineManager';
import {
  loadSettings,
  saveSettings,
  type CameraAngleMode,
  type GraphicsQuality,
  type UserSettings,
} from '../persistence/settingsStore';
import type { BoardRenderer3D, RenderPieceItem } from '../renderer/BoardRenderer3D';
import { BanqiGame } from '../rules/banqi/game';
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
import { findGeneral } from '../rules/xiangqi/board';
import { findBanqiGeneral } from '../rules/banqi/moveGen';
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

export type ConfirmActionType = 'resign' | 'restart' | 'menu' | null;

interface GameStoreState {
  screen: 'menu' | 'game';
  mode: GameMode;
  difficulty: DifficultyId;
  playerColor: Color;
  settings: UserSettings;

  engineStatus: EngineStatusInfo;
  engineTelemetry: {
    depth: number;
    score: SearchScore | null;
    nodes: number;
    nps: number;
  } | null;

  aiThinking: boolean;
  hintLoading: boolean;
  hintMove: Move | null;
  selectedSquare: Square | null;
  legalMovesForSelected: Move[];

  turn: Color;
  status: GameStatus;
  moveHistory: DisplayMoveEntry[];
  capturedByRed: CapturedTrayItem[];
  capturedByBlack: CapturedTrayItem[];
  canUndo: boolean;
  undoBlockedReason: string | null;

  paused: boolean;
  checkBannerVisible: boolean;
  revealBannerText: string | null;
  clockSnapshot: ClockSnapshot;

  confirmModal: ConfirmActionType;
  settingsOpen: boolean;
  rulesOpen: boolean;

  startMatch: (opts: {
    mode: GameMode;
    difficulty: DifficultyId;
    playerColor: Color;
    timeControlId?: TimeControlId;
  }) => void;
  attachRenderer: (renderer: BoardRenderer3D | null) => void;
  handleSquareSelect: (sq: Square) => void;
  handleMoveAttempt: (move: Move) => void;
  requestHint: () => void;
  undoLastTurn: () => void;
  togglePause: () => void;
  resignMatch: () => void;
  restartMatch: () => void;
  returnToMenu: () => void;
  toggleSound: () => void;
  toggleCameraAngle: () => void;
  updateSettings: (patch: Partial<UserSettings>) => void;
  setConfirmModal: (action: ConfirmActionType) => void;
  setSettingsOpen: (open: boolean) => void;
  setRulesOpen: (open: boolean) => void;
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
  // Uses PublicBanqiView strictly for piece identities so hidden pieces never expose actualType to renderer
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

function syncCheckIndicator(mode: GameMode, status: GameStatus, turn: Color): void {
  if (!rendererRef) return;
  if (!status.inCheck) {
    rendererRef.setCheckSquare(null);
    return;
  }
  if (mode === 'xiangqi' && xiangqiGame) {
    rendererRef.setCheckSquare(findGeneral(xiangqiGame.getPosition().board, turn));
  } else if (mode === 'banqi' && banqiGame) {
    rendererRef.setCheckSquare(findBanqiGeneral(banqiGame.getPublicView().board, turn));
  }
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

export const useGameStore = create<GameStoreState>((set, get) => ({
  screen: 'menu',
  mode: 'xiangqi',
  difficulty: initialSettings.defaultDifficulty,
  playerColor: initialSettings.defaultPlayerColor,
  settings: initialSettings,

  engineStatus: getXiangqiEngine().getStatus(),
  engineTelemetry: null,

  aiThinking: false,
  hintLoading: false,
  hintMove: null,
  selectedSquare: null,
  legalMovesForSelected: [],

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

  paused: false,
  checkBannerVisible: false,
  revealBannerText: null,
  clockSnapshot: gameClock.snapshot(),

  confirmModal: null,
  settingsOpen: false,
  rulesOpen: false,

  preloadXiangqiEngine() {
    void getXiangqiEngine().init();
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
    renderer.setInteractionLocked(
      state.paused || state.aiThinking || state.status.over || state.turn !== state.playerColor,
    );
  },

  startMatch({ mode, difficulty, playerColor, timeControlId }) {
    matchGeneration++;
    const gen = matchGeneration;

    getXiangqiEngine().cancel();
    getBanqiEngine().cancel();

    const currentSettings = get().settings;
    const activeTimeId = timeControlId ?? currentSettings.timeControlId;
    const nextSettings: UserSettings = {
      ...currentSettings,
      defaultDifficulty: difficulty,
      defaultPlayerColor: playerColor,
      timeControlId: activeTimeId,
    };
    saveSettings(nextSettings);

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
      engineStatus:
        mode === 'xiangqi' ? getXiangqiEngine().getStatus() : getBanqiEngine().getStatus(),
      engineTelemetry: null,
      aiThinking: false,
      hintLoading: false,
      hintMove: null,
      selectedSquare: null,
      legalMovesForSelected: [],
      turn: 'w',
      status: initialStatus,
      moveHistory: [],
      capturedByRed: [],
      capturedByBlack: [],
      canUndo: false,
      undoBlockedReason: null,
      paused: false,
      checkBannerVisible: false,
      revealBannerText: null,
      clockSnapshot: gameClock.snapshot(),
      confirmModal: null,
    });

    if (rendererRef) {
      rendererRef.setPerspective(playerColor);
      rendererRef.setHintMove(null);
      rendererRef.setLastMove(null);
      rendererRef.setCheckSquare(null);
      rendererRef.setSelection(null, [], () => false);
      if (mode === 'xiangqi' && xiangqiGame) {
        rendererRef.syncBoard(
          toXiangqiRenderItems(xiangqiGame.getPosition().board, xiangqiIdGrid),
          true,
        );
      } else if (mode === 'banqi' && banqiGame) {
        rendererRef.syncBoard(toBanqiRenderItems(banqiGame), true);
      }
      rendererRef.setInteractionLocked(playerColor !== 'w');
    }

    if (playerColor === 'b') {
      void triggerAiTurn(gen);
    }
  },

  handleSquareSelect(sq) {
    soundManager.unlock();
    const state = get();
    if (
      state.screen !== 'game' ||
      state.paused ||
      state.aiThinking ||
      state.status.over ||
      state.turn !== state.playerColor
    ) {
      return;
    }

    if (state.mode === 'xiangqi' && xiangqiGame) {
      const pos = xiangqiGame.getPosition();
      const piece = pos.board[squareIndex(sq.file, sq.rank)];
      if (!piece || piece.color !== state.playerColor) {
        rendererRef?.setSelection(null, [], () => false);
        set({ selectedSquare: null, legalMovesForSelected: [] });
        return;
      }
      const legal = xiangqiGame.legalMovesFrom(sq);
      soundManager.playSelect();
      rendererRef?.setSelection(
        sq,
        legal,
        (target) => pos.board[squareIndex(target.file, target.rank)] !== null,
      );
      set({ selectedSquare: sq, legalMovesForSelected: legal });
    } else if (state.mode === 'banqi' && banqiGame) {
      const view = banqiGame.getPublicView();
      const piece = view.board[squareIndex(sq.file, sq.rank)];
      if (!piece || piece.color !== state.playerColor) {
        rendererRef?.setSelection(null, [], () => false);
        set({ selectedSquare: null, legalMovesForSelected: [] });
        return;
      }
      const legal = banqiGame.legalMovesFrom(sq);
      soundManager.playSelect();
      rendererRef?.setSelection(
        sq,
        legal,
        (target) => view.board[squareIndex(target.file, target.rank)] !== null,
      );
      set({ selectedSquare: sq, legalMovesForSelected: legal });
    }
  },

  handleMoveAttempt(move) {
    soundManager.unlock();
    const state = get();
    if (
      state.screen !== 'game' ||
      state.paused ||
      state.aiThinking ||
      state.status.over ||
      state.turn !== state.playerColor
    ) {
      return;
    }
    commitMoveAndProceed(move, matchGeneration);
  },

  requestHint() {
    soundManager.unlock();
    const state = get();
    if (
      state.screen !== 'game' ||
      state.paused ||
      state.aiThinking ||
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
    if (state.screen !== 'game' || state.status.over) return;

    if (state.mode === 'xiangqi' && xiangqiGame) {
      const wasAiThinking = state.aiThinking;
      if (wasAiThinking) {
        matchGeneration++;
        getXiangqiEngine().cancel();
      }
      const stepsToUndo = wasAiThinking
        ? 1
        : xiangqiGame.turn === state.playerColor
          ? 2
          : 1;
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

      rendererRef?.setHintMove(null);
      rendererRef?.setSelection(null, [], () => false);
      rendererRef?.syncBoard(toXiangqiRenderItems(pos.board, xiangqiIdGrid), false);
      rendererRef?.setLastMove(xiangqiGame.lastMove?.move ?? null);
      syncCheckIndicator('xiangqi', nextStatus, xiangqiGame.turn);
      rendererRef?.setInteractionLocked(state.paused || xiangqiGame.turn !== state.playerColor);

      set({
        aiThinking: false,
        hintMove: null,
        selectedSquare: null,
        legalMovesForSelected: [],
        turn: xiangqiGame.turn,
        status: nextStatus,
        checkBannerVisible: nextStatus.inCheck,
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
    } else if (state.mode === 'banqi' && banqiGame) {
      const wasAiThinking = state.aiThinking;
      const steps = wasAiThinking ? 1 : banqiGame.currentTurn === state.playerColor ? 2 : 1;
      const check = banqiGame.canUndoSteps(steps);
      if (!check.allowed) {
        set({ canUndo: false, undoBlockedReason: check.reason ?? null });
        if (check.reason) showRevealToast(check.reason);
        return;
      }
      if (wasAiThinking) {
        matchGeneration++;
        getBanqiEngine().cancel();
      }
      banqiGame.undoSteps(steps);
      const nextStatus = banqiGame.status();
      const caps = computeCapturedFromBanqi(banqiGame);
      const undoInfo = refreshUndoState('banqi', state.playerColor, false);

      gameClock.switchTurn(banqiGame.currentTurn);
      if (state.paused) gameClock.pause();

      rendererRef?.setHintMove(null);
      rendererRef?.setSelection(null, [], () => false);
      rendererRef?.syncBoard(toBanqiRenderItems(banqiGame), false);
      rendererRef?.setLastMove(banqiGame.lastMove?.move ?? null);
      syncCheckIndicator('banqi', nextStatus, banqiGame.currentTurn);
      rendererRef?.setInteractionLocked(state.paused || banqiGame.currentTurn !== state.playerColor);

      set({
        aiThinking: false,
        hintMove: null,
        selectedSquare: null,
        legalMovesForSelected: [],
        turn: banqiGame.currentTurn,
        status: nextStatus,
        checkBannerVisible: nextStatus.inCheck,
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
    }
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
    rendererRef?.setInteractionLocked(
      nextPaused || state.aiThinking || state.turn !== state.playerColor,
    );
    set({ paused: nextPaused });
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

    rendererRef?.setInteractionLocked(true);
    rendererRef?.setSelection(null, [], () => false);
    soundManager.playGameOver(false);

    set({
      status: nextStatus,
      aiThinking: false,
      paused: false,
      confirmModal: null,
      canUndo: false,
    });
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
    getXiangqiEngine().cancel();
    getBanqiEngine().cancel();
    gameClock.stop();
    xiangqiGame = null;
    banqiGame = null;
    rendererRef = null;
    set({
      screen: 'menu',
      aiThinking: false,
      paused: false,
      confirmModal: null,
      selectedSquare: null,
      legalMovesForSelected: [],
      hintMove: null,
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

  setRulesOpen(open) {
    set({ rulesOpen: open });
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

    rendererRef?.setInteractionLocked(true);
    rendererRef?.setSelection(null, [], () => false);
    soundManager.playGameOver(nextStatus.winner === state.playerColor);
    useGameStore.setState({
      status: nextStatus,
      aiThinking: false,
      selectedSquare: null,
      legalMovesForSelected: [],
      canUndo: false,
    });
  },
});

function commitMoveAndProceed(move: Move, expectedGeneration: number): void {
  if (expectedGeneration !== matchGeneration) return;
  const state = useGameStore.getState();

  if (state.mode === 'xiangqi' && xiangqiGame) {
    if (!xiangqiGame.isLegal(move)) return;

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

    if (movingId) {
      rendererRef?.animateMove({
        pieceId: movingId,
        from: record.move.from,
        to: record.move.to,
        capturedId,
      });
    }
    rendererRef?.setSelection(null, [], () => false);
    rendererRef?.setHintMove(null);
    rendererRef?.setLastMove(record.move);
    syncCheckIndicator('xiangqi', nextStatus, xiangqiGame.turn);

    if (nextStatus.over) {
      gameClock.stop();
      soundManager.playGameOver(nextStatus.winner === state.playerColor);
    } else {
      if (record.check) soundManager.playCheck();
      else if (record.captured) soundManager.playCapture();
      else soundManager.playMove();
      gameClock.switchTurn(xiangqiGame.turn);
    }

    const isAiNext = !nextStatus.over && xiangqiGame.turn !== state.playerColor;
    rendererRef?.setInteractionLocked(isAiNext || nextStatus.over);

    useGameStore.setState({
      selectedSquare: null,
      legalMovesForSelected: [],
      hintMove: null,
      turn: xiangqiGame.turn,
      status: nextStatus,
      checkBannerVisible: nextStatus.inCheck,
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

    if (isAiNext) {
      void triggerAiTurn(expectedGeneration);
    }
  } else if (state.mode === 'banqi' && banqiGame) {
    if (!banqiGame.isLegal(move)) return;

    const record = banqiGame.move(move);
    const nextStatus = banqiGame.status();
    const caps = computeCapturedFromBanqi(banqiGame);
    const undoInfo = refreshUndoState('banqi', state.playerColor, false);

    rendererRef?.animateMove({
      pieceId: record.movedPieceId,
      from: record.move.from,
      to: record.move.to,
      capturedId: record.captured?.id ?? null,
      flipReveal: record.revealedType
        ? { color: record.color, revealedType: record.revealedType }
        : null,
    });
    rendererRef?.setSelection(null, [], () => false);
    rendererRef?.setHintMove(null);
    rendererRef?.setLastMove(record.move);
    syncCheckIndicator('banqi', nextStatus, banqiGame.currentTurn);

    if (record.revealedType) {
      const sideLabel = record.color === 'w' ? 'Đỏ' : 'Đen';
      showRevealToast(`${sideLabel} lật được quân ${PIECE_VN_MAP[record.revealedType]}`);
    }

    if (nextStatus.over) {
      gameClock.stop();
      soundManager.playGameOver(nextStatus.winner === state.playerColor);
    } else {
      if (record.check) soundManager.playCheck();
      else if (record.wasHiddenMove) soundManager.playFlip();
      else if (record.captured) soundManager.playCapture();
      else soundManager.playMove();
      gameClock.switchTurn(banqiGame.currentTurn);
    }

    const isAiNext = !nextStatus.over && banqiGame.currentTurn !== state.playerColor;
    rendererRef?.setInteractionLocked(isAiNext || nextStatus.over);

    useGameStore.setState({
      selectedSquare: null,
      legalMovesForSelected: [],
      hintMove: null,
      turn: banqiGame.currentTurn,
      status: nextStatus,
      checkBannerVisible: nextStatus.inCheck,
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

    if (isAiNext) {
      void triggerAiTurn(expectedGeneration);
    }
  }
}

async function triggerAiTurn(gen: number): Promise<void> {
  const state = useGameStore.getState();
  if (gen !== matchGeneration || state.status.over) return;

  useGameStore.setState({ aiThinking: true });
  rendererRef?.setInteractionLocked(true);

  try {
    // Cap AI movetime safely below remaining turn/total clock so AI never flags artificially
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
        movetimeMsOverride: maxBudget
          ? Math.min(maxBudget, 3500)
          : undefined,
      });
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
      const cur = useGameStore.getState();
      rendererRef?.setInteractionLocked(cur.paused || cur.status.over);
    }
  }
}

// Read-only test inspection bridge (strictly public board state + 3D square projection)
if (typeof window !== 'undefined') {
  (
    window as unknown as {
      __KYDAO_TEST__?: {
        getSquareClientPos: (file: number, rank: number) => { x: number; y: number } | null;
        getPublicState: () => {
          screen: string;
          mode: GameMode;
          turn: Color;
          aiThinking: boolean;
          moveCount: number;
          engineTier: string;
          over: boolean;
          inCheck: boolean;
          canUndo: boolean;
        };
      };
    }
  ).__KYDAO_TEST__ = {
    getSquareClientPos(file, rank) {
      return rendererRef ? rendererRef.getSquareClientPosition({ file, rank }) : null;
    },
    getPublicState() {
      const s = useGameStore.getState();
      return {
        screen: s.screen,
        mode: s.mode,
        turn: s.turn,
        aiThinking: s.aiThinking,
        moveCount: s.moveHistory.length,
        engineTier: s.engineStatus.tier,
        over: s.status.over,
        inCheck: s.status.inCheck,
        canUndo: s.canUndo,
      };
    },
  };
}
