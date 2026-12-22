import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getPlayerEmblemUrl, preloadPieceArtAssets } from '../assets/game/pieceArtCatalog';
import { DIFFICULTY_LEVELS } from '../config/aiLevels';
import { formatScoreLabel } from '../engine/types';
import { BoardRenderer3D } from '../renderer/BoardRenderer3D';
import { oppositeColor } from '../rules/types';
import { useGameStore } from '../state/gameStore';
import { CapturedTray } from './CapturedTray';
import { CaptureFlightOverlay } from './CaptureFlightOverlay';
import { ClockDisplay } from './ClockDisplay';
import btn from './GameButton.module.css';
import styles from './GameScreen.module.css';
import {
  IconArrowLeft,
  IconBook,
  IconCamera,
  IconClose,
  IconFlag,
  IconHandshake,
  IconHint,
  IconInfo,
  IconList,
  IconMore,
  IconPause,
  IconPlay,
  IconRestart,
  IconSettings,
  IconShieldAlert,
  IconUndo,
  IconVolumeOff,
  IconVolumeOn,
  IconWarning,
} from './Icons';
import { MoveHistory } from './MoveHistory';
import { SceneryBackdrop } from './SceneryBackdrop';

type MobileDrawer = 'none' | 'history' | 'more';

const MOBILE_DRAWER_QUERY =
  '(max-width: 900px), ((max-width: 1080px) and (orientation: portrait)), ((max-height: 520px) and (orientation: landscape))';

function useMobileDrawerMode(): boolean {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(MOBILE_DRAWER_QUERY).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(MOBILE_DRAWER_QUERY);
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  return isMobile;
}

