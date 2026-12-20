import type { Color, PieceType } from '../rules/types';
import type { CapturedTrayItem } from '../state/gameStore';
import styles from './CapturedTray.module.css';

const HANZI_MAP: Record<Color, Record<PieceType, string>> = {
  w: { k: '帥', a: '仕', b: '相', n: '傌', r: '俥', c: '炮', p: '兵' },
  b: { k: '將', a: '士', b: '象', n: '馬', r: '車', c: '砲', p: '卒' },
};

interface CapturedTrayProps {
  ownerColor: Color;
  items: CapturedTrayItem[];
  pendingCount?: number;
  justArrivedIndex?: number | null;
  compact?: boolean;
}

/**
 * Always-mounted handcrafted captured-piece tray.
 * Reserves invisible layout slots for in-flight captured pieces so zero duplication
 * occurs and DOMRect queries for [data-capture-slot] always resolve cleanly.
 */
export function CapturedTray({
  ownerColor,
  items,
  pendingCount = 0,
  justArrivedIndex = null,
  compact = false,
}: CapturedTrayProps) {
  const firstPendingIdx = pendingCount > 0 ? Math.max(0, items.length - pendingCount) : -1;
  const visibleCount = firstPendingIdx >= 0 ? firstPendingIdx : items.length;
  const isEmpty = visibleCount === 0 && pendingCount === 0;

  return (
    <div
      className={`${styles.tray} ${compact ? styles.compact : ''} ${
        ownerColor === 'w' ? styles.trayRed : styles.trayBlack
      }`}
      data-testid={`capture-tray-${ownerColor}`}
      aria-label={ownerColor === 'w' ? 'Quân Đỏ đã bắt' : 'Quân Đen đã bắt'}
    >
      {!compact ? (
        <div className={styles.trayHeader}>
          <span className={styles.trayLabel}>Quân đã bắt</span>
          <span className={styles.trayCount} data-testid={`capture-count-${ownerColor}`}>
            {visibleCount}
          </span>
        </div>
      ) : null}

      <div className={styles.trayBed}>
        {isEmpty ? (
          <>
            <span
              className={styles.slotAnchor}
              data-capture-slot={ownerColor}
              aria-hidden="true"
            />
            <span className={styles.emptyText}>{compact ? '—' : 'Chưa bắt quân'}</span>
          </>
        ) : (
          <>
            {items.map((item, idx) => {
              const isPending = firstPendingIdx >= 0 && idx >= firstPendingIdx;
              const isAnchor = idx === firstPendingIdx;
              const isJustArrived = idx === justArrivedIndex;
              return (
                <span
                  key={`${item.color}-${item.type}-${idx}`}
                  className={`${styles.chip} ${
                    item.color === 'w' ? styles.chipRed : styles.chipBlack
                  } ${isPending ? styles.chipPending : ''} ${
                    isJustArrived ? styles.chipSettle : ''
                  }`}
                  data-capture-slot={isAnchor ? ownerColor : undefined}
                  data-testid={isPending ? undefined : `capture-chip-${ownerColor}`}
                  title={item.wasHidden ? 'Quân úp bị ăn' : undefined}
                >
                  {HANZI_MAP[item.color][item.type]}
                </span>
              );
            })}
            {pendingCount === 0 ? (
              <span
                className={styles.slotAnchor}
                data-capture-slot={ownerColor}
                aria-hidden="true"
              />
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
