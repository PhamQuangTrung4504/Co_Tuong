import { useEffect, useRef } from 'react';
import { evaluateScreenCaptureTransfer } from '../renderer/animationProfiles';
import type { Color, PieceType } from '../rules/types';
import { useGameStore } from '../state/gameStore';
import styles from './CaptureFlightOverlay.module.css';

const HANZI_MAP: Record<Color, Record<PieceType, string>> = {
  w: { k: '帥', a: '仕', b: '相', n: '傌', r: '俥', c: '炮', p: '兵' },
  b: { k: '將', a: '士', b: '象', n: '馬', r: '車', c: '砲', p: '卒' },
};

/**
 * Fixed fullscreen screen-space bridge animating captured pieces cleanly from
 * their projected 3D board position to the attacker's live capture tray slot.
 * Driven via direct DOM transforms inside rAF for zero per-frame React re-renders.
 */
export function CaptureFlightOverlay() {
  const activeFlight = useGameStore((s) => s.activeCaptureFlight);
  const completeCaptureFlight = useGameStore((s) => s.completeCaptureFlight);
  const pieceRef = useRef<HTMLDivElement | null>(null);
  const glyphRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!activeFlight) return;
    const el = pieceRef.current;
    const glyphEl = glyphRef.current;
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
            sizePx: Math.max(20, Math.min(28, r.width)),
          };
        }
      }
      // Safe fallback inside viewport if slot anchor is temporarily unmeasured
      return {
        x: Math.max(40, Math.min(window.innerWidth - 40, 120)),
        y: flight.attackerColor === 'w' ? window.innerHeight - 60 : 60,
        sizePx: 24,
      };
    };

    const applySample = (t: number) => {
      const target = resolveTarget();
      const s = evaluateScreenCaptureTransfer(
        { x: flight.startX, y: flight.startY },
        { x: target.x, y: target.y },
        flight.startDiameterPx,
        target.sizePx,
        { width: window.innerWidth, height: window.innerHeight },
        t,
      );
      const half = s.sizePx * 0.5;
      el.style.width = `${s.sizePx.toFixed(1)}px`;
      el.style.height = `${s.sizePx.toFixed(1)}px`;
      el.style.opacity = s.opacity.toFixed(3);
      el.style.transform = `translate3d(${(s.x - half).toFixed(1)}px, ${(s.y - half).toFixed(1)}px, 0) rotate(${s.rotationDeg.toFixed(2)}deg)`;
      el.style.boxShadow = `0 ${Math.max(2, s.shadowBlurPx * 0.5).toFixed(1)}px ${s.shadowBlurPx.toFixed(1)}px rgba(20, 12, 6, 0.34), inset 0 0 0 1px rgba(255, 252, 244, 0.65)`;
      if (glyphEl) {
        glyphEl.style.fontSize = `${Math.max(11, s.sizePx * 0.58).toFixed(1)}px`;
      }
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

  const glyph = HANZI_MAP[activeFlight.capturedColor][activeFlight.capturedType];

  return (
    <div className={styles.overlay} aria-hidden="true" data-testid="capture-flight-overlay">
      <div
        ref={pieceRef}
        className={`${styles.flyingPiece} ${
          activeFlight.capturedColor === 'w' ? styles.pieceRed : styles.pieceBlack
        }`}
        data-testid="capture-flight-piece"
      >
        <span ref={glyphRef} className={styles.glyph}>
          {glyph}
        </span>
      </div>
    </div>
  );
}
