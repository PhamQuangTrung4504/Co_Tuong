import { getPieceSpriteUrl } from '../assets/game/pieceArtCatalog';
import type { Color, PieceType } from '../rules/types';
import type { CapturedTrayItem } from '../state/gameStore';
import styles from './CapturedTray.module.css';

const PIECE_VN_MAP: Record<PieceType, string> = {
  k: 'Tướng',
  a: 'Sĩ',
  b: 'Tượng',
  n: 'Mã',
  r: 'Xe',
  c: 'Pháo',
  p: 'Tốt',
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
            <span className={styles.emptyText}>Chưa bắt quân</span>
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
                  className={`${styles.chip} ${isPending ? styles.chipPending : ''} ${
                    isJustArrived ? styles.chipSettle : ''
                  }`}
                  data-capture-slot={isAnchor ? ownerColor : undefined}
                  data-testid={isPending ? undefined : `capture-chip-${ownerColor}`}
                  title={
                    item.wasHidden
                      ? `Quân úp bị ăn (${PIECE_VN_MAP[item.type]})`
                      : PIECE_VN_MAP[item.type]
                  }
                >
                  <img
                    src={getPieceSpriteUrl(item.color, item.type)}
                    alt={`${PIECE_VN_MAP[item.type]} ${item.color === 'w' ? 'Đỏ' : 'Đen'}`}
                    className={styles.spriteImg}
                    draggable={false}
                  />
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
