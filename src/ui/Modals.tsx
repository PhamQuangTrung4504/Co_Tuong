import { DIFFICULTY_LEVELS, DIFFICULTY_ORDER, type DifficultyId } from '../config/aiLevels';
import { TIME_CONTROLS, TIME_CONTROL_ORDER, type TimeControlId } from '../config/timeControls';
import type { GraphicsQuality } from '../persistence/settingsStore';
import type { Color, RepetitionRule, TerminationReason } from '../rules/types';
import { useGameStore } from '../state/gameStore';
import styles from './Modals.module.css';

function formatOutcomeHeadline(
  winner: 'w' | 'b' | 'draw' | null,
  playerColor: Color,
  reason: TerminationReason | null,
): { badge: string; heading: string; detail: string } {
  const playerWon = winner === playerColor;
  const sideLabel = playerWon ? 'BẠN CHIẾN THẮNG' : 'BẠN ĐÃ THUA';

  switch (reason) {
    case 'checkmate':
      return {
        badge: playerWon ? 'CHIẾU BÍ' : 'BỊ CHIẾU BÍ',
        heading: `CHIẾU BÍ — ${sideLabel}`,
        detail: playerWon
          ? 'Tướng đối phương không còn đường cứu.'
          : 'Tướng của bạn đã bị chiếu bí.',
      };
    case 'stalemate':
      return {
        badge: 'HẾT NƯỚC ĐI',
        heading: playerWon
          ? 'ĐỐI THỦ KHÔNG CÒN NƯỚC ĐI HỢP LỆ — BẠN CHIẾN THẮNG'
          : 'HẾT NƯỚC ĐI HỢP LỆ — BẠN ĐÃ THUA',
        detail: 'Theo luật Cờ Tướng, bên hết nước đi hợp lệ bị xử thua.',
      };
    case 'perpetual-check':
      return {
        badge: 'CHIẾU DAI',
        heading: `PHẠM LUẬT CHIẾU DAI — ${sideLabel}`,
        detail: 'Chiếu liên hoàn 3 lần theo luật Á Châu.',
      };
    case 'perpetual-chase':
      return {
        badge: 'ĐUỔI DAI',
        heading: `PHẠM LUẬT ĐUỔI DAI — ${sideLabel}`,
        detail: 'Truy đuổi quân liên hoàn 3 lần theo luật Á Châu.',
      };
    case 'agreed-draw':
      return {
        badge: 'HÒA CỜ',
        heading: 'HAI BÊN ĐỒNG Ý HÒA',
        detail: 'Đề nghị cầu hòa đã được AI chấp thuận.',
      };
    case 'repetition':
      return {
        badge: 'HÒA CỜ',
        heading: 'HÒA DO LẶP NƯỚC 3 LẦN',
        detail: 'Cùng một thế cờ lặp lại 3 lần cân bằng.',
      };
    case 'sixty-move':
      return {
        badge: 'HÒA CỜ',
        heading: 'HÒA THEO LUẬT 60 NƯỚC',
        detail: '120 nửa nước liên tiếp không có quân nào bị ăn.',
      };
    case 'insufficient':
      return {
        badge: 'HÒA CỜ',
        heading: 'HÒA DO KHÔNG ĐỦ QUÂN CÔNG SÁT',
        detail: 'Hai bên chỉ còn Tướng, Sĩ, Tượng.',
      };
    case 'resign':
      return {
        badge: 'ĐẦU HÀNG',
        heading: 'BẠN ĐÃ XIN ĐẦU HÀNG',
        detail: 'Ván đấu kết thúc với phần thắng cho AI.',
      };
    case 'timeout-turn':
      return {
        badge: 'HẾT GIỜ LƯỢT',
        heading: `HẾT 60 GIÂY MỖI LƯỢT — ${sideLabel}`,
        detail: 'Bên đến lượt đã vượt quá giới hạn 1 phút mỗi lượt.',
      };
    case 'timeout-total':
      return {
        badge: 'HẾT TỔNG GIỜ',
        heading: `HẾT TỔNG THỜI GIAN — ${sideLabel}`,
        detail: 'Tổng quỹ thời gian thi đấu đã về 00:00.',
      };
    default:
      return {
        badge: 'KẾT THÚC',
        heading: 'Ván đấu đã kết thúc',
        detail: '',
      };
  }
}

