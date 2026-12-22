import { useState } from 'react';
import { getPieceSpriteUrl } from '../assets/game/pieceArtCatalog';
import { DIFFICULTY_LEVELS, DIFFICULTY_ORDER, type DifficultyId } from '../config/aiLevels';
import { TIME_CONTROLS, TIME_CONTROL_ORDER, type TimeControlId } from '../config/timeControls';
import { useOnlineStore } from '../online/onlineStore';
import type { Color } from '../rules/types';
import { useGameStore } from '../state/gameStore';
import btn from './GameButton.module.css';
import { IconArrowLeft, IconPlay, IconUsers } from './Icons';
import styles from './MatchSetupScreen.module.css';
import { SceneryBackdrop } from './SceneryBackdrop';

export function MatchSetupScreen() {
  const pendingMode = useGameStore((s) => s.pendingMode);
  const settings = useGameStore((s) => s.settings);
  const startMatch = useGameStore((s) => s.startMatch);
  const backToMenuFromSetup = useGameStore((s) => s.backToMenuFromSetup);
  const openOnlineLobby = useOnlineStore((s) => s.openOnlineLobby);

  const [playerColor, setPlayerColor] = useState<Color>(settings.defaultPlayerColor);
  const [difficulty, setDifficulty] = useState<DifficultyId>(settings.defaultDifficulty);
  const [timeControlId, setTimeControlId] = useState<TimeControlId>(settings.timeControlId);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(settings.soundEnabled);
  const [reducedMotion, setReducedMotion] = useState<boolean>(settings.reducedMotion);

  const modeLabel = pendingMode === 'xiangqi' ? 'Cờ Tướng' : 'Cờ Úp';
  const activeDifficulty = DIFFICULTY_LEVELS[difficulty];

  return (
    <div className={styles.screen} data-testid="match-setup-screen">
      <SceneryBackdrop />
      <div className={styles.card}>
        <header className={styles.header}>
          <button
            type="button"
            className={`${btn.btn} ${btn.sm} ${btn.secondary}`}
            onClick={backToMenuFromSetup}
            data-testid="setup-back-btn"
          >
            <IconArrowLeft size={15} />
            <span>Quay lại</span>
          </button>
          <span
            className={`${styles.modePill} ${
              pendingMode === 'xiangqi' ? styles.pillGold : styles.pillJade
            }`}
          >
            Chế độ: {modeLabel}
          </span>
        </header>

        <div className={styles.titleBlock}>
          <h1 className={styles.title}>Thiết lập trận đấu {modeLabel}</h1>
          <p className={styles.subtitle}>
            Tùy chỉnh màu quân, cấp độ AI và đồng hồ thi đấu trước khi khai cuộc.
          </p>
        </div>

        {pendingMode === 'xiangqi' ? (
          <div className={styles.modeSwitchRow} role="tablist" aria-label="Hình thức thi đấu">
            <button
              type="button"
              role="tab"
              aria-selected="true"
              className={`${styles.modeSwitchBtn} ${styles.modeSwitchActive}`}
              data-testid="setup-ai-tab"
            >
              Đấu với AI
            </button>
            <button
              type="button"
              role="tab"
              aria-selected="false"
              className={styles.modeSwitchBtn}
              onClick={() => openOnlineLobby({ tab: 'create' })}
              data-testid="setup-online-tab"
            >
              <IconUsers size={15} />
              <span>Chơi Online (Bạn bè)</span>
            </button>
          </div>
        ) : null}

        <section className={styles.section}>
          <span className={styles.sectionLabel}>Chọn phe cầm quân</span>
          <div className={styles.sideGrid}>
            <button
              type="button"
              className={`${styles.sideOption} ${playerColor === 'w' ? styles.sideActiveRed : ''}`}
              onClick={() => setPlayerColor('w')}
              aria-pressed={playerColor === 'w'}
              data-testid="setup-color-w"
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
              className={`${styles.sideOption} ${playerColor === 'b' ? styles.sideActiveBlack : ''}`}
              onClick={() => setPlayerColor('b')}
              aria-pressed={playerColor === 'b'}
              data-testid="setup-color-b"
            >
              <img
                src={getPieceSpriteUrl('b', 'k')}
                alt=""
                className={styles.pieceSampleSprite}
                draggable={false}
              />
              <div className={styles.sideMeta}>
                <strong>Quân Đen</strong>
                <small>Đi sau, AI khai cuộc</small>
              </div>
            </button>
          </div>
        </section>

        <section className={styles.section}>
          <div className={styles.labelRow}>
            <span className={styles.sectionLabel}>Trình độ AI</span>
            <span className={styles.diffHint} data-testid="setup-difficulty-detail">
              {activeDifficulty.subtitle}
            </span>
          </div>
          <div className={styles.pillGroup} role="radiogroup" aria-label="Trình độ AI">
            {DIFFICULTY_ORDER.map((id) => {
              const active = difficulty === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`${styles.choicePill} ${active ? styles.choicePillActive : ''}`}
                  onClick={() => setDifficulty(id)}
                  data-testid={`setup-difficulty-${id}`}
                >
                  {DIFFICULTY_LEVELS[id].label}
                </button>
              );
            })}
          </div>
        </section>

        <section className={styles.section}>
          <span className={styles.sectionLabel}>Thời gian thi đấu</span>
          <div className={styles.timeGrid} role="radiogroup" aria-label="Thời gian thi đấu">
            {TIME_CONTROL_ORDER.map((id) => {
              const active = timeControlId === id;
              const tc = TIME_CONTROLS[id];
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`${styles.timeCard} ${active ? styles.timeCardActive : ''}`}
                  onClick={() => setTimeControlId(id)}
                  data-testid={`setup-time-${id}`}
                >
                  <strong>{tc.label}</strong>
                </button>
              );
            })}
          </div>
        </section>

        <section className={styles.toggles}>
          <label className={styles.toggleRow}>
            <span className={styles.toggleLabel}>Âm thanh gõ quân gỗ &amp; cảnh báo giờ</span>
            <span className={styles.switchWrap}>
              <input
                type="checkbox"
                className={styles.switchInput}
                checked={soundEnabled}
                onChange={(e) => setSoundEnabled(e.target.checked)}
                data-testid="setup-sound-checkbox"
              />
              <span className={styles.switchTrack} aria-hidden="true" />
            </span>
          </label>

          <label className={styles.toggleRow}>
            <span className={styles.toggleLabel}>Giảm hiệu ứng chuyển động (Reduced Motion)</span>
            <span className={styles.switchWrap}>
              <input
                type="checkbox"
                className={styles.switchInput}
                checked={reducedMotion}
                onChange={(e) => setReducedMotion(e.target.checked)}
                data-testid="setup-reduced-motion-checkbox"
              />
              <span className={styles.switchTrack} aria-hidden="true" />
            </span>
          </label>
        </section>

        <div className={styles.actions}>
          <button
            type="button"
            className={`${btn.btn} ${btn.lg} ${btn.primary} ${styles.startBtn}`}
            onClick={() =>
              startMatch({
                mode: pendingMode,
                difficulty,
                playerColor,
                timeControlId,
                soundEnabled,
                reducedMotion,
              })
            }
            data-testid="start-match-btn"
          >
            <IconPlay size={17} />
            <span>Bắt đầu ván đấu</span>
          </button>
        </div>
      </div>
    </div>
  );
}
