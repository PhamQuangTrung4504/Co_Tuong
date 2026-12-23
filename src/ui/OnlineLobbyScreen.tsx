import { useEffect, useState } from 'react';
import { getPieceSpriteUrl } from '../assets/game/pieceArtCatalog';
import { useOnlineStore } from '../online/onlineStore';
import {
  buildInviteUrl,
  formatOnlineTimeControlLabel,
  normalizeRoomCode,
  ONLINE_TIME_PRESET_ORDER,
  ONLINE_TIME_PRESETS,
  resolveOnlineGameMode,
  type OnlineColor,
  type OnlineGameMode,
  type OnlineTimePresetId,
} from '../online/types';
import btn from './GameButton.module.css';
import {
  IconArrowLeft,
  IconCheck,
  IconClose,
  IconCopy,
  IconLink,
  IconPlay,
  IconUsers,
  IconUserX,
  IconWifi,
} from './Icons';
import styles from './OnlineLobbyScreen.module.css';
import { SceneryBackdrop } from './SceneryBackdrop';

export function OnlineLobbyScreen() {
  const phase = useOnlineStore((s) => s.phase);
  const displayName = useOnlineStore((s) => s.displayName);
  const roomId = useOnlineStore((s) => s.roomId);
  const room = useOnlineStore((s) => s.room);
  const initialTab = useOnlineStore((s) => s.initialTab);
  const initialGameMode = useOnlineStore((s) => s.initialGameMode);
  const prefillCode = useOnlineStore((s) => s.prefillCode);
  const loading = useOnlineStore((s) => s.loading);
  const errorMessage = useOnlineStore((s) => s.errorMessage);

  const setDisplayName = useOnlineStore((s) => s.setDisplayName);
  const clearError = useOnlineStore((s) => s.clearError);
  const closeOnlineMode = useOnlineStore((s) => s.closeOnlineMode);
  const createNewRoom = useOnlineStore((s) => s.createNewRoom);
  const joinExistingRoom = useOnlineStore((s) => s.joinExistingRoom);
  const cancelWaitingRoom = useOnlineStore((s) => s.cancelWaitingRoom);
  const kickCurrentGuest = useOnlineStore((s) => s.kickCurrentGuest);
  const uid = useOnlineStore((s) => s.uid);

  const [tab, setTab] = useState<'create' | 'join'>(initialTab);
  const [gameMode, setGameMode] = useState<OnlineGameMode>(initialGameMode);
  const [hostColor, setHostColor] = useState<OnlineColor>('red');
  const [timePresetId, setTimePresetId] = useState<OnlineTimePresetId>('15m_0s');
  const [joinCode, setJoinCode] = useState<string>(prefillCode);
  const [copiedKind, setCopiedKind] = useState<'code' | 'link' | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setGameMode(initialGameMode);
  }, [initialGameMode]);

  useEffect(() => {
    if (prefillCode) setJoinCode(prefillCode);
  }, [prefillCode]);

  const activeMode =
    phase === 'waiting' && room ? resolveOnlineGameMode(room.gameMode) : gameMode;
  const activeModeLabel = activeMode === 'banqi' ? 'Cờ Úp (Việt Nam)' : 'Cờ Tướng';

  const inviteUrl = roomId ? buildInviteUrl(roomId) : '';

  const handleCopy = async (text: string, kind: 'code' | 'link') => {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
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
      setCopiedKind(kind);
      setTimeout(() => setCopiedKind((prev) => (prev === kind ? null : prev)), 2000);
    }
  };

  return (
    <div className={styles.screen} data-testid="online-lobby-screen">
      <SceneryBackdrop />

      <div className={styles.card}>
        <header className={styles.header}>
          <button
            type="button"
            className={`${btn.btn} ${btn.sm} ${btn.secondary}`}
            onClick={() => {
              if (phase === 'waiting') {
                void cancelWaitingRoom();
              } else {
                closeOnlineMode();
              }
            }}
            data-testid="online-back-btn"
          >
            <IconArrowLeft size={15} />
            <span>{phase === 'waiting' ? 'Hủy phòng' : 'Quay lại'}</span>
          </button>

          <span className={styles.onlinePill} data-testid="online-lobby-mode-pill">
            <IconWifi size={14} />
            <span>{activeMode === 'banqi' ? 'Cờ Úp Online 1vs1' : 'Cờ Tướng Online 1vs1'}</span>
          </span>
        </header>

        <div className={styles.titleBlock}>
          <h1 className={styles.title}>
            {phase === 'waiting' ? 'Phòng đấu đang chờ đối thủ' : 'Chơi Online cùng bạn bè'}
          </h1>
          <p className={styles.subtitle}>
            {phase === 'waiting'
              ? 'Gửi mã phòng hoặc đường link mời để bạn bè tham gia ngay.'
              : 'Tạo phòng riêng miễn phí hoặc nhập mã phòng để so tài trực tiếp.'}
          </p>
        </div>

        {errorMessage ? (
          <div className={styles.errorBanner} role="alert" data-testid="online-error-banner">
            <span>{errorMessage}</span>
            <button
              type="button"
              className={styles.errorClose}
              onClick={clearError}
              aria-label="Đóng thông báo lỗi"
            >
              <IconClose size={15} />
            </button>
          </div>
        ) : null}

        {phase === 'waiting' && roomId && room ? (
          <>
            <div className={styles.waitingBox} data-testid="online-waiting-room">
              <span className={styles.roomCodeLabel}>Mã phòng của bạn</span>
              <div className={styles.roomCode} data-testid="online-room-code">
                {roomId}
              </div>

              <div className={styles.copyActions}>
                <button
                  type="button"
                  className={`${btn.btn} ${btn.sm} ${btn.primary}`}
                  onClick={() => void handleCopy(roomId, 'code')}
                  data-testid="copy-room-code-btn"
                >
                  {copiedKind === 'code' ? <IconCheck size={14} /> : <IconCopy size={14} />}
                  <span>{copiedKind === 'code' ? 'Đã sao chép mã!' : 'Sao chép mã phòng'}</span>
                </button>
                <button
                  type="button"
                  className={`${btn.btn} ${btn.sm} ${btn.gold}`}
                  onClick={() => void handleCopy(inviteUrl, 'link')}
                  data-testid="copy-invite-link-btn"
                >
                  {copiedKind === 'link' ? <IconCheck size={14} /> : <IconLink size={14} />}
                  <span>{copiedKind === 'link' ? 'Đã sao chép link!' : 'Sao chép link mời'}</span>
                </button>
              </div>

              <div className={styles.invitePreview}>{inviteUrl}</div>

              <div className={styles.roomMetaRow}>
                <span className={`${styles.metaBadge} ${styles.modeBadge}`} data-testid="waiting-mode-badge">
                  Chế độ: {activeModeLabel}
                </span>
                <span className={styles.metaBadge}>
                  Phe của bạn: {room.hostColor === 'red' ? 'Quân Đỏ (đi trước)' : 'Quân Đen'}
                </span>
                <span className={styles.metaBadge}>
                  {formatOnlineTimeControlLabel(room.timeControl)}
                </span>
              </div>

              <div className={styles.waitingStatus}>
                <span className={styles.pulseDot} aria-hidden="true" />
                <span>Đang chờ đối thủ vào phòng…</span>
              </div>
            </div>

            <div className={styles.waitingFooter}>
              {uid && room.hostUid === uid && room.guestUid ? (
                <button
                  type="button"
                  className={`${btn.btn} ${btn.dangerSoft}`}
                  onClick={() => void kickCurrentGuest()}
                  data-testid="lobby-kick-guest-btn"
                >
                  <IconUserX size={15} />
                  <span>Đá khỏi phòng</span>
                </button>
              ) : null}
              <button
                type="button"
                className={`${btn.btn} ${btn.dangerSoft}`}
                onClick={() => void cancelWaitingRoom()}
                data-testid="cancel-room-btn"
              >
                <IconClose size={15} />
                <span>Hủy phòng &amp; Quay lại</span>
              </button>
            </div>
          </>
        ) : (
          <>
            <div className={styles.field}>
              <label htmlFor="online-display-name" className={styles.label}>
                Tên hiển thị
              </label>
              <input
                id="online-display-name"
                type="text"
                maxLength={24}
                className={styles.input}
                placeholder="Ví dụ: Kỳ thủ Minh"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                data-testid="online-display-name-input"
              />
            </div>

            <div className={styles.tabs} role="tablist" aria-label="Chọn hành động phòng đấu">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'create'}
                className={`${styles.tabBtn} ${tab === 'create' ? styles.tabActive : ''}`}
                onClick={() => {
                  clearError();
                  setTab('create');
                }}
                data-testid="online-tab-create"
              >
                Tạo phòng mới
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'join'}
                className={`${styles.tabBtn} ${tab === 'join' ? styles.tabActive : ''}`}
                onClick={() => {
                  clearError();
                  setTab('join');
                }}
                data-testid="online-tab-join"
              >
                Tham gia phòng
              </button>
            </div>

            {tab === 'create' ? (
              <>
                <div className={styles.field}>
                  <span className={styles.label}>Chọn chế độ chơi</span>
                  <div className={styles.modeGrid} role="radiogroup" aria-label="Chọn chế độ chơi">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={gameMode === 'xiangqi'}
                      className={`${styles.modeOption} ${
                        gameMode === 'xiangqi' ? styles.modeOptionActive : ''
                      }`}
                      onClick={() => setGameMode('xiangqi')}
                      data-testid="online-mode-xiangqi"
                    >
                      <strong>Cờ Tướng</strong>
                      <small>32 quân ngửa tiêu chuẩn</small>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={gameMode === 'banqi'}
                      className={`${styles.modeOption} ${
                        gameMode === 'banqi' ? styles.modeOptionActive : ''
                      }`}
                      onClick={() => setGameMode('banqi')}
                      data-testid="online-mode-banqi"
                    >
                      <strong>Cờ Úp (Việt Nam)</strong>
                      <small>2 Tướng ngửa, 30 quân úp</small>
                    </button>
                  </div>
                </div>

                <div className={styles.field}>
                  <span className={styles.label}>Chọn phe cầm quân</span>
                  <div className={styles.sideGrid}>
                    <button
                      type="button"
                      className={`${styles.sideOption} ${
                        hostColor === 'red' ? styles.sideActiveRed : ''
                      }`}
                      onClick={() => setHostColor('red')}
                      data-testid="online-color-red"
                    >
                      <img
                        src={getPieceSpriteUrl('w', 'k')}
                        alt=""
                        className={styles.pieceSampleSprite}
                        draggable={false}
                      />
                      <div className={styles.sideMeta}>
                        <strong>Quân Đỏ</strong>
                        <small>Đi trước nước đầu tiên</small>
                      </div>
                    </button>

                    <button
                      type="button"
                      className={`${styles.sideOption} ${
                        hostColor === 'black' ? styles.sideActiveBlack : ''
                      }`}
                      onClick={() => setHostColor('black')}
                      data-testid="online-color-black"
                    >
                      <img
                        src={getPieceSpriteUrl('b', 'k')}
                        alt=""
                        className={styles.pieceSampleSprite}
                        draggable={false}
                      />
                      <div className={styles.sideMeta}>
                        <strong>Quân Đen</strong>
                        <small>Đi sau, bạn bè khai cuộc</small>
                      </div>
                    </button>
                  </div>
                </div>

                <div className={styles.field}>
                  <span className={styles.label}>Thời gian thi đấu</span>
                  <div className={styles.timeGrid}>
                    {ONLINE_TIME_PRESET_ORDER.map((id) => {
                      const preset = ONLINE_TIME_PRESETS[id];
                      const active = timePresetId === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          className={`${styles.timeCard} ${active ? styles.timeCardActive : ''}`}
                          onClick={() => setTimePresetId(id)}
                          data-testid={`online-time-${id}`}
                        >
                          <strong>{preset.label}</strong>
                          <small>{preset.detail}</small>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  className={`${btn.btn} ${btn.lg} ${btn.primary} ${styles.fullBtn}`}
                  disabled={loading}
                  onClick={() =>
                    void createNewRoom({
                      hostColor,
                      timeControl: ONLINE_TIME_PRESETS[timePresetId].timeControl,
                      gameMode,
                    })
                  }
                  data-testid="online-create-room-btn"
                >
                  <IconUsers size={17} />
                  <span>{loading ? 'Đang tạo phòng…' : 'Tạo phòng & Lấy mã mời'}</span>
                </button>
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void joinExistingRoom(joinCode);
                }}
                className={styles.field}
                style={{ gap: '0.9rem' }}
              >
                <div className={styles.field}>
                  <label htmlFor="online-room-code-input" className={styles.label}>
                    Nhập mã phòng hoặc dán link mời
                  </label>
                  <input
                    id="online-room-code-input"
                    type="text"
                    className={`${styles.input} ${styles.codeInput}`}
                    placeholder="KDAO82"
                    value={joinCode}
                    onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
                    data-testid="online-join-code-input"
                  />
                  <p className={styles.hintText}>
                    Hỗ trợ dán trực tiếp đường link mời có chứa <code>?room=XXXXXX</code>.
                  </p>
                </div>

                <button
                  type="submit"
                  className={`${btn.btn} ${btn.lg} ${btn.gold} ${styles.fullBtn}`}
                  disabled={loading || normalizeRoomCode(joinCode).length < 4}
                  data-testid="online-join-room-btn"
                >
                  <IconPlay size={16} />
                  <span>{loading ? 'Đang vào phòng…' : 'Vào phòng đấu'}</span>
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
