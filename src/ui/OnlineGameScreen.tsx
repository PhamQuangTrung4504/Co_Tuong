import { useEffect, useRef, useState } from 'react';
import { getPlayerEmblemUrl, preloadPieceArtAssets } from '../assets/game/pieceArtCatalog';
import { useOnlineStore, getOnlineResultSummary } from '../online/onlineStore';
import {
  buildInviteUrl,
  formatMatchResultReason,
  formatOnlineTimeControlLabel,
} from '../online/types';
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
  IconCheck,
  IconClose,
  IconFlag,
  IconHandshake,
  IconInfo,
  IconLink,
  IconList,
  IconMore,
  IconShieldAlert,
  IconTrash,
  IconTrophy,
  IconVolumeOff,
  IconVolumeOn,
  IconWarning,
} from './Icons';
import { MoveHistory } from './MoveHistory';
import onlineStyles from './OnlineGameScreen.module.css';
import { SceneryBackdrop } from './SceneryBackdrop';

type MobileDrawer = 'none' | 'history' | 'more';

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

export function OnlineGameScreen() {
  const boardHostRef = useRef<HTMLDivElement | null>(null);
  const [drawer, setDrawer] = useState<MobileDrawer>('none');
  const [copiedLink, setCopiedLink] = useState(false);
  const compactTray = useCompactTrayMode();

  const settings = useGameStore((s) => s.settings);
  const toggleSound = useGameStore((s) => s.toggleSound);
  const toggleCameraAngle = useGameStore((s) => s.toggleCameraAngle);
  const setRulesOpen = useGameStore((s) => s.setRulesOpen);

  const uid = useOnlineStore((s) => s.uid);
  const displayName = useOnlineStore((s) => s.displayName);
  const opponentName = useOnlineStore((s) => s.opponentName);
  const roomId = useOnlineStore((s) => s.roomId);
  const room = useOnlineStore((s) => s.room);
  const match = useOnlineStore((s) => s.match);
  const myColor = useOnlineStore((s) => s.myColor);
  const turn = useOnlineStore((s) => s.turn);
  const inCheck = useOnlineStore((s) => s.inCheck);
  const moveHistory = useOnlineStore((s) => s.moveHistory);
  const capturedByRed = useOnlineStore((s) => s.capturedByRed);
  const capturedByBlack = useOnlineStore((s) => s.capturedByBlack);
  const pendingCaptureTray = useOnlineStore((s) => s.pendingCaptureTray);
  const justArrivedTray = useOnlineStore((s) => s.justArrivedTray);
  const hoveredPieceTooltip = useOnlineStore((s) => s.hoveredPieceTooltip);
  const warningAlert = useOnlineStore((s) => s.warningAlert);
  const errorMessage = useOnlineStore((s) => s.errorMessage);
  const connectionLost = useOnlineStore((s) => s.connectionLost);
  const confirmResignOpen = useOnlineStore((s) => s.confirmResignOpen);
  const clockSnapshot = useOnlineStore((s) => s.clockSnapshot);
  const isSubmittingMove = useOnlineStore((s) => s.isSubmittingMove);

  const attachRenderer = useOnlineStore((s) => s.attachRenderer);
  const handleSquareSelect = useOnlineStore((s) => s.handleSquareSelect);
  const handleMoveAttempt = useOnlineStore((s) => s.handleMoveAttempt);
  const handlePieceHover = useOnlineStore((s) => s.handlePieceHover);
  const handleLockedBoardClick = useOnlineStore((s) => s.handleLockedBoardClick);
  const dismissWarning = useOnlineStore((s) => s.dismissWarning);
  const setConfirmResignOpen = useOnlineStore((s) => s.setConfirmResignOpen);
  const sendDrawOffer = useOnlineStore((s) => s.sendDrawOffer);
  const respondDraw = useOnlineStore((s) => s.respondDraw);
  const resignMatch = useOnlineStore((s) => s.resignMatch);
  const leaveMatch = useOnlineStore((s) => s.leaveMatch);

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

  const effectiveMyColor = myColor ?? 'w';
  const opponentColor = oppositeColor(effectiveMyColor);
  const isPlaying = match?.result.status === 'playing';
  const isMyTurn = Boolean(isPlaying && myColor !== null && turn === myColor);
  const isOpponentTurn = Boolean(isPlaying && turn === opponentColor);

  const myCaptures = effectiveMyColor === 'w' ? capturedByRed : capturedByBlack;
  const oppCaptures = opponentColor === 'w' ? capturedByRed : capturedByBlack;

  const incomingDrawOffer = Boolean(
    isPlaying && match?.drawOfferBy && uid && match.drawOfferBy !== uid,
  );
  const myDrawOfferSent = Boolean(isPlaying && match?.drawOfferBy && uid && match.drawOfferBy === uid);

  const closeDrawer = () => setDrawer('none');

  const handleCopyInvite = async () => {
    if (!roomId) return;
    try {
      await navigator.clipboard.writeText(buildInviteUrl(roomId));
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Clipboard blocked; ignore
    }
  };

  const resultSummary =
    match && match.result.status !== 'playing'
      ? getOnlineResultSummary(match, myColor)
      : null;

  return (
    <div className={styles.pageRoot}>
      <SceneryBackdrop />

      <div className={styles.layout} data-testid="online-game-screen">
        {/* Opponent Arena Plaque */}
        <header
          className={`${styles.playerBar} ${styles.opponentBar} ${isOpponentTurn ? styles.barActive : ''}`}
        >
          <div className={styles.identity}>
            <div className={styles.avatar}>
              <img
                src={getPlayerEmblemUrl(opponentColor)}
                alt={opponentColor === 'w' ? 'Huy hiệu Đỏ' : 'Huy hiệu Đen'}
                className={styles.avatarImg}
                draggable={false}
              />
            </div>
            <div className={styles.meta}>
              <div className={styles.nameRow}>
                <span className={styles.playerName}>{opponentName}</span>
                {roomId ? (
                  <span className={onlineStyles.roomBadge}>Phòng: {roomId}</span>
                ) : null}
                {isOpponentTurn ? (
                  <span className={styles.thinkingBadge}>
                    <span className={styles.pulseDot} aria-hidden="true" />
                    <span>Đang suy nghĩ…</span>
                  </span>
                ) : null}
              </div>
              <div className={styles.subRow}>
                <span className={styles.telemetry}>
                  {opponentColor === 'w' ? 'Quân Đỏ' : 'Quân Đen'} ·{' '}
                  {room ? formatOnlineTimeControlLabel(room.timeControl) : 'Online 1vs1'}
                </span>
              </div>
            </div>
          </div>

          <div className={styles.clockSlot}>
            <ClockDisplay color={opponentColor} snapshot={clockSnapshot} isActive={isOpponentTurn} />
          </div>

          <div className={styles.traySlot}>
            <CapturedTray
              ownerColor={opponentColor}
              items={oppCaptures}
              pendingCount={
                pendingCaptureTray?.attackerColor === opponentColor ? pendingCaptureTray.count : 0
              }
              justArrivedIndex={
                justArrivedTray?.attackerColor === opponentColor ? justArrivedTray.index : null
              }
              compact={compactTray}
            />
          </div>
        </header>

        {/* Dominant Central 2.5D Board Viewport */}
        <div className={styles.boardStage}>
          <div className={styles.canvasHost} ref={boardHostRef} data-testid="online-board-host" />

          {incomingDrawOffer ? (
            <div className={onlineStyles.drawBanner} role="dialog" data-testid="incoming-draw-banner">
              <span>Đối thủ gửi lời đề nghị hòa. Bạn có đồng ý?</span>
              <div className={onlineStyles.drawActions}>
                <button
                  type="button"
                  className={`${btn.btn} ${btn.sm} ${btn.primary}`}
                  onClick={() => void respondDraw(true)}
                  data-testid="accept-draw-btn"
                >
                  Chấp nhận
                </button>
                <button
                  type="button"
                  className={`${btn.btn} ${btn.sm} ${btn.secondary}`}
                  onClick={() => void respondDraw(false)}
                  data-testid="decline-draw-btn"
                >
                  Từ chối
                </button>
              </div>
            </div>
          ) : null}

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
              data-testid="online-warning-popup"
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

          {inCheck && isPlaying && !warningAlert && !incomingDrawOffer ? (
            <div className={styles.checkBanner} role="status">
              <IconShieldAlert size={16} />
              <span>CHIẾU TƯỚNG</span>
            </div>
          ) : null}

          {(connectionLost || errorMessage) && isPlaying ? (
            <div className={onlineStyles.connBanner} role="status">
              <IconWarning size={16} />
              <span>{errorMessage ?? 'Đang kết nối lại với Firebase…'}</span>
            </div>
          ) : null}

          {hoveredPieceTooltip ? (
            <div
              className={styles.pieceTooltip}
              style={{
                left: `${hoveredPieceTooltip.clientX + 14}px`,
                top: `${Math.max(12, hoveredPieceTooltip.clientY - 40)}px`,
              }}
            >
              <strong>{hoveredPieceTooltip.label}</strong>
            </div>
          ) : null}
        </div>

        {/* Player Arena Plaque */}
        <footer
          className={`${styles.playerBar} ${styles.selfBar} ${isMyTurn ? styles.barActive : ''}`}
        >
          <div className={styles.identity}>
            <div className={styles.avatar}>
              <img
                src={getPlayerEmblemUrl(effectiveMyColor)}
                alt={effectiveMyColor === 'w' ? 'Huy hiệu Đỏ' : 'Huy hiệu Đen'}
                className={styles.avatarImg}
                draggable={false}
              />
            </div>
            <div className={styles.meta}>
              <div className={styles.nameRow}>
                <span className={styles.playerName}>
                  {displayName || 'Bạn'} ({effectiveMyColor === 'w' ? 'Đỏ' : 'Đen'})
                </span>
                {isMyTurn ? (
                  <span className={styles.yourTurnBadge}>
                    {isSubmittingMove ? 'Đang gửi…' : 'Lượt của bạn'}
                  </span>
                ) : null}
              </div>
              <div className={styles.subRow}>
                <span className={styles.telemetry}>Cờ Tướng Online · Trực tiếp</span>
              </div>
            </div>
          </div>

          <div className={styles.clockSlot}>
            <ClockDisplay color={effectiveMyColor} snapshot={clockSnapshot} isActive={isMyTurn} />
          </div>

          <div className={styles.traySlot}>
            <CapturedTray
              ownerColor={effectiveMyColor}
              items={myCaptures}
              pendingCount={
                pendingCaptureTray?.attackerColor === effectiveMyColor ? pendingCaptureTray.count : 0
              }
              justArrivedIndex={
                justArrivedTray?.attackerColor === effectiveMyColor ? justArrivedTray.index : null
              }
              compact={compactTray}
            />
          </div>
        </footer>

        {drawer !== 'none' ? (
          <div
            className={styles.drawerBackdrop}
            onClick={closeDrawer}
            aria-hidden="true"
          />
        ) : null}

        {/* Sidebar Controls Console */}
        <aside className={styles.sidebar}>
          <div className={styles.sideHeader}>
            <div className={styles.sideModeMeta}>
              <div className={styles.sideMode}>Online 1vs1</div>
              <div className={styles.sideSub}>Phòng: {roomId ?? '---'}</div>
            </div>
            <button
              type="button"
              className={`${btn.btn} ${btn.sm} ${btn.teal}`}
              onClick={() => void handleCopyInvite()}
              title="Sao chép link mời"
            >
              {copiedLink ? <IconCheck size={14} /> : <IconLink size={14} />}
              <span>{copiedLink ? 'Đã chép' : 'Link mời'}</span>
            </button>
          </div>

          <div className={styles.sideBody}>
            <div
              className={`${styles.historySection} ${
                drawer === 'history' ? styles.sheetOpen : ''
              }`}
            >
              <MoveHistory moves={moveHistory} onCloseMobile={closeDrawer} />
            </div>

            <div
              className={`${styles.secondarySheet} ${
                drawer === 'more' ? styles.sheetOpen : ''
              }`}
            >
              <div className={styles.sheetHeader}>
                <span>Tùy chọn Online</span>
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
                    void sendDrawOffer();
                  }}
                  disabled={!isPlaying || myDrawOfferSent || incomingDrawOffer}
                  data-testid="online-draw-btn"
                >
                  <IconHandshake size={15} />
                  <span>{myDrawOfferSent ? 'Đã xin hòa' : 'Xin hòa'}</span>
                </button>

                <button
                  type="button"
                  className={`${btn.btn} ${btn.dangerSoft} ${styles.actionBtn}`}
                  onClick={() => {
                    closeDrawer();
                    setConfirmResignOpen(true);
                  }}
                  disabled={!isPlaying}
                  data-testid="online-resign-btn"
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
                >
                  {settings.soundEnabled ? <IconVolumeOn size={14} /> : <IconVolumeOff size={14} />}
                  <span>{settings.soundEnabled ? 'Âm thanh: Bật' : 'Âm thanh: Tắt'}</span>
                </button>
                <button
                  type="button"
                  className={`${btn.btn} ${btn.sm} ${btn.secondary} ${styles.utilBtn}`}
                  onClick={toggleCameraAngle}
                >
                  <IconCamera size={14} />
                  <span>{settings.cameraAngle === 'classic-3d' ? 'Góc nhìn: 2.5D' : 'Góc nhìn: Phẳng'}</span>
                </button>
                <button
                  type="button"
                  className={`${btn.btn} ${btn.sm} ${btn.secondary} ${styles.utilBtn}`}
                  onClick={() => {
                    closeDrawer();
                    setRulesOpen(true);
                  }}
                >
                  <IconBook size={14} />
                  <span>Luật chơi</span>
                </button>
                <button
                  type="button"
                  className={`${btn.btn} ${btn.sm} ${btn.secondary} ${styles.utilBtn}`}
                  onClick={() => void leaveMatch({ cleanup: !isPlaying })}
                  data-testid="online-leave-btn"
                >
                  <IconArrowLeft size={14} />
                  <span>Rời phòng</span>
                </button>
              </div>
            </div>

            <div className={styles.primaryDock}>
              <button
                type="button"
                className={`${btn.btn} ${btn.secondary} ${styles.actionBtn} ${styles.mobileOnlyBtn} ${
                  drawer === 'history' ? styles.mobileBtnActive : ''
                }`}
                onClick={() => setDrawer((d) => (d === 'history' ? 'none' : 'history'))}
              >
                <IconList size={15} />
                <span>Lịch sử</span>
              </button>
              <button
                type="button"
                className={`${btn.btn} ${btn.secondary} ${styles.actionBtn} ${styles.mobileOnlyBtn} ${
                  drawer === 'more' ? styles.mobileBtnActive : ''
                }`}
                onClick={() => setDrawer((d) => (d === 'more' ? 'none' : 'more'))}
              >
                <IconMore size={15} />
                <span>Thêm</span>
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Resign Confirmation */}
      {confirmResignOpen ? (
        <div className={onlineStyles.modalBackdrop} role="dialog" aria-modal="true">
          <div className={onlineStyles.modalCard}>
            <h2 className={onlineStyles.modalTitle}>Xác nhận đầu hàng?</h2>
            <p className={onlineStyles.modalSub}>
              Ván đấu Online sẽ kết thúc ngay lập tức và phần thắng thuộc về đối thủ.
            </p>
            <div className={onlineStyles.confirmRow}>
              <button
                type="button"
                className={`${btn.btn} ${btn.secondary}`}
                onClick={() => setConfirmResignOpen(false)}
              >
                Hủy
              </button>
              <button
                type="button"
                className={`${btn.btn} ${btn.dangerSoft}`}
                onClick={() => void resignMatch()}
                data-testid="confirm-online-resign-btn"
              >
                Đầu hàng
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Match Result Modal */}
      {resultSummary && match ? (
        <div className={onlineStyles.modalBackdrop} role="dialog" aria-modal="true" data-testid="online-result-modal">
          <div className={onlineStyles.modalCard}>
            <div
              className={`${onlineStyles.resultIcon} ${
                resultSummary.tone === 'win'
                  ? onlineStyles.toneWin
                  : resultSummary.tone === 'loss'
                    ? onlineStyles.toneLoss
                    : onlineStyles.toneDraw
              }`}
            >
              <IconTrophy size={24} />
            </div>
            <h2 className={onlineStyles.modalTitle}>{resultSummary.title}</h2>
            <p className={onlineStyles.modalSub}>
              {formatMatchResultReason(match.result.reason)} · Tổng cộng {match.ply} nước đi.
            </p>
            <div className={onlineStyles.modalActions}>
              <button
                type="button"
                className={`${btn.btn} ${btn.lg} ${btn.primary}`}
                onClick={() => void leaveMatch({ cleanup: true, returnToLobby: false })}
                data-testid="online-cleanup-home-btn"
              >
                <IconTrash size={15} />
                <span>Dọn phòng &amp; Về trang chính</span>
              </button>
              <button
                type="button"
                className={`${btn.btn} ${btn.secondary}`}
                onClick={() => void leaveMatch({ cleanup: true, returnToLobby: true })}
              >
                Về sảnh Online
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <CaptureFlightOverlay />
    </div>
  );
}