function useCompactTrayMode(): boolean {
  const [compact, setCompact] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 1180 || window.innerHeight <= 520;
  });

  useEffect(() => {
    const update = () => {
      setCompact(window.innerWidth < 1180 || window.innerHeight <= 520);
    };
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return compact;
}

export function GameScreen() {
  const boardHostRef = useRef<HTMLDivElement | null>(null);
  const [drawer, setDrawer] = useState<MobileDrawer>('none');
  const isMobileDrawer = useMobileDrawerMode();
  const compactTray = useCompactTrayMode();

  const mode = useGameStore((s) => s.mode);
  const difficulty = useGameStore((s) => s.difficulty);
  const playerColor = useGameStore((s) => s.playerColor);
  const settings = useGameStore((s) => s.settings);
  const engineStatus = useGameStore((s) => s.engineStatus);
  const engineTelemetry = useGameStore((s) => s.engineTelemetry);
  const aiThinking = useGameStore((s) => s.aiThinking);
  const isAnimating = useGameStore((s) => s.isAnimating);
  const hintLoading = useGameStore((s) => s.hintLoading);
  const hoveredPieceTooltip = useGameStore((s) => s.hoveredPieceTooltip);
  const turn = useGameStore((s) => s.turn);
  const status = useGameStore((s) => s.status);
  const moveHistory = useGameStore((s) => s.moveHistory);
  const capturedByRed = useGameStore((s) => s.capturedByRed);
  const capturedByBlack = useGameStore((s) => s.capturedByBlack);
  const pendingCaptureTray = useGameStore((s) => s.pendingCaptureTray);
  const justArrivedTray = useGameStore((s) => s.justArrivedTray);
  const canUndo = useGameStore((s) => s.canUndo);
  const undoBlockedReason = useGameStore((s) => s.undoBlockedReason);
  const paused = useGameStore((s) => s.paused);
  const checkBannerVisible = useGameStore((s) => s.checkBannerVisible);
  const revealBannerText = useGameStore((s) => s.revealBannerText);
  const warningAlert = useGameStore((s) => s.warningAlert);
  const clockSnapshot = useGameStore((s) => s.clockSnapshot);

  const attachRenderer = useGameStore((s) => s.attachRenderer);
  const handleSquareSelect = useGameStore((s) => s.handleSquareSelect);
  const handleMoveAttempt = useGameStore((s) => s.handleMoveAttempt);
  const handlePieceHover = useGameStore((s) => s.handlePieceHover);
  const handleLockedBoardClick = useGameStore((s) => s.handleLockedBoardClick);
  const dismissWarning = useGameStore((s) => s.dismissWarning);
  const requestHint = useGameStore((s) => s.requestHint);
  const undoLastTurn = useGameStore((s) => s.undoLastTurn);
  const offerDraw = useGameStore((s) => s.offerDraw);
  const togglePause = useGameStore((s) => s.togglePause);
  const toggleSound = useGameStore((s) => s.toggleSound);
  const toggleCameraAngle = useGameStore((s) => s.toggleCameraAngle);
  const setConfirmModal = useGameStore((s) => s.setConfirmModal);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const setRulesOpen = useGameStore((s) => s.setRulesOpen);
  const restartMatch = useGameStore((s) => s.restartMatch);
  const returnToMenu = useGameStore((s) => s.returnToMenu);

  useEffect(() => {
    preloadPieceArtAssets();
    const el = boardHostRef.current;
    if (!el) return;
    const renderer = new BoardRenderer3D(el, {
      onSquareSelect: (sq) => handleSquareSelect(sq),
      onMoveAttempt: (move) => handleMoveAttempt(move),
      onLockedClick: () => handleLockedBoardClick(),
      onPieceHover: (info) => handlePieceHover(info),
    });
    attachRenderer(renderer);
    return () => {
      attachRenderer(null);
      renderer.destroy();
    };
  }, [
    attachRenderer,
    handleSquareSelect,
    handleMoveAttempt,
    handleLockedBoardClick,
    handlePieceHover,
  ]);

  const aiColor = oppositeColor(playerColor);
  const aiCaptures = aiColor === 'w' ? capturedByRed : capturedByBlack;
  const playerCaptures = playerColor === 'w' ? capturedByRed : capturedByBlack;

  const isPlayerTurn = !status.over && turn === playerColor;
  const isAiTurn = !status.over && turn === aiColor;
  const evalText = engineTelemetry
    ? formatScoreLabel(engineTelemetry.score, playerColor)
    : null;

  const closeDrawer = () => setDrawer('none');

  useEffect(() => {
    if (!isMobileDrawer && drawer !== 'none') {
      setDrawer('none');
    }
  }, [isMobileDrawer, drawer]);

  useEffect(() => {
    if (drawer === 'none') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer('none');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawer]);

  const renderMoreSheetContent = () => (
    <>
      <div className={styles.sheetHeader}>
        <span>Tùy chọn trận đấu</span>
        <button
          type="button"
          className={styles.sheetClose}
          onClick={closeDrawer}
          aria-label="Đóng tùy chọn"
        >
          <IconClose size={16} />
        </button>
      </div>

      <div className={styles.secondaryActions}>
        <button
          type="button"
          className={`${btn.btn} ${btn.secondary} ${styles.actionBtn}`}
          onClick={() => {
            closeDrawer();
            offerDraw();
          }}
          disabled={status.over || paused || aiThinking || isAnimating}
          data-testid="draw-btn"
        >
          <IconHandshake size={15} />
          <span>Cầu hòa</span>
        </button>

        <button
          type="button"
          className={`${btn.btn} ${btn.secondary} ${styles.actionBtn}`}
          onClick={() => {
            closeDrawer();
            if (status.over || moveHistory.length === 0) {
              restartMatch();
            } else {
              setConfirmModal('restart');
            }
          }}
          data-testid="restart-btn"
        >
          <IconRestart size={15} />
          <span>Chơi lại</span>
        </button>

        <button
          type="button"
          className={`${btn.btn} ${btn.dangerSoft} ${styles.actionBtn} ${styles.resignSpan}`}
          onClick={() => {
            closeDrawer();
            setConfirmModal('resign');
          }}
          disabled={status.over}
          data-testid="resign-btn"
        >
          <IconFlag size={15} />
          <span>Đầu hàng</span>
        </button>
      </div>

      <div className={styles.utilityRow}>
        <button
          type="button"
          className={`${btn.btn} ${btn.sm} ${btn.secondary} ${styles.utilBtn}`}
          onClick={toggleSound}
          data-testid="sound-toggle-btn"
        >
          {settings.soundEnabled ? <IconVolumeOn size={14} /> : <IconVolumeOff size={14} />}
          <span>{settings.soundEnabled ? 'Âm thanh: Bật' : 'Âm thanh: Tắt'}</span>
        </button>
        <button
          type="button"
          className={`${btn.btn} ${btn.sm} ${btn.secondary} ${styles.utilBtn}`}
          onClick={toggleCameraAngle}
          data-testid="camera-toggle-btn"
        >
          <IconCamera size={14} />
          <span>{settings.cameraAngle === 'classic-3d' ? 'Góc nhìn: 2.5D' : 'Góc nhìn: Phẳng'}</span>
        </button>
        <button
          type="button"
          className={`${btn.btn} ${btn.sm} ${btn.secondary} ${styles.utilBtn}`}
          onClick={() => {
            closeDrawer();
            setSettingsOpen(true);
          }}
          data-testid="game-settings-btn"
        >
          <IconSettings size={14} />
          <span>Cài đặt</span>
        </button>
        <button
          type="button"
          className={`${btn.btn} ${btn.sm} ${btn.secondary} ${styles.utilBtn}`}
          onClick={() => {
            closeDrawer();
            setRulesOpen(true);
          }}
          data-testid="game-rules-btn"
        >
          <IconBook size={14} />
          <span>Luật chơi</span>
        </button>
      </div>

      <button
        type="button"
        className={`${btn.btn} ${btn.secondary} ${styles.mobileBackBtn}`}
        onClick={() => {
          closeDrawer();
          if (status.over || moveHistory.length === 0) {
            returnToMenu();
          } else {
            setConfirmModal('menu');
          }
        }}
      >
        <IconArrowLeft size={15} />
        <span>Về màn hình chọn chế độ</span>
      </button>
    </>
  );

  const mobilePortalOverlay =
    isMobileDrawer && drawer !== 'none' && typeof document !== 'undefined'
      ? createPortal(
          <>
            <div
              className={styles.portalBackdrop}
              onClick={closeDrawer}
              aria-hidden="true"
              data-testid="mobile-drawer-backdrop"
            />
            {drawer === 'history' ? (
              <div className={styles.portalHistorySheet}>
                <MoveHistory moves={moveHistory} onCloseMobile={closeDrawer} />
              </div>
            ) : (
              <div className={styles.portalSheet}>{renderMoreSheetContent()}</div>
            )}
          </>,
          document.body,
        )
      : null;

  return (
    <div className={styles.pageRoot}>
      <SceneryBackdrop />

      <div className={styles.layout} data-testid="game-screen">
        {/* Opponent Arena Plaque */}
        <header
          className={`${styles.playerBar} ${styles.opponentBar} ${isAiTurn ? styles.barActive : ''}`}
        >
          <div className={styles.identity}>
            <div className={styles.avatar}>
              <img
                src={getPlayerEmblemUrl(aiColor)}
                alt={aiColor === 'w' ? 'Huy hiệu Đỏ' : 'Huy hiệu Đen'}
                className={styles.avatarImg}
                draggable={false}
              />
            </div>
            <div className={styles.meta}>
              <div className={styles.nameRow}>
                <span
                  className={styles.playerName}
                  title={`AI Kỳ Đạo · ${DIFFICULTY_LEVELS[difficulty].label}`}
                >
                  AI Kỳ Đạo · {DIFFICULTY_LEVELS[difficulty].label}
                </span>
              </div>
              <div className={styles.badgeRow}>
                <span
                  className={styles.engineBadge}
                  data-testid="engine-badge"
                  title={engineStatus.label}
                >
                  {engineStatus.label}
                </span>
              </div>
              <div className={styles.statusRow}>
                {aiThinking ? (
                  <span className={styles.thinkingBadge} data-testid="ai-thinking">
                    <span className={styles.pulseDot} aria-hidden="true" />
                    <span className={styles.badgeText}>Đang tính…</span>
                  </span>
                ) : engineStatus.tier === 'pikafish-loading' &&
                  engineStatus.netProgress !== null ? (
                  <span className={styles.netProgress}>
                    Nạp NNUE: {engineStatus.netProgress}%
                  </span>
                ) : engineTelemetry ? (
                  <span className={styles.statusIdle}>
                    Độ sâu {engineTelemetry.depth} · Điểm {evalText}
                  </span>
                ) : (
                  <span className={styles.statusIdle}>{engineStatus.detail}</span>
                )}
              </div>
            </div>
          </div>

          <div className={styles.clockSlot}>
            <ClockDisplay color={aiColor} snapshot={clockSnapshot} isActive={isAiTurn} />
          </div>

          <div className={styles.traySlot}>
            <CapturedTray
              ownerColor={aiColor}
              items={aiCaptures}
              pendingCount={
                pendingCaptureTray?.attackerColor === aiColor ? pendingCaptureTray.count : 0
              }
              justArrivedIndex={
                justArrivedTray?.attackerColor === aiColor ? justArrivedTray.index : null
              }
              compact={compactTray}
            />
          </div>
        </header>

        {/* Dominant Central 2.5D Board Viewport */}
        <div className={styles.boardStage}>
          <div className={styles.canvasHost} ref={boardHostRef} data-testid="board-3d-host" />

          {warningAlert ? (
            <div
              key={warningAlert.id}
              className={`${styles.warningPopup} ${
                warningAlert.severity === 'error'
                  ? styles.warnError
                  : warningAlert.severity === 'warning'
                    ? styles.warnAmber
                    : styles.warnInfo
              }`}
              role="alert"
              data-testid="illegal-move-popup"
            >
              <span className={styles.warnIcon}>
                {warningAlert.severity === 'error' ? (
                  <IconShieldAlert size={18} />
                ) : warningAlert.severity === 'warning' ? (
                  <IconWarning size={18} />
                ) : (
                  <IconInfo size={18} />
                )}
              </span>
              <div className={styles.warnContent}>
                <strong className={styles.warnTitle}>{warningAlert.title}</strong>
                <span className={styles.warnMessage}>{warningAlert.message}</span>
              </div>
              <button
                type="button"
                className={styles.warnClose}
                onClick={dismissWarning}
                aria-label="Đóng thông báo"
              >
                <IconClose size={15} />
              </button>
            </div>
          ) : null}

          {checkBannerVisible && !status.over && !warningAlert ? (
            <div className={styles.checkBanner} role="status" data-testid="check-banner">
              <IconShieldAlert size={16} />
              <span>CHIẾU TƯỚNG</span>
            </div>
          ) : null}

          {revealBannerText && !status.over ? (
            <div className={styles.revealToast} role="status" data-testid="reveal-toast">
              {revealBannerText}
            </div>
          ) : null}

          {hoveredPieceTooltip && !paused ? (
            <div
              className={styles.pieceTooltip}
              style={{
                left: `${hoveredPieceTooltip.clientX + 14}px`,
                top: `${Math.max(12, hoveredPieceTooltip.clientY - 40)}px`,
              }}
              data-testid="piece-tooltip"
            >
              <strong>{hoveredPieceTooltip.label}</strong>
              {hoveredPieceTooltip.sublabel ? <small>{hoveredPieceTooltip.sublabel}</small> : null}
            </div>
          ) : null}

          {paused && !status.over ? (
            <div className={styles.pauseOverlay} data-testid="pause-overlay">
              <div className={styles.pauseBox}>
                <div className={styles.pauseIcon}>
                  <IconPause size={22} />
                </div>
                <h3>Trận đấu đang tạm dừng</h3>
                <p>Đồng hồ đã dừng lại. Nhấn Tiếp tục để trở lại ván cờ.</p>
                <button
                  type="button"
                  className={`${btn.btn} ${btn.primary} ${btn.lg}`}
                  onClick={togglePause}
                  data-testid="resume-btn"
                >
                  <IconPlay size={16} />
                  <span>Tiếp tục ván đấu</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Player Arena Plaque */}
        <footer
          className={`${styles.playerBar} ${styles.selfBar} ${isPlayerTurn ? styles.barActive : ''}`}
        >
          <div className={styles.identity}>
            <div className={styles.avatar}>
              <img
                src={getPlayerEmblemUrl(playerColor)}
                alt={playerColor === 'w' ? 'Huy hiệu Đỏ' : 'Huy hiệu Đen'}
                className={styles.avatarImg}
                draggable={false}
              />
            </div>
            <div className={styles.meta}>
              <div className={styles.nameRow}>
                <span className={styles.playerName}>
                  Bạn ({playerColor === 'w' ? 'Quân Đỏ' : 'Quân Đen'})
                </span>
              </div>
              <div className={styles.statusRow}>
                {isPlayerTurn ? (
                  <span className={styles.yourTurnBadge} data-testid="your-turn-badge">
                    Lượt của bạn
                  </span>
                ) : (
                  <span className={styles.statusIdle}>
                    {mode === 'xiangqi' ? 'Cờ Tướng chuẩn' : 'Cờ Úp Việt Nam'}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className={styles.clockSlot}>
            <ClockDisplay color={playerColor} snapshot={clockSnapshot} isActive={isPlayerTurn} />
          </div>

          <div className={styles.traySlot}>
            <CapturedTray
              ownerColor={playerColor}
              items={playerCaptures}
              pendingCount={
                pendingCaptureTray?.attackerColor === playerColor ? pendingCaptureTray.count : 0
              }
              justArrivedIndex={
                justArrivedTray?.attackerColor === playerColor ? justArrivedTray.index : null
              }
              compact={compactTray}
            />
          </div>
        </footer>

        {/* Unified Controls Console */}
        <aside className={styles.sidebar}>
          <div className={styles.sideHeader}>
            <div className={styles.sideModeMeta}>
              <div className={styles.sideMode}>
                {mode === 'xiangqi' ? 'Cờ Tướng' : 'Cờ Úp'}
              </div>
              <div className={styles.sideSub}>
                AI: {DIFFICULTY_LEVELS[difficulty].label}
              </div>
            </div>
            <button
              type="button"
              className={`${btn.btn} ${btn.sm} ${btn.teal}`}
              onClick={() => {
                closeDrawer();
                if (status.over || moveHistory.length === 0) {
                  returnToMenu();
                } else {
                  setConfirmModal('menu');
                }
              }}
              data-testid="back-menu-btn"
            >
              <IconArrowLeft size={14} />
              <span>Chọn chế độ</span>
            </button>
          </div>

          <div className={styles.sideBody}>
            {!isMobileDrawer ? (
              <>
                <div className={styles.historySection}>
                  <MoveHistory moves={moveHistory} onCloseMobile={closeDrawer} />
                </div>
                <div className={styles.secondarySheet}>{renderMoreSheetContent()}</div>
              </>
            ) : null}

            <div className={styles.primaryDock}>
              <button
                type="button"
                className={`${btn.btn} ${btn.primary} ${styles.actionBtn} ${styles.hintBtn}`}
                onClick={requestHint}
                disabled={!isPlayerTurn || paused || aiThinking || isAnimating || hintLoading}
                data-testid="hint-btn"
              >
                <IconHint size={15} />
                <span>{hintLoading ? 'Tìm…' : 'Gợi ý'}</span>
              </button>

              <button
                type="button"
                className={`${btn.btn} ${btn.secondary} ${styles.actionBtn}`}
                onClick={undoLastTurn}
                disabled={!canUndo || paused || aiThinking || isAnimating || status.over}
                title={undoBlockedReason ?? 'Quay lại trước lượt đi của bạn'}
                data-testid="undo-btn"
              >
                <IconUndo size={15} />
                <span>Đi lại</span>
              </button>

              <button
                type="button"
                className={`${btn.btn} ${btn.secondary} ${styles.actionBtn}`}
                onClick={togglePause}
                disabled={status.over}
                data-testid="pause-btn"
              >
                {paused ? <IconPlay size={15} /> : <IconPause size={15} />}
                <span>{paused ? 'Tiếp tục' : 'Tạm dừng'}</span>
              </button>

              <button
                type="button"
                className={`${btn.btn} ${btn.secondary} ${styles.mobileOnlyBtn} ${
                  drawer === 'history' ? styles.mobileBtnActive : ''
                }`}
                onClick={() => setDrawer((d) => (d === 'history' ? 'none' : 'history'))}
                data-testid="mobile-history-btn"
              >
                <IconList size={15} />
                <span>Lịch sử</span>
              </button>

              <button
                type="button"
                className={`${btn.btn} ${btn.secondary} ${styles.mobileOnlyBtn} ${
                  drawer === 'more' ? styles.mobileBtnActive : ''
                }`}
                onClick={() => setDrawer((d) => (d === 'more' ? 'none' : 'more'))}
                data-testid="mobile-more-btn"
              >
                <IconMore size={15} />
                <span>Thêm</span>
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile sheets & backdrop portaled to document.body */}
      {mobilePortalOverlay}

      {/* Unclipped fullscreen screen-space transfer overlay for Capture-to-Tray */}
      <CaptureFlightOverlay />
    </div>
  );
}
