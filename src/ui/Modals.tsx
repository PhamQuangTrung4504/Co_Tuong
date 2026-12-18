import { DIFFICULTY_LEVELS, DIFFICULTY_ORDER, type DifficultyId } from '../config/aiLevels';
import { TIME_CONTROLS, TIME_CONTROL_ORDER, type TimeControlId } from '../config/timeControls';
import type { GraphicsQuality } from '../persistence/settingsStore';
import type { RepetitionRule, TerminationReason } from '../rules/types';
import { useGameStore } from '../state/gameStore';
import styles from './Modals.module.css';

function describeReason(reason: TerminationReason | null): string {
  switch (reason) {
    case 'checkmate':
      return 'Chiếu bí (Hết đường cứu Tướng)';
    case 'stalemate':
      return 'Hết nước đi hợp lệ (Thua theo luật Cờ Tướng)';
    case 'perpetual-check':
      return 'Phạm luật chiếu dai liên hoàn';
    case 'perpetual-chase':
      return 'Phạm luật đuổi quân liên hoàn';
    case 'repetition':
      return 'Lặp lại thế cờ 3 lần';
    case 'sixty-move':
      return '60 nước liên tiếp không ăn quân';
    case 'insufficient':
      return 'Hai bên không đủ quân công sát';
    case 'resign':
      return 'Xin đầu hàng';
    case 'timeout-turn':
      return 'Hết thời gian 1 phút mỗi lượt';
    case 'timeout-total':
      return 'Hết tổng thời gian ván đấu';
    default:
      return 'Ván đấu đã khép lại';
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
  const rulesOpen = useGameStore((s) => s.rulesOpen);

  const setConfirmModal = useGameStore((s) => s.setConfirmModal);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const setRulesOpen = useGameStore((s) => s.setRulesOpen);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const resignMatch = useGameStore((s) => s.resignMatch);
  const restartMatch = useGameStore((s) => s.restartMatch);
  const returnToMenu = useGameStore((s) => s.returnToMenu);

  const showResultModal = screen === 'game' && status.over;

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
                : 'Tiến trình ván cờ hiện tại sẽ bị hủy và đồng hồ được đặt lại.'}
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

      {showResultModal ? (
        <div className={styles.backdrop} role="dialog" aria-modal="true" data-testid="result-modal">
          <div className={styles.modal}>
            <div className={styles.resultBadge}>
              {status.winner === 'draw'
                ? 'HÒA CỜ'
                : status.winner === playerColor
                  ? 'CHIẾN THẮNG'
                  : 'THẤT BẠI'}
            </div>
            <h3 className={styles.title}>
              {status.winner === 'draw'
                ? 'Ván đấu hòa'
                : status.winner === playerColor
                  ? 'Chúc mừng bạn đã thắng!'
                  : 'AI đã giành chiến thắng'}
            </h3>
            <p className={styles.bodyText}>
              Lý do: <strong>{describeReason(status.reason)}</strong>
            </p>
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
                <span>Cấp độ AI mặc định</span>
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
                <span>Luật lặp nước</span>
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
                <span>Chất lượng đồ họa 3D</span>
                <select
                  value={settings.graphicsQuality}
                  onChange={(e) =>
                    updateSettings({ graphicsQuality: e.target.value as GraphicsQuality })
                  }
                >
                  <option value="high">Cao (Bóng đổ 2K, HiDPI)</option>
                  <option value="medium">Trung bình (Cân bằng)</option>
                  <option value="low">Tiết kiệm (Máy cấu hình nhẹ)</option>
                </select>
              </label>

              <label className={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={settings.soundEnabled}
                  onChange={(e) => updateSettings({ soundEnabled: e.target.checked })}
                />
                <span>Bật âm thanh hiệu ứng gỗ và cảnh báo giờ</span>
              </label>

              <label className={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={settings.reducedMotion}
                  onChange={(e) => updateSettings({ reducedMotion: e.target.checked })}
                />
                <span>Giảm chuyển động (Reduced Motion)</span>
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

      {rulesOpen ? (
        <div className={styles.backdrop} role="dialog" aria-modal="true" data-testid="rules-modal">
          <div className={`${styles.modal} ${styles.wideModal}`}>
            <h3 className={styles.title}>Luật chơi &amp; Thông tin Mã nguồn</h3>
            <div className={styles.scrollContent}>
              <h4>1. Cờ Tướng (Xiangqi)</h4>
              <p>
                Áp dụng đầy đủ 32 quân cờ chuẩn, cấm Tướng đối mặt trực tiếp (lộ mặt Tướng),
                cấm tự đưa Tướng vào thế bị chiếu. Hết nước đi hợp lệ (chiếu bí hoặc hết cờ) bị
                xử thua. Theo luật Á Châu mặc định, bên chiếu dai hoặc đuổi quân không được bảo vệ
                liên hoàn gây lặp thế 3 lần sẽ bị xử thua.
              </p>

              <h4>2. Cờ Úp (Biến thể Việt Nam)</h4>
              <p>
                Hai quân Tướng đặt ngửa từ đầu. 30 quân còn lại (mỗi bên 2 Xe, 2 Mã, 2 Pháo, 2 Sĩ,
                2 Tượng, 5 Tốt) được xáo trộn ngẫu nhiên và úp xuống tại 15 vị trí truyền thống.
                Nước đi đầu tiên của quân còn úp tuân theo luật của vị trí nó đang đứng; sau khi
                đi xong quân sẽ lập tức lật ngửa. Đặc trưng luật Việt Nam: <strong>Sĩ mở</strong>{' '}
                được đi chéo 1 ô tự do khắp bàn cờ; <strong>Tượng mở</strong> được phép qua sông
                (vẫn tuân thủ luật cản mắt Tượng). AI Cờ Úp chỉ nhận dữ liệu công khai và tuyệt đối
                không biết danh tính quân úp.
              </p>

              <h4>3. Hệ thống thời gian</h4>
              <p>
                Mặc định mỗi người chơi có <strong>15 phút</strong> tổng thời gian và tối đa{' '}
                <strong>1 phút</strong> cho mỗi lượt đi. Đồng hồ dùng mốc thời gian thực để không
                sai lệch khi chuyển tab trình duyệt.
              </p>

              <h4>4. Giấy phép &amp; Mã nguồn mở</h4>
              <p>
                Dự án phát hành theo giấy phép <strong>AGPL-3.0-or-later</strong>. Engine Cờ Tướng
                tích hợp{' '}
                <a
                  href="https://github.com/official-pikafish/Pikafish"
                  target="_blank"
                  rel="noreferrer"
                >
                  Pikafish
                </a>{' '}
                (GPL-3.0) qua{' '}
                <a
                  href="https://github.com/Maicarons/pikafish-js"
                  target="_blank"
                  rel="noreferrer"
                >
                  pikafish-js
                </a>{' '}
                (AGPL-3.0-or-later) cùng trọng số Pikafish NNUE. Mã nguồn đầy đủ được lưu trữ tại{' '}
                <a
                  href="https://github.com/PhamQuangTrung4504/Co_Tuong"
                  target="_blank"
                  rel="noreferrer"
                >
                  github.com/PhamQuangTrung4504/Co_Tuong
                </a>
                .
              </p>
            </div>
            <div className={styles.footer}>
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => setRulesOpen(false)}
                data-testid="rules-close-btn"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