export function Modals() {
  const screen = useGameStore((s) => s.screen);
  const status = useGameStore((s) => s.status);
  const playerColor = useGameStore((s) => s.playerColor);
  const moveHistory = useGameStore((s) => s.moveHistory);
  const settings = useGameStore((s) => s.settings);

  const confirmModal = useGameStore((s) => s.confirmModal);
  const settingsOpen = useGameStore((s) => s.settingsOpen);

  const setConfirmModal = useGameStore((s) => s.setConfirmModal);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const resignMatch = useGameStore((s) => s.resignMatch);
  const restartMatch = useGameStore((s) => s.restartMatch);
  const returnToMenu = useGameStore((s) => s.returnToMenu);

  const showResultModal = screen === 'game' && status.over;
  const outcomeText = showResultModal
    ? formatOutcomeHeadline(status.winner, playerColor, status.reason)
    : null;

  return (
    <>
      {confirmModal ? (
        <div className={styles.backdrop} role="dialog" aria-modal="true" data-testid="confirm-modal">
          <div className={styles.modal}>
            <h3 className={styles.title}>
              {confirmModal === 'resign'
                ? 'Xác nhận đầu hàng'
                : confirmModal === 'restart'
                  ? 'Chơi lại từ đầu?'
                  : 'Trở về màn hình chọn chế độ?'}
            </h3>
            <p className={styles.bodyText}>
              {confirmModal === 'resign'
                ? 'Nếu đầu hàng, ván đấu hiện tại sẽ kết thúc với phần thắng thuộc về AI.'
                : 'Tiến trình ván cờ hiện tại sẽ được làm mới và đồng hồ đặt lại.'}
            </p>
            <div className={styles.footer}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setConfirmModal(null)}
                data-testid="confirm-cancel-btn"
              >
                Hủy
              </button>
              <button
                type="button"
                className={confirmModal === 'resign' ? styles.dangerBtn : styles.primaryBtn}
                onClick={() => {
                  if (confirmModal === 'resign') resignMatch();
                  else if (confirmModal === 'restart') restartMatch();
                  else returnToMenu();
                }}
                data-testid="confirm-ok-btn"
              >
                Xác nhận
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {showResultModal && outcomeText ? (
        <div className={styles.backdrop} role="dialog" aria-modal="true" data-testid="result-modal">
          <div className={styles.modal}>
            <div
              className={`${styles.resultBadge} ${
                status.winner === playerColor
                  ? styles.badgeWin
                  : status.winner === 'draw'
                    ? styles.badgeDraw
                    : styles.badgeLoss
              }`}
            >
              {outcomeText.badge}
            </div>
            <h3 className={styles.title}>{outcomeText.heading}</h3>
            {outcomeText.detail ? <p className={styles.bodyText}>{outcomeText.detail}</p> : null}
            <p className={styles.metaText}>Tổng số nước đã đi: {moveHistory.length} nửa nước</p>
            <div className={styles.footer}>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={returnToMenu}
                data-testid="result-menu-btn"
              >
                Về màn hình chính
              </button>
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={restartMatch}
                data-testid="result-rematch-btn"
              >
                Chơi ván mới
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {settingsOpen ? (
        <div className={styles.backdrop} role="dialog" aria-modal="true" data-testid="settings-modal">
          <div className={styles.modal}>
            <h3 className={styles.title}>Cài đặt hệ thống</h3>

            <div className={styles.formList}>
              <label className={styles.formRow}>
                <span>Độ khó AI mặc định</span>
                <select
                  value={settings.defaultDifficulty}
                  onChange={(e) =>
                    updateSettings({ defaultDifficulty: e.target.value as DifficultyId })
                  }
                >
                  {DIFFICULTY_ORDER.map((id) => (
                    <option key={id} value={id}>
                      {DIFFICULTY_LEVELS[id].label}
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.formRow}>
                <span>Chế độ thời gian (áp dụng ván mới)</span>
                <select
                  value={settings.timeControlId}
                  onChange={(e) =>
                    updateSettings({ timeControlId: e.target.value as TimeControlId })
                  }
                >
                  {TIME_CONTROL_ORDER.map((id) => (
                    <option key={id} value={id}>
                      {TIME_CONTROLS[id].label}
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.formRow}>
                <span>Chính sách lặp nước 3 lần</span>
                <select
                  value={settings.repetitionRule}
                  onChange={(e) =>
                    updateSettings({ repetitionRule: e.target.value as RepetitionRule })
                  }
                >
                  <option value="asian-rules">Luật Á Châu (cấm chiếu dai / đuổi dai)</option>
                  <option value="draw-on-repetition">Lặp 3 lần xử hòa</option>
                </select>
              </label>

              <label className={styles.formRow}>
                <span>Chất lượng bóng đổ 2.5D</span>
                <select
                  value={settings.graphicsQuality}
                  onChange={(e) =>
                    updateSettings({ graphicsQuality: e.target.value as GraphicsQuality })
                  }
                >
                  <option value="high">Cao (Bóng đổ mịn, HiDPI)</option>
                  <option value="medium">Trung bình (Cân bằng)</option>
                  <option value="low">Nhẹ (Tiết kiệm pin)</option>
                </select>
              </label>

              <label className={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={settings.soundEnabled}
                  onChange={(e) => updateSettings({ soundEnabled: e.target.checked })}
                />
                <span>Bật âm thanh gỗ và cảnh báo giờ</span>
              </label>

              <label className={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={settings.reducedMotion}
                  onChange={(e) => updateSettings({ reducedMotion: e.target.checked })}
                />
                <span>Giảm hiệu ứng chuyển động (Reduced Motion)</span>
              </label>
            </div>

            <div className={styles.footer}>
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => setSettingsOpen(false)}
                data-testid="settings-close-btn"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
