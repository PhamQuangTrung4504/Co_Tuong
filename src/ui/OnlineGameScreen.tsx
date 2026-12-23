import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getPlayerEmblemUrl, preloadPieceArtAssets } from '../assets/game/pieceArtCatalog';
import { getOnlineResultSummary, useOnlineStore } from '../online/onlineStore';
import {
  buildInviteUrl,
  formatMatchResultReason,
  formatOnlineTimeControlLabel,
  resolveOnlineGameMode,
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
  IconMessageSquare,
  IconMore,
  IconSettings,
  IconShieldAlert,
  IconTrash,
  IconTrophy,
  IconUserX,
  IconVolumeOff,
  IconVolumeOn,
  IconWarning,
} from './Icons';
import { MoveHistory } from './MoveHistory';
import { OnlineChatPanel } from './OnlineChatPanel';
import onlineStyles from './OnlineGameScreen.module.css';
import { SceneryBackdrop } from './SceneryBackdrop';

type MobileDrawer = 'none' | 'history' | 'chat' | 'more';
type DesktopSideTab = 'history' | 'chat';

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

export function OnlineGameScreen() {
  const boardHostRef = useRef<HTMLDivElement | null>(null);
  const [drawer, setDrawer] = useState<MobileDrawer>('none');
  const [desktopTab, setDesktopTab] = useState<DesktopSideTab>('history');
  const [copiedLink, setCopiedLink] = useState(false);
  const isMobileDrawer = useMobileDrawerMode();
  const compactTray = useCompactTrayMode();

  const settings = useGameStore((s) => s.settings);
  const toggleSound = useGameStore((s) => s.toggleSound);
  const toggleCameraAngle = useGameStore((s) => s.toggleCameraAngle);
  const setRulesOpen = useGameStore((s) => s.setRulesOpen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);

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
  const revealBannerText = useOnlineStore((s) => s.revealBannerText);
  const warningAlert = useOnlineStore((s) => s.warningAlert);
  const errorMessage = useOnlineStore((s) => s.errorMessage);
  const connectionLost = useOnlineStore((s) => s.connectionLost);
  const confirmResignOpen = useOnlineStore((s) => s.confirmResignOpen);
  const confirmKickOpen = useOnlineStore((s) => s.confirmKickOpen);
  const clockSnapshot = useOnlineStore((s) => s.clockSnapshot);
  const isSubmittingMove = useOnlineStore((s) => s.isSubmittingMove);
  const finishedSnapshot = useOnlineStore((s) => s.finishedSnapshot);
  const rematchCountdownSec = useOnlineStore((s) => s.rematchCountdownSec);
  const roomCleanedUp = useOnlineStore((s) => s.roomCleanedUp);
  const rematchBusy = useOnlineStore((s) => s.rematchBusy);
  const chatMessages = useOnlineStore((s) => s.chatMessages);
  const unreadChatCount = useOnlineStore((s) => s.unreadChatCount);
  const lastChatSentAt = useOnlineStore((s) => s.lastChatSentAt);
  const peerDisconnected = useOnlineStore((s) => s.peerDisconnected);
  const peerDisconnectReason = useOnlineStore((s) => s.peerDisconnectReason);
  const peerTabHidden = useOnlineStore((s) => s.peerTabHidden);
  const hostAwayBannerVisible = useOnlineStore((s) => s.hostAwayBannerVisible);

  const attachRenderer = useOnlineStore((s) => s.attachRenderer);
  const syncRendererSettings = useOnlineStore((s) => s.syncRendererSettings);
  const handleSquareSelect = useOnlineStore((s) => s.handleSquareSelect);
  const handleMoveAttempt = useOnlineStore((s) => s.handleMoveAttempt);
  const handlePieceHover = useOnlineStore((s) => s.handlePieceHover);
  const handleLockedBoardClick = useOnlineStore((s) => s.handleLockedBoardClick);
  const dismissWarning = useOnlineStore((s) => s.dismissWarning);
  const setConfirmResignOpen = useOnlineStore((s) => s.setConfirmResignOpen);
  const setConfirmKickOpen = useOnlineStore((s) => s.setConfirmKickOpen);
  const setChatOpen = useOnlineStore((s) => s.setChatOpen);
  const sendChat = useOnlineStore((s) => s.sendChat);
  const sendDrawOffer = useOnlineStore((s) => s.sendDrawOffer);
  const respondDraw = useOnlineStore((s) => s.respondDraw);
  const resignMatch = useOnlineStore((s) => s.resignMatch);
  const requestRematchAction = useOnlineStore((s) => s.requestRematchAction);
  const cancelRematchAction = useOnlineStore((s) => s.cancelRematchAction);
  const loading = useOnlineStore((s) => s.loading);
  const acceptRematchAction = useOnlineStore((s) => s.acceptRematchAction);
  const declineRematchAction = useOnlineStore((s) => s.declineRematchAction);
  const quickCreateNewRoomAfterFinish = useOnlineStore((s) => s.quickCreateNewRoomAfterFinish);
  const kickCurrentGuest = useOnlineStore((s) => s.kickCurrentGuest);
  const resolveDisconnectedGuest = useOnlineStore((s) => s.resolveDisconnectedGuest);
  const continueWaitingForHost = useOnlineStore((s) => s.continueWaitingForHost);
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

  // Immediately propagate Settings modal / Camera toggle changes into Online BoardRenderer3D
  useEffect(() => {
    syncRendererSettings(settings);
  }, [
    syncRendererSettings,
    settings,
    settings.cameraAngle,
    settings.graphicsQuality,
    settings.reducedMotion,
    settings.soundEnabled,
  ]);

  // Synchronize chat-open state to reset unread counter whenever chat is visible
  useEffect(() => {
    const isVisible = isMobileDrawer ? drawer === 'chat' : desktopTab === 'chat';
    setChatOpen(isVisible);
  }, [isMobileDrawer, drawer, desktopTab, setChatOpen]);

  // Reset mobile drawer when viewport widens back to desktop / tablet landscape
  useEffect(() => {
    if (!isMobileDrawer && drawer !== 'none') {
      setDrawer('none');
    }
  }, [isMobileDrawer, drawer]);

  // Allow Escape key to dismiss active drawer or confirmation modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmKickOpen) {
        setConfirmKickOpen(false);
      } else if (confirmResignOpen) {
        setConfirmResignOpen(false);
      } else if (drawer !== 'none') {
        setDrawer('none');
      } else if (useGameStore.getState().rulesOpen) {
        setRulesOpen(false);
      } else if (useGameStore.getState().settingsOpen) {
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmKickOpen, confirmResignOpen, drawer, setConfirmKickOpen, setConfirmResignOpen, setRulesOpen, setSettingsOpen]);

  const effectiveMyColor = myColor ?? 'w';
  const opponentColor = oppositeColor(effectiveMyColor);
  const isHost = Boolean(uid && room && room.hostUid === uid);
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

  const openModalExclusive = (action: () => void) => {
    closeDrawer();
    setConfirmResignOpen(false);
    setConfirmKickOpen(false);
    setRulesOpen(false);
    setSettingsOpen(false);
    action();
  };

  const handleCopyInvite = async () => {
    if (!roomId) return;
    const url = buildInviteUrl(roomId);
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const effectiveMatch = match ?? finishedSnapshot?.match ?? null;
  const effectiveRoom = room ?? finishedSnapshot?.room ?? null;
  const effectiveMatchMyColor = myColor ?? finishedSnapshot?.myColor ?? null;
  const gameMode = resolveOnlineGameMode(effectiveMatch?.gameMode ?? effectiveRoom?.gameMode);
  const isBanqiOnline = gameMode === 'banqi';
  const resultSummary =
    effectiveMatch && effectiveMatch.result.status !== 'playing'
      ? getOnlineResultSummary(effectiveMatch, effectiveMatchMyColor)
      : null;
  const rematchRequestedBy = effectiveRoom?.rematchRequestedBy ?? null;
  const iSentRematch = Boolean(uid && rematchRequestedBy && rematchRequestedBy === uid);
  const oppSentRematch = Boolean(uid && rematchRequestedBy && rematchRequestedBy !== uid);

  const renderMoreOptionsContent = () => (
    <>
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
          onClick={() => openModalExclusive(() => setConfirmResignOpen(true))}
          disabled={!isPlaying}
          data-testid="online-resign-btn"
        >
          <IconFlag size={15} />
          <span>Đầu hàng</span>
        </button>

        {isHost && room?.guestUid ? (
          <button
            type="button"
            className={`${btn.btn} ${btn.dangerSoft} ${styles.actionBtn} ${styles.resignSpan}`}
            onClick={() => openModalExclusive(() => setConfirmKickOpen(true))}
            data-testid="online-kick-btn"
          >
            <IconUserX size={15} />
            <span>Đá khỏi phòng</span>
          </button>
        ) : null}
      </div>

      <div className={styles.utilityRow}>
        <button
          type="button"
          className={`${btn.btn} ${btn.sm} ${btn.secondary} ${styles.utilBtn}`}
          onClick={toggleSound}
          data-testid="online-sound-toggle-btn"
        >
          {settings.soundEnabled ? <IconVolumeOn size={14} /> : <IconVolumeOff size={14} />}
          <span>{settings.soundEnabled ? 'Âm thanh: Bật' : 'Âm thanh: Tắt'}</span>
        </button>
        <button
          type="button"
          className={`${btn.btn} ${btn.sm} ${btn.secondary} ${styles.utilBtn}`}
          onClick={toggleCameraAngle}
          data-testid="online-camera-toggle-btn"
        >
          <IconCamera size={14} />
          <span>{settings.cameraAngle === 'classic-3d' ? 'Góc nhìn: 2.5D' : 'Góc nhìn: Phẳng'}</span>
        </button>
        <button
          type="button"
          className={`${btn.btn} ${btn.sm} ${btn.secondary} ${styles.utilBtn}`}
          onClick={() => openModalExclusive(() => setSettingsOpen(true))}
          data-testid="online-settings-btn"
        >
          <IconSettings size={14} />
          <span>Cài đặt</span>
        </button>
        <button
          type="button"
          className={`${btn.btn} ${btn.sm} ${btn.secondary} ${styles.utilBtn}`}
          onClick={() => openModalExclusive(() => setRulesOpen(true, isBanqiOnline ? 'banqi' : 'start'))}
          data-testid="online-rules-btn"
        >
          <IconBook size={14} />
          <span>Luật chơi</span>
        </button>
        {isMobileDrawer && roomId ? (
          <button
            type="button"
            className={`${btn.btn} ${btn.sm} ${btn.secondary} ${styles.utilBtn}`}
            onClick={() => void handleCopyInvite()}
            data-testid="online-mobile-copy-invite-btn"
          >
            {copiedLink ? <IconCheck size={14} /> : <IconLink size={14} />}
            <span>{copiedLink ? 'Đã sao chép' : 'Link mời'}</span>
          </button>
        ) : null}
        <button
          type="button"
          className={`${btn.btn} ${btn.sm} ${btn.secondary} ${styles.utilBtn}`}
          onClick={() => {
            closeDrawer();
            void leaveMatch({ cleanup: !isPlaying });
          }}
          data-testid="online-leave-btn"
        >
          <IconArrowLeft size={14} />
          <span>Rời phòng</span>
        </button>
      </div>
    </>
  );

  const mobilePortalOverlay =
    isMobileDrawer && drawer !== 'none' && typeof document !== 'undefined'
      ? createPortal(
          <>
            <div
              className={onlineStyles.portalBackdrop}
              onClick={closeDrawer}
              aria-hidden="true"
              data-testid="online-drawer-backdrop"
            />
            {drawer === 'history' ? (
              <div className={onlineStyles.portalHistorySheet} data-testid="online-history-sheet">
                <MoveHistory moves={moveHistory} onCloseMobile={closeDrawer} />
              </div>
            ) : drawer === 'chat' ? (
              <div className={onlineStyles.portalChatSheet} data-testid="online-chat-sheet">
                <OnlineChatPanel
                  messages={chatMessages}
                  myUid={uid}
                  lastSentAt={lastChatSentAt}
                  onSend={(text) => void sendChat(text)}
                  onCloseMobile={closeDrawer}
                />
              </div>
            ) : (
              <div className={onlineStyles.portalSheet} data-testid="online-more-sheet">
                {renderMoreOptionsContent()}
              </div>
            )}
          </>,
          document.body,
        )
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
                {isMobileDrawer && roomId ? (
                  <span className={onlineStyles.roomBadge} data-testid="mobile-room-badge">
                    Phòng {roomId}
                  </span>
                ) : null}
              </div>
              <div className={styles.statusRow}>
                {peerTabHidden && isPlaying ? (
                  <span className={styles.statusIdle} data-testid="peer-hidden-status">
                    Đang chuyển tab…
                  </span>
                ) : isOpponentTurn ? (
                  <span className={styles.thinkingBadge}>
                    <span className={styles.pulseDot} aria-hidden="true" />
                    <span className={styles.badgeText}>Đang chờ đối thủ đi…</span>
                  </span>
                ) : (
                  <span className={styles.statusIdle}>
                    {opponentColor === 'w' ? 'Quân Đỏ' : 'Quân Đen'} ·{' '}
                    {room ? formatOnlineTimeControlLabel(room.timeControl) : 'Online 1vs1'}
                  </span>
                )}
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

          {isHost && peerDisconnected && isPlaying ? (
            <div
              className={onlineStyles.disconnectBanner}
              role="alert"
              data-testid="peer-disconnect-banner"
            >
              <span>{peerDisconnectReason ?? 'Đối thủ đã rời tab / mất kết nối'}.</span>
              <div className={onlineStyles.drawActions}>
                <button
                  type="button"
                  className={`${btn.btn} ${btn.sm} ${btn.gold}`}
                  onClick={() => void resolveDisconnectedGuest('wait_new')}
                >
                  Mời ra &amp; Chờ người mới
                </button>
                <button
                  type="button"
                  className={`${btn.btn} ${btn.sm} ${btn.primary}`}
                  onClick={() => void resolveDisconnectedGuest('claim_win')}
                >
                  Xử thắng &amp; Kết thúc
                </button>
              </div>
            </div>
          ) : !isHost && hostAwayBannerVisible && isPlaying ? (
            <div
              className={onlineStyles.disconnectBanner}
              role="alert"
              data-testid="host-away-banner"
            >
              <span>Chủ phòng đang tạm vắng / mất kết nối.</span>
              <div className={onlineStyles.drawActions}>
                <button
                  type="button"
                  className={`${btn.btn} ${btn.sm} ${btn.gold}`}
                  onClick={continueWaitingForHost}
                >
                  Chờ tiếp
                </button>
                <button
                  type="button"
                  className={`${btn.btn} ${btn.sm} ${btn.secondary}`}
                  onClick={() => void leaveMatch({ cleanup: false })}
                >
                  Rời phòng
                </button>
              </div>
            </div>
          ) : incomingDrawOffer ? (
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

          {inCheck && isPlaying && !warningAlert && !incomingDrawOffer && !(isHost && peerDisconnected) ? (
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

          {revealBannerText && isPlaying ? (
            <div className={styles.revealToast} role="status" data-testid="online-reveal-toast">
              {revealBannerText}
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
              {hoveredPieceTooltip.sublabel ? <small>{hoveredPieceTooltip.sublabel}</small> : null}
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
              </div>
              <div className={styles.statusRow}>
                {isMyTurn ? (
                  <span className={styles.yourTurnBadge}>
                    {isSubmittingMove ? 'Đang gửi…' : 'Lượt của bạn'}
                  </span>
                ) : (
                  <span className={styles.statusIdle} data-testid="online-mode-status">
                    {isBanqiOnline ? 'Cờ Úp Online · Trực tiếp' : 'Cờ Tướng Online · Trực tiếp'}
                  </span>
                )}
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

        {/* Sidebar Controls Console */}
        <aside className={styles.sidebar}>
          <div className={styles.sideHeader}>
            <div className={styles.sideModeMeta}>
              <div className={styles.sideMode}>{isBanqiOnline ? 'Cờ Úp Online' : 'Online 1vs1'}</div>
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
            {!isMobileDrawer ? (
              <>
                <div className={onlineStyles.desktopTabBar}>
                  <div className={onlineStyles.sideTabRow} role="tablist" aria-label="Bảng bên phải">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={desktopTab === 'history'}
                      className={`${onlineStyles.sideTabBtn} ${
                        desktopTab === 'history' ? onlineStyles.sideTabActive : ''
                      }`}
                      onClick={() => setDesktopTab('history')}
                      data-testid="online-desktop-history-tab"
                    >
                      <IconList size={14} />
                      <span>Lịch sử</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={desktopTab === 'chat'}
                      className={`${onlineStyles.sideTabBtn} ${
                        desktopTab === 'chat' ? onlineStyles.sideTabActive : ''
                      }`}
                      onClick={() => setDesktopTab('chat')}
                      data-testid="online-desktop-chat-tab"
                    >
                      <IconMessageSquare size={14} />
                      <span>Chat</span>
                      {unreadChatCount > 0 && desktopTab !== 'chat' ? (
                        <span className={onlineStyles.unreadBadge}>{unreadChatCount}</span>
                      ) : null}
                    </button>
                  </div>
                </div>

                {desktopTab === 'history' ? (
                  <div className={onlineStyles.desktopOnlyTab}>
                    <MoveHistory moves={moveHistory} />
                  </div>
                ) : (
                  <div className={onlineStyles.desktopOnlyTab}>
                    <OnlineChatPanel
                      messages={chatMessages}
                      myUid={uid}
                      lastSentAt={lastChatSentAt}
                      onSend={(text) => void sendChat(text)}
                    />
                  </div>
                )}

                <div className={styles.secondarySheet}>{renderMoreOptionsContent()}</div>
              </>
            ) : null}

            <div className={`${styles.primaryDock} ${onlineStyles.onlinePrimaryDock}`}>
              <button
                type="button"
                className={`${btn.btn} ${btn.secondary} ${styles.actionBtn} ${styles.mobileOnlyBtn} ${
                  drawer === 'history' ? styles.mobileBtnActive : ''
                }`}
                onClick={() => setDrawer((d) => (d === 'history' ? 'none' : 'history'))}
                data-testid="online-mobile-history-btn"
              >
                <IconList size={15} />
                <span>Lịch sử</span>
              </button>
              <button
                type="button"
                className={`${btn.btn} ${btn.secondary} ${styles.actionBtn} ${styles.mobileOnlyBtn} ${
                  onlineStyles.dockBtnWrap
                } ${drawer === 'chat' ? styles.mobileBtnActive : ''}`}
                onClick={() => setDrawer((d) => (d === 'chat' ? 'none' : 'chat'))}
                data-testid="online-mobile-chat-btn"
              >
                <IconMessageSquare size={15} />
                <span>Chat</span>
                {unreadChatCount > 0 && drawer !== 'chat' ? (
                  <span className={`${onlineStyles.unreadBadge} ${onlineStyles.dockBadge}`}>
                    {unreadChatCount}
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                className={`${btn.btn} ${btn.secondary} ${styles.actionBtn} ${styles.mobileOnlyBtn} ${
                  drawer === 'more' ? styles.mobileBtnActive : ''
                }`}
                onClick={() => setDrawer((d) => (d === 'more' ? 'none' : 'more'))}
                data-testid="online-mobile-more-btn"
              >
                <IconMore size={15} />
                <span>Thêm</span>
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile sheets & backdrop portaled to document.body to escape any stacking/containing block */}
      {mobilePortalOverlay}

      {/* Kick Confirmation */}
      {confirmKickOpen ? (
        <div
          className={onlineStyles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmKickOpen(false);
          }}
        >
          <div className={onlineStyles.modalCard}>
            <h2 className={onlineStyles.modalTitle}>Đá người chơi khỏi phòng?</h2>
            <p className={onlineStyles.modalSub}>
              Đối thủ sẽ bị mời ra khỏi bàn và không thể vào lại phòng này. Phòng sẽ quay về trạng
              thái chờ đối thủ mới.
            </p>
            <div className={onlineStyles.confirmRow}>
              <button
                type="button"
                className={`${btn.btn} ${btn.secondary}`}
                onClick={() => setConfirmKickOpen(false)}
              >
                Hủy
              </button>
              <button
                type="button"
                className={`${btn.btn} ${btn.dangerSoft}`}
                onClick={() => void kickCurrentGuest()}
                data-testid="confirm-online-kick-btn"
              >
                Đá khỏi phòng
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Resign Confirmation */}
      {confirmResignOpen ? (
        <div
          className={onlineStyles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmResignOpen(false);
          }}
        >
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
      {resultSummary && effectiveMatch ? (
        <div
          className={onlineStyles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          data-testid="online-result-modal"
        >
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
              {formatMatchResultReason(effectiveMatch.result.reason)} · Tổng cộng{' '}
              {effectiveMatch.ply} nước đi.
            </p>

            <span className={onlineStyles.countdownPill} data-testid="rematch-countdown">
              {roomCleanedUp
                ? 'Phòng đã được tự động dọn sạch'
                : `Tự dọn phòng sau ${rematchCountdownSec}s nếu không tái đấu`}
            </span>

            <div className={onlineStyles.modalActions}>
              {!roomCleanedUp ? (
                iSentRematch ? (
                  <div className={onlineStyles.rematchBox} data-testid="rematch-waiting-box">
                    <p className={onlineStyles.rematchText}>Đang chờ đối thủ đồng ý chơi lại…</p>
                    <button
                      type="button"
                      className={`${btn.btn} ${btn.secondary}`}
                      disabled={rematchBusy}
                      onClick={() => void cancelRematchAction()}
                      data-testid="cancel-rematch-btn"
                    >
                      Hủy yêu cầu
                    </button>
                  </div>
                ) : oppSentRematch ? (
                  <div className={onlineStyles.rematchBox} data-testid="rematch-incoming-box">
                    <p className={onlineStyles.rematchText}>Đối thủ muốn chơi lại (đổi màu quân)</p>
                    <div className={onlineStyles.confirmRow}>
                      <button
                        type="button"
                        className={`${btn.btn} ${btn.primary}`}
                        disabled={rematchBusy}
                        onClick={() => void acceptRematchAction()}
                        data-testid="accept-rematch-btn"
                      >
                        Đồng ý chơi lại
                      </button>
                      <button
                        type="button"
                        className={`${btn.btn} ${btn.secondary}`}
                        disabled={rematchBusy}
                        onClick={() => void declineRematchAction()}
                        data-testid="decline-rematch-btn"
                      >
                        Từ chối
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className={`${btn.btn} ${btn.lg} ${btn.gold}`}
                    disabled={rematchBusy}
                    onClick={() => void requestRematchAction()}
                    data-testid="online-rematch-btn"
                  >
                    <span>
                      {isBanqiOnline ? 'Chơi lại · Xáo bàn & Đổi bên' : 'Chơi lại (Đổi bên)'}
                    </span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  className={`${btn.btn} ${btn.lg} ${btn.gold}`}
                  disabled={loading}
                  onClick={() => void quickCreateNewRoomAfterFinish()}
                  data-testid="online-rematch-new-room-btn"
                >
                  <span>{loading ? 'Đang tạo phòng mới…' : 'Chơi lại (Tạo phòng mới)'}</span>
                </button>
              )}

              <button
                type="button"
                className={`${btn.btn} ${btn.secondary}`}
                onClick={() => void leaveMatch({ cleanup: true, returnToLobby: true })}
              >
                Về sảnh Online
              </button>
              <button
                type="button"
                className={`${btn.btn} ${btn.primary}`}
                onClick={() => void leaveMatch({ cleanup: true, returnToLobby: false })}
                data-testid="online-cleanup-home-btn"
              >
                <IconTrash size={15} />
                <span>{roomCleanedUp ? 'Về trang chính' : 'Dọn phòng & Về trang chính'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <CaptureFlightOverlay />
    </div>
  );
}
