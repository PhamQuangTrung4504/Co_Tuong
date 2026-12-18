import { useEffect, useRef, useState } from 'react';
import { DIFFICULTY_LEVELS, DIFFICULTY_ORDER, type DifficultyId } from '../config/aiLevels';
import { TIME_CONTROLS } from '../config/timeControls';
import { MenuPreview3D } from '../renderer/MenuPreview3D';
import type { Color, GameMode } from '../rules/types';
import { useGameStore } from '../state/gameStore';
import styles from './ModeSelectScreen.module.css';

interface ModeCardProps {
  mode: GameMode;
  title: string;
  subtitle: string;
  highlights: string[];
  difficulty: DifficultyId;
  playerColor: Color;
  reducedMotion: boolean;
  onDifficultyChange: (d: DifficultyId) => void;
  onColorChange: (c: Color) => void;
  onStart: () => void;
}

function ModeCard({
  mode,
  title,
  subtitle,
  highlights,
  difficulty,
  playerColor,
  reducedMotion,
  onDifficultyChange,
  onColorChange,
  onStart,
}: ModeCardProps) {
  const previewRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = previewRef.current;
    if (!el) return;
    const preview = new MenuPreview3D(el, mode, reducedMotion);
    return () => preview.destroy();
  }, [mode, reducedMotion]);

  return (
    <article className={styles.card} data-testid={`mode-card-${mode}`}>
      <div className={styles.previewFrame} ref={previewRef} />
      <div className={styles.cardBody}>
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle}>{title}</h2>
            <p className={styles.cardSubtitle}>{subtitle}</p>
          </div>
          <span className={styles.modeTag}>{mode === 'xiangqi' ? 'TRUYỀN THỐNG' : 'THÔNG TIN ẨN'}</span>
        </div>

        <ul className={styles.highlights}>
          {highlights.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>

        <div className={styles.selectors}>
          <label className={styles.field}>
            <span>Cấp độ AI</span>
            <select
              value={difficulty}
              onChange={(e) => onDifficultyChange(e.target.value as DifficultyId)}
              data-testid={`select-difficulty-${mode}`}
            >
              {DIFFICULTY_ORDER.map((id) => (
                <option key={id} value={id}>
                  {DIFFICULTY_LEVELS[id].label}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.field}>
            <span>Phe của bạn</span>
            <select
              value={playerColor}
              onChange={(e) => onColorChange(e.target.value as Color)}
              data-testid={`select-color-${mode}`}
            >
              <option value="w">Đỏ (Đi trước)</option>
              <option value="b">Đen (Đi sau)</option>
            </select>
          </label>
        </div>

        <button
          type="button"
          className={styles.startButton}
          onClick={onStart}
          data-testid={`start-${mode}`}
        >
          Bắt đầu {title}
        </button>
      </div>
    </article>
  );
}

export function ModeSelectScreen() {
  const settings = useGameStore((s) => s.settings);
  const startMatch = useGameStore((s) => s.startMatch);
  const setRulesOpen = useGameStore((s) => s.setRulesOpen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const preloadXiangqiEngine = useGameStore((s) => s.preloadXiangqiEngine);

  const [xqDifficulty, setXqDifficulty] = useState<DifficultyId>(settings.defaultDifficulty);
  const [xqColor, setXqColor] = useState<Color>(settings.defaultPlayerColor);
  const [bqDifficulty, setBqDifficulty] = useState<DifficultyId>(settings.defaultDifficulty);
  const [bqColor, setBqColor] = useState<Color>(settings.defaultPlayerColor);

  useEffect(() => {
    preloadXiangqiEngine();
  }, [preloadXiangqiEngine]);

  const activeTimeLabel = TIME_CONTROLS[settings.timeControlId].label;

  return (
    <div className={styles.screen}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <div className={styles.emblem} aria-hidden="true">
            帥
          </div>
          <div>
            <h1 className={styles.title}>KỲ ĐẠO</h1>
            <p className={styles.tagline}>Cờ Tướng &amp; Cờ Úp 3D · Chiến thuật AI chuyên sâu</p>
          </div>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.ghostBtn}
            onClick={() => setRulesOpen(true)}
            data-testid="open-rules-btn"
          >
            Luật chơi &amp; Bản quyền
          </button>
          <button
            type="button"
            className={styles.ghostBtn}
            onClick={() => setSettingsOpen(true)}
            data-testid="open-settings-menu-btn"
          >
            Cài đặt
          </button>
        </div>
      </header>

      <main className={styles.grid}>
        <ModeCard
          mode="xiangqi"
          title="Cờ Tướng"
          subtitle="Chuẩn thi đấu quốc tế & luật Á Châu"
          highlights={[
            'Đầy đủ 32 quân, kiểm tra đối mặt Tướng, chiếu bí và hết nước đi',
            'Xử lý lặp nước, chiếu dai, đuổi dai và luật 60 nước không ăn quân',
            'AI Pikafish NNUE WASM kết hợp engine chiến thuật dự phòng trong Worker',
          ]}
          difficulty={xqDifficulty}
          playerColor={xqColor}
          reducedMotion={settings.reducedMotion}
          onDifficultyChange={setXqDifficulty}
          onColorChange={setXqColor}
          onStart={() =>
            startMatch({
              mode: 'xiangqi',
              difficulty: xqDifficulty,
              playerColor: xqColor,
              timeControlId: settings.timeControlId,
            })
          }
        />

        <ModeCard
          mode="banqi"
          title="Cờ Úp"
          subtitle="Biến thể Cờ Úp Việt Nam · Sĩ Tượng qua sông"
          highlights={[
            '30 quân úp ngẫu nhiên theo vị trí chuẩn; lật quân sau nước đi đầu tiên',
            'Sĩ và Tượng khi mở được tự do qua sông tấn công và chiếu Tướng',
            'AI thông tin ẩn đánh giá xác suất và rủi ro, tuyệt đối không gian lận',
          ]}
          difficulty={bqDifficulty}
          playerColor={bqColor}
          reducedMotion={settings.reducedMotion}
          onDifficultyChange={setBqDifficulty}
          onColorChange={setBqColor}
          onStart={() =>
            startMatch({
              mode: 'banqi',
              difficulty: bqDifficulty,
              playerColor: bqColor,
              timeControlId: settings.timeControlId,
            })
          }
        />
      </main>

      <footer className={styles.footer}>
        <span>Đồng hồ mặc định: {activeTimeLabel}</span>
        <span>·</span>
        <span>Chạy hoàn toàn trên trình duyệt (Static WebAssembly)</span>
      </footer>
    </div>
  );
}
