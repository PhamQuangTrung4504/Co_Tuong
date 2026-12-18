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

  const isCritical = isActive && effectiveMs !== null && effectiveMs <= 10_000;
  const isWarning = isActive && !isCritical && effectiveMs !== null && effectiveMs <= 30_000;

  return (
    <div
      className={`${styles.clockWrap} ${isActive ? styles.active : ''} ${
        isWarning ? styles.warning : ''
      } ${isCritical ? styles.critical : ''}`}
      data-testid={`clock-${color}`}
    >
      <div className={styles.block}>
        <span className={styles.label}>Tổng giờ</span>
        <span className={styles.value} data-testid={`clock-total-${color}`}>
          {formatClockMs(totalMs)}
        </span>
      </div>
      <div className={styles.divider} />
      <div className={styles.block}>
        <span className={styles.label}>Mỗi lượt</span>
        <span className={styles.value} data-testid={`clock-turn-${color}`}>
          {formatClockMs(turnMs)}
        </span>
      </div>
    </div>
  );
}
