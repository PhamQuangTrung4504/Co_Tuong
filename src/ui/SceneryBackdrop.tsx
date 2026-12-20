import styles from './SceneryBackdrop.module.css';

/**
 * Restrained low-contrast Eastern mountain & bamboo silhouette layer.
 * Stays subordinate to the wooden board and never competes with piece contrast.
 */
export function SceneryBackdrop() {
  return (
    <div className={styles.scenery} aria-hidden="true">
      {/* Minimal low-contrast bamboo silhouettes pushed strictly to far outer edges */}
      <svg className={styles.bambooLeft} viewBox="0 0 180 600" fill="none">
        <g stroke="rgba(205, 228, 218, 0.055)" strokeLinecap="round">
          <path d="M36 600 Q42 360 32 40" strokeWidth="6.5" />
          <path d="M74 600 Q84 390 96 110" strokeWidth="4.5" />
          <path d="M114 600 Q108 430 120 210" strokeWidth="3.5" />
        </g>
        <g fill="rgba(205, 228, 218, 0.05)">
          <ellipse cx="64" cy="185" rx="20" ry="4.5" transform="rotate(-24 64 185)" />
          <ellipse cx="118" cy="245" rx="18" ry="4" transform="rotate(18 118 245)" />
          <ellipse cx="52" cy="310" rx="22" ry="4.5" transform="rotate(-16 52 310)" />
        </g>
      </svg>

      <svg className={styles.bambooRight} viewBox="0 0 180 600" fill="none">
        <g stroke="rgba(205, 228, 218, 0.055)" strokeLinecap="round">
          <path d="M144 600 Q138 350 148 55" strokeWidth="6.5" />
          <path d="M104 600 Q96 380 86 130" strokeWidth="4.5" />
        </g>
        <g fill="rgba(205, 228, 218, 0.05)">
          <ellipse cx="116" cy="195" rx="20" ry="4.5" transform="rotate(22 116 195)" />
          <ellipse cx="70" cy="260" rx="18" ry="4" transform="rotate(-18 70 260)" />
          <ellipse cx="128" cy="340" rx="21" ry="4.5" transform="rotate(15 128 340)" />
        </g>
      </svg>
    </div>
  );
}
