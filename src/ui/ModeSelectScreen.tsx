import { useEffect, useRef } from 'react';
import { DIFFICULTY_LEVELS } from '../config/aiLevels';
import { TIME_CONTROLS } from '../config/timeControls';
import { MenuPreview3D } from '../renderer/MenuPreview3D';
import type { GameMode } from '../rules/types';
import { useGameStore } from '../state/gameStore';
import btn from './GameButton.module.css';
import { IconBook, IconCheck, IconClock, IconPlay, IconSettings } from './Icons';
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
    <article
      className={`${styles.card} ${mode === 'xiangqi' ? styles.cardXiangqi : styles.cardBanqi}`}
      data-testid={`mode-card-${mode}`}
    >
      <div className={styles.previewStage}>
        <div className={styles.previewFrame} ref={previewRef} />
        <span className={`${styles.modeRibbon} ${mode === 'xiangqi' ? styles.ribbonGold : styles.ribbonJade}`}>
          {tag}
        </span>
      </div>

      <div className={styles.cardBody}>
        <div className={styles.cardHeader}>
          <h2 className={styles.cardTitle}>{title}</h2>
          <p className={styles.cardSubtitle}>{subtitle}</p>
        </div>

        <ul className={styles.highlights}>
          {highlights.map((item) => (
            <li key={item}>
              <span className={styles.bulletIcon}>
                <IconCheck size={14} />
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <button
          type="button"
          className={`${btn.btn} ${btn.lg} ${mode === 'xiangqi' ? btn.gold : btn.primary} ${styles.startButton}`}
          onClick={onSelect}
          data-testid={`start-${mode}`}
        >
          <IconPlay size={16} />
          <span>Chơi {title}</span>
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
      {/* Restrained stylized courtyard silhouette backdrop */}
      <svg className={styles.backdropArt} viewBox="0 0 1440 420" preserveAspectRatio="none" aria-hidden="true">
        <path
          d="M0 320 Q240 245 480 290 T960 270 T1440 300 L1440 420 L0 420 Z"
          fill="rgba(16, 42, 42, 0.42)"
        />
        <path
          d="M0 365 Q360 315 720 350 T1440 335 L1440 420 L0 420 Z"
          fill="rgba(12, 32, 32, 0.56)"
        />
      </svg>

      <div className={styles.inner}>
        <header className={styles.header}>
          <div className={styles.brand}>
            <div className={styles.emblem} aria-hidden="true">
              <span>帥</span>
            </div>
            <div>
              <h1 className={styles.title}>Kỳ Đạo</h1>
              <p className={styles.tagline}>Kỳ đài Cờ Tướng &amp; Cờ Úp 2.5D · Trí tuệ nhân tạo Pikafish</p>
            </div>
          </div>

          <div className={styles.headerActions}>
            <button
              type="button"
              className={`${btn.btn} ${btn.teal}`}
              onClick={() => setRulesOpen(true)}
              data-testid="open-rules-btn"
            >
              <IconBook size={16} />
              <span>Hướng dẫn &amp; Luật chơi</span>
            </button>
            <button
              type="button"
              className={`${btn.btn} ${btn.teal}`}
              onClick={() => setSettingsOpen(true)}
              data-testid="open-settings-menu-btn"
            >
              <IconSettings size={16} />
              <span>Cài đặt</span>
            </button>
          </div>
        </header>

        {savedMatch ? (
          <section className={styles.resumeBar} data-testid="resume-match-banner">
            <div className={styles.resumeInfo}>
              <span className={styles.resumeBadge}>Ván đấu dang dở</span>
              <strong>Cờ Tướng · {savedMatch.movesUcci.length} nước</strong>
              <span className={styles.resumeMeta}>
                ({DIFFICULTY_LEVELS[savedMatch.difficulty]?.label})
              </span>
            </div>
            <div className={styles.resumeActions}>
              <button
                type="button"
                className={`${btn.btn} ${btn.sm} ${btn.primary}`}
                onClick={resumeSavedMatch}
                data-testid="resume-saved-btn"
              >
                <IconPlay size={14} />
                <span>Tiếp tục ván đấu</span>
              </button>
              <button
                type="button"
                className={`${btn.btn} ${btn.sm} ${btn.secondary}`}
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
          <span className={styles.footerPill}>
            <IconClock size={14} />
            <span>Mặc định: {activeTimeLabel}</span>
          </span>
          <span className={styles.footerDot} aria-hidden="true">•</span>
          <span>Chơi trực tiếp trên trình duyệt · WebAssembly &amp; Web Workers</span>
        </footer>
      </div>
    </div>
  );
}
