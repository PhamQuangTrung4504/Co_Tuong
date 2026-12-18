import { useState } from 'react';
import { DIFFICULTY_LEVELS, DIFFICULTY_ORDER, type DifficultyId } from '../config/aiLevels';
import { TIME_CONTROLS, TIME_CONTROL_ORDER, type TimeControlId } from '../config/timeControls';
import type { Color } from '../rules/types';
import { useGameStore } from '../state/gameStore';
import styles from './MatchSetupScreen.module.css';

export function MatchSetupScreen() {
  const pendingMode = useGameStore((s) => s.pendingMode);
  const settings = useGameStore((s) => s.settings);
  const startMatch = useGameStore((s) => s.startMatch);
  const backToMenuFromSetup = useGameStore((s) => s.backToMenuFromSetup);

  const [playerColor, setPlayerColor] = useState<Color>(settings.defaultPlayerColor);
  const [difficulty, setDifficulty] = useState<DifficultyId>(settings.defaultDifficulty);
  const [timeControlId, setTimeControlId] = useState<TimeControlId>(settings.timeControlId);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(settings.soundEnabled);
  const [reducedMotion, setReducedMotion] = useState<boolean>(settings.reducedMotion);

  const modeLabel = pendingMode === 'xiangqi' ? 'Cờ Tướng' : 'Cờ Úp';

  return (
    <div className={styles.screen} data-testid="match-setup-screen">
      <div className={styles.card}>
        <header className={styles.header}>
          <button
            type="button"
            className={styles.backBtn}
            onClick={backToMenuFromSetup}
            data-testid="setup-back-btn"
          >
            ← Quay lại
          </button>
          <span className={styles.modePill}>{modeLabel}</span>
        </header>

        <div className={styles.titleBlock}>
          <h1 className={styles.title}>Thiết lập trận đấu {modeLabel}</h1>
          <p className={styles.subtitle}>
            Tùy chỉnh phe cầm quân, trình độ AI và giới hạn thời gian trước khi khai cuộc.
          </p>
        </div>

        <div className={styles.section}>
          <span className={styles.sectionLabel}>Chọn phe của bạn</span>
          <div className={styles.sideGrid}>
            <button
              type="button"
              className={`${styles.sideOption} ${playerColor === 'w' ? styles.sideActiveRed : ''}`}
              onClick={() => setPlayerColor('w')}
              data-testid="setup-color-w"
            >
              <span className={styles.pieceSampleRed}>帥</span>
              <div>
                <strong>Quân Đỏ</strong>
                <small>Đi trước nước đầu tiên</small>
              </div>
            </button>

            <button
              type="button"
              className={`${styles.sideOption} ${playerColor === 'b' ? styles.sideActiveBlack : ''}`}
              onClick={() => setPlayerColor('b')}
              data-testid="setup-color-b"
            >
              <span className={styles.pieceSampleBlack}>將</span>
              <div>
                <strong>Quân Đen</strong>
                <small>Đi sau, AI khai cuộc</small>
              </div>
            </button>
          </div>
        </div>

        <div className={styles.rowGrid}>
          <label className={styles.field}>
            <span>Độ khó AI</span>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as DifficultyId)}
              data-testid="setup-difficulty-select"
            >
              {DIFFICULTY_ORDER.map((id) => (
                <option key={id} value={id}>
                  {DIFFICULTY_LEVELS[id].label} — {DIFFICULTY_LEVELS[id].subtitle}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.field}>
            <span>Thời gian thi đấu</span>
            <select
              value={timeControlId}
              onChange={(e) => setTimeControlId(e.target.value as TimeControlId)}
              data-testid="setup-time-select"
            >
              {TIME_CONTROL_ORDER.map((id) => (
                <option key={id} value={id}>
                  {TIME_CONTROLS[id].label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className={styles.toggles}>
          <label className={styles.toggleRow}>
            <input
              type="checkbox"
              checked={soundEnabled}
              onChange={(e) => setSoundEnabled(e.target.checked)}
              data-testid="setup-sound-checkbox"
            />
            <span>Âm thanh gõ quân gỗ &amp; cảnh báo hết giờ</span>
          </label>

          <label className={styles.toggleRow}>
            <input
              type="checkbox"
              checked={reducedMotion}
              onChange={(e) => setReducedMotion(e.target.checked)}
              data-testid="setup-reduced-motion-checkbox"
            />
            <span>Giảm hiệu ứng chuyển động (Reduced Motion)</span>
          </label>
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.startBtn}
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
            Bắt đầu ván đấu
          </button>
        </div>
      </div>
    </div>
  );
}
