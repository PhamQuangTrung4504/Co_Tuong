import { SCENERY_ASSET_URLS } from '../assets/game/pieceArtCatalog';
import styles from './SceneryBackdrop.module.css';

/**
 * Painted sunlit bamboo courtyard & misty mountain river valley backdrop.
 * Frames the central wooden chessboard with calm edge contrast and zero haze over gameplay.
 */
export function SceneryBackdrop() {
  return (
    <div className={styles.scenery} aria-hidden="true">
      <img
        src={SCENERY_ASSET_URLS.courtyardBg}
        alt=""
        className={styles.painting}
        decoding="async"
      />
      <div className={styles.edgeFrame} />
    </div>
  );
}
