import { useEffect, useRef } from 'react';
import type { DisplayMoveEntry } from '../state/gameStore';
import { IconClose } from './Icons';
import styles from './MoveHistory.module.css';

interface MoveHistoryProps {
  moves: DisplayMoveEntry[];
  onCloseMobile?: () => void;
}

export function MoveHistory({ moves, onCloseMobile }: MoveHistoryProps) {
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [moves.length]);

  const rows: Array<{
    moveNum: number;
    red?: DisplayMoveEntry;
    redIdx: number;
    black?: DisplayMoveEntry;
    blackIdx: number;
  }> = [];
  for (let i = 0; i < moves.length; i += 2) {
    rows.push({
      moveNum: Math.floor(i / 2) + 1,
      red: moves[i],
      redIdx: i,
      black: moves[i + 1],
      blackIdx: i + 1,
    });
  }

  const latestIdx = moves.length - 1;

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <span>Lịch sử nước đi</span>
        <div className={styles.headerRight}>
          <span className={styles.count}>{moves.length} nước</span>
          {onCloseMobile ? (
            <button
              type="button"
              className={styles.closeMobile}
              onClick={onCloseMobile}
              aria-label="Đóng lịch sử"
            >
              <IconClose size={15} />
            </button>
          ) : null}
        </div>
      </div>
      <div className={styles.scrollArea} ref={listRef} data-testid="move-history">
        {rows.length === 0 ? (
          <div className={styles.empty}>Chưa có nước đi nào</div>
        ) : (
          <table className={styles.table}>
            <tbody>
              {rows.map((row) => (
                <tr key={row.moveNum} className={styles.row}>
                  <td className={styles.num}>{row.moveNum}.</td>
                  <td className={styles.cell}>
                    {row.red ? (
                      <span
                        className={`${row.red.check ? styles.checkMove : styles.redMove} ${
                          row.redIdx === latestIdx ? styles.latestMove : ''
                        }`}
                      >
                        {row.red.notation}
                      </span>
                    ) : null}
                  </td>
                  <td className={styles.cell}>
                    {row.black ? (
                      <span
                        className={`${row.black.check ? styles.checkMove : styles.blackMove} ${
                          row.blackIdx === latestIdx ? styles.latestMove : ''
                        }`}
                      >
                        {row.black.notation}
                      </span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
