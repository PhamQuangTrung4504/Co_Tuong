import styles from './SceneryBackdrop.module.css';

/**
 * Calm layered Eastern courtyard, distant mountain ridges, and bamboo framing.
 * Strictly low-contrast and subordinate to the wooden board (zero haze over play area).
 */
export function SceneryBackdrop() {
  return (
    <div className={styles.scenery} aria-hidden="true">
      <div className={styles.horizonGlow} />

      <svg
        className={styles.horizon}
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
        fill="none"
      >
        {/* Distant jade ridge */}
        <path
          d="M0 195 Q160 135 340 165 T720 148 T1120 162 T1440 130 L1440 320 L0 320 Z"
          fill="rgba(42, 86, 74, 0.24)"
        />
        {/* Mid mountain slope */}
        <path
          d="M0 228 Q210 176 420 212 T860 196 T1260 208 T1440 184 L1440 320 L0 320 Z"
          fill="rgba(22, 50, 43, 0.38)"
        />
        {/* Quiet courtyard base line */}
        <path
          d="M0 264 Q360 246 720 262 T1440 248 L1440 320 L0 320 Z"
          fill="rgba(12, 29, 25, 0.45)"
        />
      </svg>

      {/* Low-contrast bamboo silhouettes strictly framing left & right margins */}
      <svg className={styles.bambooLeft} viewBox="0 0 190 640" fill="none">
        <g stroke="rgba(196, 224, 212, 0.08)" strokeLinecap="round">
          <path d="M28 640 Q36 390 26 24" strokeWidth="7" />
          <path d="M68 640 Q78 410 92 92" strokeWidth="5" />
          <path d="M112 640 Q106 445 124 215" strokeWidth="3.2" />
        </g>
        <g stroke="rgba(14, 34, 28, 0.38)" strokeWidth="2.4">
          <path d="M23 488 L37 487" />
          <path d="M26 334 L40 333" />
          <path d="M25 182 L37 181" />
          <path d="M71 426 L84 425" />
          <path d="M79 278 L91 277" />
        </g>
        <g fill="rgba(196, 224, 212, 0.065)">
          <ellipse cx="58" cy="170" rx="24" ry="5" transform="rotate(-24 58 170)" />
          <ellipse cx="118" cy="238" rx="22" ry="4.5" transform="rotate(18 118 238)" />
          <ellipse cx="48" cy="296" rx="25" ry="5" transform="rotate(-15 48 296)" />
          <ellipse cx="98" cy="116" rx="20" ry="4.2" transform="rotate(22 98 116)" />
          <ellipse cx="140" cy="340" rx="18" ry="3.8" transform="rotate(14 140 340)" />
        </g>
      </svg>

      <svg className={styles.bambooRight} viewBox="0 0 190 640" fill="none">
        <g stroke="rgba(196, 224, 212, 0.08)" strokeLinecap="round">
          <path d="M160 640 Q152 380 164 36" strokeWidth="7" />
          <path d="M118 640 Q110 405 98 118" strokeWidth="4.8" />
          <path d="M76 640 Q82 470 68 260" strokeWidth="3" />
        </g>
        <g stroke="rgba(14, 34, 28, 0.38)" strokeWidth="2.4">
          <path d="M153 472 L166 471" />
          <path d="M154 316 L167 315" />
          <path d="M156 168 L168 167" />
          <path d="M106 410 L119 409" />
          <path d="M98 258 L111 257" />
        </g>
        <g fill="rgba(196, 224, 212, 0.065)">
          <ellipse cx="132" cy="182" rx="24" ry="5" transform="rotate(22 132 182)" />
          <ellipse cx="76" cy="248" rx="21" ry="4.4" transform="rotate(-18 76 248)" />
          <ellipse cx="138" cy="332" rx="24" ry="4.8" transform="rotate(16 138 332)" />
          <ellipse cx="90" cy="144" rx="19" ry="4" transform="rotate(-24 90 144)" />
        </g>
      </svg>
    </div>
  );
}
