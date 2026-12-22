import { useEffect, useRef } from 'react';
import { getPieceSpriteUrl } from '../assets/game/pieceArtCatalog';
import { useOnlineStore } from '../online/onlineStore';
import { evaluateScreenCaptureTransfer } from '../renderer/animationProfiles';
import { useGameStore } from '../state/gameStore';
import styles from './CaptureFlightOverlay.module.css';

/**
 * Fixed fullscreen screen-space bridge animating the exact 3D-rendered piece sprite
 * from its projected board position to the attacker's live capture tray slot.
 * Driven via direct DOM transforms inside rAF for zero per-frame React re-renders.
 */
export function CaptureFlightOverlay() {
  const offlineFlight = useGameStore((s) => s.activeCaptureFlight);
  const completeOfflineFlight = useGameStore((s) => s.completeCaptureFlight);
  const onlineFlight = useOnlineStore((s) => s.activeCaptureFlight);
  const completeOnlineFlight = useOnlineStore((s) => s.completeCaptureFlight);
  const activeFlight = onlineFlight ?? offlineFlight;
  const completeCaptureFlight = onlineFlight ? completeOnlineFlight : completeOfflineFlight;
  const pieceRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!activeFlight) return;
    const el = pieceRef.current;
    if (!el) return;

    const flight = activeFlight;
    const startMs = performance.now();
    let rafId: number | null = null;
    let done = false;

    const resolveTarget = () => {
      const slot = document.querySelector<HTMLElement>(
        `[data-capture-slot="${flight.attackerColor}"]`,
      );
      if (slot) {
        const r = slot.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          return {
            x: r.left + r.width * 0.5,
            y: r.top + r.height * 0.5,
            sizePx: Math.max(24, Math.min(34, r.width)),
          };
        }
      }
      return {
        x: Math.max(40, Math.min(window.innerWidth - 40, 120)),
        y: flight.attackerColor === 'w' ? window.innerHeight - 60 : 60,
        sizePx: 30,
      };
    };

    const applySample = (t: number) => {
      const target = resolveTarget();
      const s = evaluateScreenCaptureTransfer(
        { x: flight.startX, y: flight.startY },
        { x: target.x, y: target.y },
        flight.startDiameterPx * 1.12,
        target.sizePx,
        { width: window.innerWidth, height: window.innerHeight },
        t,
      );
      const half = s.sizePx * 0.5;
      el.style.width = `${s.sizePx.toFixed(1)}px`;
      el.style.height = `${s.sizePx.toFixed(1)}px`;
      el.style.opacity = s.opacity.toFixed(3);
      el.style.transform = `translate3d(${(s.x - half).toFixed(1)}px, ${(s.y - half).toFixed(1)}px, 0) rotate(${s.rotationDeg.toFixed(2)}deg)`;
      el.style.filter = `drop-shadow(0 ${Math.max(2, s.shadowBlurPx * 0.45).toFixed(1)}px ${s.shadowBlurPx.toFixed(1)}px rgba(10, 6, 3, 0.52))`;
    };

    applySample(0);

    const step = (now: number) => {
      if (done) return;
      const t = Math.min(1, (now - startMs) / Math.max(1, flight.durationMs));
      applySample(t);
      if (t >= 1) {
        done = true;
        completeCaptureFlight(flight.id);
        return;
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      done = true;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
      }
    };
  }, [activeFlight, completeCaptureFlight]);

  if (!activeFlight) return null;

  return (
    <div className={styles.overlay} aria-hidden="true" data-testid="capture-flight-overlay">
      <div ref={pieceRef} className={styles.flyingPiece} data-testid="capture-flight-piece">
        <img
          src={getPieceSpriteUrl(activeFlight.capturedColor, activeFlight.capturedType)}
          alt=""
          className={styles.spriteImg}
          draggable={false}
        />
      </div>
    </div>
  );
}
