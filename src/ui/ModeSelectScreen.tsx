import { useEffect, useRef } from 'react';
import { DIFFICULTY_LEVELS } from '../config/aiLevels';
import { TIME_CONTROLS } from '../config/timeControls';
import { MenuPreview3D } from '../renderer/MenuPreview3D';
import type { GameMode } from '../rules/types';
import { useGameStore } from '../state/gameStore';
import styles from './ModeSelectScreen.module.css';

interface ModeCardProps {
  mode: GameMode;
  title: string;
  tag: string;
  subtitle: string;
  highlights: string[];
  reducedMotion: boolean;
  onSelect: () => void;
}

function ModeCard({
  mode,
  title,
  tag,
  subtitle,
  highlights,
  reducedMotion,
  onSelect,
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
          <span className={styles.modeTag}>{tag}</span>
        </div>

        <ul className={styles.highlights}>
          {highlights.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>

        <button
          type="button"
          className={styles.startButton}
          onClick={onSelect}
          data-testid={`start-${mode}`}
        >
          Chọn {title}
        </button>
      </div>
    </article>
  );
}

export function ModeSelectScreen() {
  const settings = useGameStore((s) => s.settings);
  const savedMatch = useGameStore((s) => s.savedMatch);
  const openSetup = useGameStore((s) => s.openSetup);
  const resumeSavedMatch = useGameStore((s) => s.resumeSavedMatch);
  const discardSavedMatch = useGameStore((s) => s.discardSavedMatch);
  const setRulesOpen = useGameStore((s) => s.setRulesOpen);
  const setSettingsOpen = useGameStore((s) => s.setSettingsOpen);
  const preloadXiangqiEngine = useGameStore((s) => s.preloadXiangqiEngine);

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
            <h1 className={styles.title}>Kỳ Đạo</h1>
            <p className={styles.tagline}>Cờ Tướng &amp; Cờ Úp 2.5D · Đấu trí cùng AI chuyên sâu</p>
          </div>
        </div>

        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.ghostBtn}
            onClick={() => setRulesOpen(true)}
            data-testid="open-rules-btn"
          >
            Hướng dẫn &amp; Luật chơi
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

      {savedMatch ? (
        <section className={styles.resumeBar} data-testid="resume-match-banner">
          <div>
            <strong>Có ván Cờ Tướng chưa hoàn thành</strong>
            <span>
              {' '}
              ({savedMatch.movesUcci.length} nước · {DIFFICULTY_LEVELS[savedMatch.difficulty]?.label})
            </span>
          </div>
          <div className={styles.resumeActions}>
            <button
              type="button"
              className={styles.resumeBtn}
              onClick={resumeSavedMatch}
              data-testid="resume-saved-btn"
            >
              Tiếp tục ván đấu
            </button>
            <button
              type="button"
              className={styles.discardBtn}
              onClick={discardSavedMatch}
              data-testid="discard-saved-btn"
            >
              Bỏ qua
            </button>
          </div>
        </section>
      ) : null}

      <main className={styles.grid}>
        <ModeCard
          mode="xiangqi"
          title="Cờ Tướng"
          tag="Truyền thống"
          subtitle="Chuẩn luật thi đấu quốc tế & Á Châu"
          highlights={[
            'Đầy đủ 32 quân, kiểm tra chặt chẽ chiếu tướng, lộ mặt Tướng và hết nước đi',
            'Xử lý lặp nước 3 lần (chiếu dai, đuổi dai), cầu hòa và luật 60 nước',
            'Tích hợp AI Pikafish NNUE WebAssembly cùng 5 cấp độ chiến thuật',
          ]}
          reducedMotion={settings.reducedMotion}
          onSelect={() => openSetup('xiangqi')}
        />

        <ModeCard
          mode="banqi"
          title="Cờ Úp"
          tag="Thông tin ẩn"
          subtitle="Biến thể Cờ Úp Việt Nam · Sĩ Tượng qua sông"
          highlights={[
            '30 quân úp ngẫu nhiên; nước đầu đi theo vị trí và lật ngửa sau khi di chuyển',
            'Sĩ mở đi chéo tự do khắp bàn cờ, Tượng mở qua sông tấn công',
            'AI thông tin ẩn đánh giá xác suất và rủi ro, tuyệt đối không biết trước quân úp',
          ]}
          reducedMotion={settings.reducedMotion}
          onSelect={() => openSetup('banqi')}
        />
      </main>

      <footer className={styles.footer}>
        <span>Đồng hồ mặc định: {activeTimeLabel}</span>
        <span>·</span>
        <span>Hoạt động trực tiếp trên trình duyệt với WebAssembly &amp; Web Workers</span>
      </footer>
    </div>
  );
}
