import type { Color } from '../rules/types';
import { formatClockMs, type ClockSnapshot } from '../timer/GameClock';
import styles from './ClockDisplay.module.css';

interface ClockDisplayProps {
  color: Color;
  snapshot: ClockSnapshot;
  isActive: boolean;
}

export function ClockDisplay({ color, snapshot, isActive }: ClockDisplayProps) {
  const totalMs = snapshot.totalRemainingMs[color];
  const turnMs = isActive ? snapshot.turnRemainingMs : snapshot.turnLimitMs;

  const effectiveMs =
    totalMs === null && turnMs === null
      ? null
      : totalMs === null
        ? turnMs
        : turnMs === null
          ? totalMs
          : Math.min(totalMs, turnMs);

  const isUrgent = isActive && effectiveMs !== null && effectiveMs <= 5_000;
  const isCritical = isActive && !isUrgent && effectiveMs !== null && effectiveMs <= 10_000;
  const isWarning =
    isActive && !isUrgent && !isCritical && effectiveMs !== null && effectiveMs <= 30_000;

  const turnRatio =
    snapshot.turnLimitMs && turnMs !== null
      ? Math.max(0, Math.min(1, turnMs / snapshot.turnLimitMs))
      : null;

  const showTurnBlock = snapshot.turnLimitMs !== null && snapshot.turnLimitMs > 0;

  return (
    <div
      className={`${styles.clockWrap} ${isActive ? styles.active : ''} ${
        isWarning ? styles.warning : ''
      } ${isCritical ? styles.critical : ''} ${isUrgent ? styles.urgent : ''}`}
      data-testid={`clock-${color}`}
    >
      <div className={styles.blocks}>
        <div className={styles.block}>
          <span className={styles.label}>Tổng giờ</span>
          <span className={styles.value} data-testid={`clock-total-${color}`}>
            {formatClockMs(totalMs)}
          </span>
        </div>
        {showTurnBlock ? (
          <>
            <div className={styles.divider} />
            <div className={styles.block}>
              <span className={styles.label}>Lượt</span>
              <span className={styles.value} data-testid={`clock-turn-${color}`}>
                {formatClockMs(turnMs)}
              </span>
            </div>
          </>
        ) : null}
      </div>

      {turnRatio !== null ? (
        <div className={styles.progressTrack} aria-hidden="true">
          <div
            className={styles.progressFill}
            style={{ width: `${Math.round((isActive ? turnRatio : 1) * 100)}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}
