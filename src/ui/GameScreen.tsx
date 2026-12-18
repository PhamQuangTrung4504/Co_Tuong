import { useEffect, useRef } from 'react';
import { DIFFICULTY_LEVELS } from '../config/aiLevels';
import { formatScoreLabel } from '../engine/types';
import { BoardRenderer3D } from '../renderer/BoardRenderer3D';
import { oppositeColor, type Color, type PieceType } from '../rules/types';
import { useGameStore, type CapturedTrayItem } from '../state/gameStore';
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

const HANZI_MAP: Record<Color, Record<PieceType, string>> = {
  w: { k: '帥', a: '仕', b: '相', n: '傌', r: '俥', c: '炮', p: '兵' },
  b: { k: '將', a: '士', b: '象', n: '馬', r: '車', c: '砲', p: '卒' },
};

function CapturedStrip({ items }: { items: CapturedTrayItem[] }) {
  if (items.length === 0) {
    return <span className={styles.noCaptures}>Chưa bắt quân</span>;
  }
  return (
    <div className={styles.capturedStrip}>
      {items.map((item, idx) => (
        <span
          key={`${item.color}-${item.type}-${idx}`}
          className={`${styles.capChip} ${item.color === 'w' ? styles.capRed : styles.capBlack}`}
          title={item.wasHidden ? 'Quân úp bị ăn' : undefined}
        >
          {HANZI_MAP[item.color][item.type]}
        </span>
      ))}
    </div>
  );
}

export function GameScreen() {
  const boardHostRef = useRef<HTMLDivElement | null>(null);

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

  return (
    <div className={styles.layout} data-testid="game-screen">
      <section className={styles.arena}>
        {/* Opponent Plaque */}
        <header className={`${styles.playerBar} ${isAiTurn ? styles.barActive : ''}`}>
          <div className={styles.identity}>
            <div
              className={`${styles.avatar} ${
                aiColor === 'w' ? styles.avatarRed : styles.avatarBlack
              }`}
            >
              {aiColor === 'w' ? '帥' : '將'}
            </div>
            <div className={styles.meta}>
              <div className={styles.nameRow}>
                <span className={styles.playerName}>
                  AI Kỳ Đạo ({DIFFICULTY_LEVELS[difficulty].label})
                </span>
                <span className={styles.engineBadge} data-testid="engine-badge">
                  {engineStatus.label}
                </span>
                {aiThinking ? (
                  <span className={styles.thinkingBadge} data-testid="ai-thinking">
                    <span className={styles.pulseDot} aria-hidden="true" />
                    <span>Đang tính toán…</span>
                  </span>
                ) : null}
              </div>
              <div className={styles.subRow}>
                {engineStatus.tier === 'pikafish-loading' &&
                engineStatus.netProgress !== null ? (
                  <span className={styles.netProgress}>
                    Nạp NNUE: {engineStatus.netProgress}%
                  </span>
                ) : engineTelemetry ? (
                  <span className={styles.telemetry}>
                    Độ sâu {engineTelemetry.depth} · Điểm {evalText}
                  </span>
                ) : (
                  <span className={styles.telemetry}>{engineStatus.detail}</span>
                )}
                <span className={styles.sep}>•</span>
                <CapturedStrip items={aiCaptures} />
              </div>
            </div>
          </div>

          <ClockDisplay color={aiColor} snapshot={clockSnapshot} isActive={isAiTurn} />
        </header>

        {/* Center 2.5D Board Viewport */}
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
                  <IconShieldAlert size={19} />
                ) : warningAlert.severity === 'warning' ? (
                  <IconWarning size={19} />
                ) : (
                  <IconInfo size={19} />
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
              <IconShieldAlert size={17} />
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
                  <IconPause size={24} />
                </div>
                <h3>Trận đấu đang tạm dừng</h3>
                <p>Đồng hồ đã dừng lại. Nhấn Tiếp tục để trở lại ván cờ.</p>
                <button
                  type="button"
                  className={`${btn.btn} ${btn.gold} ${btn.lg}`}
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

        {/* Player Plaque */}
        <footer className={`${styles.playerBar} ${isPlayerTurn ? styles.barActive : ''}`}>
          <div className={styles.identity}>
            <div
              className={`${styles.avatar} ${
                playerColor === 'w' ? styles.avatarRed : styles.avatarBlack
              }`}
            >
              {playerColor === 'w' ? '帥' : '將'}
            </div>
            <div className={styles.meta}>
              <div className={styles.nameRow}>
                <span className={styles.playerName}>
                  Bạn ({playerColor === 'w' ? 'Quân Đỏ' : 'Quân Đen'})
                </span>
                {isPlayerTurn ? (
                  <span className={styles.yourTurnBadge} data-testid="your-turn-badge">
                    Lượt của bạn
                  </span>
                ) : null}
              </div>
              <div className={styles.subRow}>
                <CapturedStrip items={playerCaptures} />
              </div>
            </div>
          </div>

          <ClockDisplay color={playerColor} snapshot={clockSnapshot} isActive={isPlayerTurn} />
        </footer>
      </section>

      {/* Right Walnut & Ivory Game Console */}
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
            className={`${btn.btn} ${btn.sm} ${btn.secondary}`}
            onClick={() => {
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
          <MoveHistory moves={moveHistory} />

          <div className={styles.actionsGrid}>
            <button
              type="button"
              className={`${btn.btn} ${btn.primary} ${styles.actionBtn}`}
              onClick={requestHint}
              disabled={!isPlayerTurn || paused || aiThinking || isAnimating || hintLoading}
              data-testid="hint-btn"
            >
              <IconHint size={15} />
              <span>{hintLoading ? 'Đang tìm…' : 'Gợi ý'}</span>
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
              onClick={offerDraw}
              disabled={status.over || paused || aiThinking || isAnimating}
              data-testid="draw-btn"
            >
              <IconHandshake size={15} />
              <span>Cầu hòa</span>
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
              className={`${btn.btn} ${btn.secondary} ${styles.actionBtn}`}
              onClick={() => {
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
              className={`${btn.btn} ${btn.dangerSoft} ${styles.actionBtn}`}
              onClick={() => setConfirmModal('resign')}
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
              onClick={() => setSettingsOpen(true)}
              data-testid="game-settings-btn"
            >
              <IconSettings size={14} />
              <span>Cài đặt</span>
            </button>
            <button
              type="button"
              className={`${btn.btn} ${btn.sm} ${btn.secondary} ${styles.utilBtn}`}
              onClick={() => setRulesOpen(true)}
              data-testid="game-rules-btn"
            >
              <IconBook size={14} />
              <span>Luật chơi</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
