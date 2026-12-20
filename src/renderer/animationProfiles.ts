import {
  easeInOutCubic,
  easeOutCubic,
  easeOutQuad,
  sampleCubicBezier,
} from './AnimationController';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface NormalMoveProfile {
  durationMs: number;
  peakHeight: number;
  anticipationEnd: number;
  flightEnd: number;
  landingTouchdown: number;
}

export interface PieceMotionSample {
  x: number;
  yOffset: number;
  z: number;
  rotX: number;
  rotZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  shadowOpacity: number;
  shadowScale: number;
}

export interface CaptureToTrayProfile {
  attackerDurationMs: number;
  impactTimeMs: number;
  recoilFadeDurationMs: number;
  handoffTimeMs: number;
  transferDurationMs: number;
  totalDurationMs: number;
  peakHeight: number;
}

export interface DefenderRecoilSample {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  opacity: number;
  shadowOpacity: number;
}

export interface ScreenTransferSample {
  x: number;
  y: number;
  sizePx: number;
  rotationDeg: number;
  opacity: number;
  shadowBlurPx: number;
}

export interface BanqiRevealProfile {
  durationMs: number;
  peakHeight: number;
  flipStart: number;
  flipMid: number;
  flipEnd: number;
  landingTouchdown: number;
}

const MAX_TILT_RAD = (4.0 * Math.PI) / 180;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function computeNormalMoveProfile(distanceWorld: number): NormalMoveProfile {
  const norm = clamp((distanceWorld - 1) / 8, 0, 1);
  return {
    durationMs: Math.round(380 + norm * 120),
    peakHeight: 0.25 + norm * 0.17,
    anticipationEnd: 0.12,
    flightEnd: 0.84,
    landingTouchdown: 0.85,
  };
}

/**
 * 6-stage gentle hand-placed move: subtle anticipation lift -> Cubic Bezier 3D arc
 * (0.25-0.42 height, <= 4.0 deg lean) -> soft touchdown compression -> micro-settle.
 */
export function evaluateNormalMove(
  start: Vec3Like,
  target: Vec3Like,
  profile: NormalMoveProfile,
  tRaw: number,
): PieceMotionSample {
  const t = clamp(tRaw, 0, 1);
  const dx = target.x - start.x;
  const dz = target.z - start.z;
  const dist = Math.hypot(dx, dz) || 1;
  const ux = dx / dist;
  const uz = dz / dist;

  if (t < profile.anticipationEnd) {
    const p = t / profile.anticipationEnd;
    const e = easeOutQuad(p);
    return {
      x: start.x,
      yOffset: 0.08 * e,
      z: start.z,
      rotX: -0.018 * uz * e,
      rotZ: 0.018 * ux * e,
      scaleX: 1 - 0.01 * e,
      scaleY: 1 + 0.02 * e,
      scaleZ: 1 - 0.01 * e,
      shadowOpacity: 1 - 0.14 * e,
      shadowScale: 1 + 0.05 * e,
    };
  }

  if (t <= profile.flightEnd) {
    const u = (t - profile.anticipationEnd) / (profile.flightEnd - profile.anticipationEnd);
    const exz = easeInOutCubic(u);
    const x = start.x + dx * exz;
    const z = start.z + dz * exz;

    const p0 = 0.08;
    const p1 = profile.peakHeight * 1.15;
    const p2 = profile.peakHeight * 1.06;
    const p3 = 0.0;
    const yOffset = Math.max(0, sampleCubicBezier(p0, p1, p2, p3, u));

    // Lean slightly into travel direction mid-flight, level smoothly before touchdown
    const leanEnv = Math.sin(u * Math.PI);
    const tilt = MAX_TILT_RAD * leanEnv;

    return {
      x,
      yOffset,
      z,
      rotX: uz * tilt,
      rotZ: -ux * tilt,
      scaleX: 1,
      scaleY: 1,
      scaleZ: 1,
      shadowOpacity: clamp(1 - yOffset * 0.72, 0.48, 1),
      shadowScale: 1 + yOffset * 0.24,
    };
  }

  // Gentle landing compression + micro-settle
  const u = (t - profile.flightEnd) / (1 - profile.flightEnd);
  if (u < 0.38) {
    const c = Math.sin((u / 0.38) * Math.PI);
    return {
      x: target.x,
      yOffset: 0,
      z: target.z,
      rotX: 0,
      rotZ: 0,
      scaleX: 1 + 0.032 * c,
      scaleY: 1 - 0.065 * c,
      scaleZ: 1 + 0.032 * c,
      shadowOpacity: 1,
      shadowScale: 1 + 0.024 * c,
    };
  }
  const b = (u - 0.38) / 0.62;
  const bounceY = Math.sin(b * Math.PI) * 0.018 * (1 - b * 0.5);
  return {
    x: target.x,
    yOffset: bounceY,
    z: target.z,
    rotX: 0,
    rotZ: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    shadowOpacity: clamp(1 - bounceY * 1.4, 0.94, 1),
    shadowScale: 1 + bounceY * 0.35,
  };
}

export function computeCaptureToTrayProfile(
  boardDistanceWorld: number,
  screenDistPx = 420,
): CaptureToTrayProfile {
  const boardNorm = clamp((boardDistanceWorld - 1) / 8, 0, 1);
  const screenNorm = clamp((screenDistPx - 160) / 700, 0, 1);
  const attackerDurationMs = Math.round(390 + boardNorm * 80);
  const impactTimeMs = Math.round(attackerDurationMs * 0.56);
  const recoilFadeDurationMs = 80;
  const handoffTimeMs = impactTimeMs + recoilFadeDurationMs;
  const transferDurationMs = Math.round(360 + screenNorm * 130);
  return {
    attackerDurationMs,
    impactTimeMs,
    recoilFadeDurationMs,
    handoffTimeMs,
    transferDurationMs,
    totalDurationMs: Math.max(attackerDurationMs, handoffTimeMs + transferDurationMs),
    peakHeight: 0.28 + boardNorm * 0.14,
  };
}

/**
 * Brief 3D defender recoil/compression and gentle fade (1.0 -> 0.76) right before
 * handing off seamlessly to the screen-space CaptureFlightOverlay transfer.
 */
export function evaluateDefenderRecoilFade(
  start: Vec3Like,
  impactDir: { x: number; z: number },
  basePieceY: number,
  tRaw: number,
): DefenderRecoilSample {
  const t = clamp(tRaw, 0, 1);
  const len = Math.hypot(impactDir.x, impactDir.z) || 1;
  const dx = impactDir.x / len;
  const dz = impactDir.z / len;
  const e = easeOutQuad(t);
  const pulse = Math.sin(t * Math.PI);
  const maxTilt = (4.5 * Math.PI) / 180;

  return {
    x: start.x + dx * 0.09 * e,
    y: basePieceY + 0.05 * e,
    z: start.z + dz * 0.09 * e,
    rotX: dz * maxTilt * e,
    rotZ: -dx * maxTilt * e,
    scaleX: 1 + 0.028 * pulse,
    scaleY: 1 - 0.055 * pulse,
    scaleZ: 1 + 0.028 * pulse,
    opacity: 1 - 0.24 * e,
    shadowOpacity: Math.max(0, 1 - e),
  };
}

/**
 * Curved screen-space Bezier transfer from the projected board square to the live
 * attacker capture tray slot, clamped strictly inside the viewport.
 */
export function evaluateScreenCaptureTransfer(
  startPos: { x: number; y: number },
  endPos: { x: number; y: number },
  startSizePx: number,
  endSizePx: number,
  viewport: { width: number; height: number },
  tRaw: number,
): ScreenTransferSample {
  const t = clamp(tRaw, 0, 1);
  const e = easeInOutCubic(t);
  const dx = endPos.x - startPos.x;
  const dy = endPos.y - startPos.y;
  const dist = Math.hypot(dx, dy);

  // Subtle upward/inward arch proportional to transfer distance
  const arch = Math.min(72, Math.max(24, dist * 0.14));
  const midX = (startPos.x + endPos.x) * 0.5;
  const midY = (startPos.y + endPos.y) * 0.5;
  const sideBias = dx >= 0 ? -1 : 1;

  const ctrl1X = startPos.x + dx * 0.28 + sideBias * Math.min(28, arch * 0.35);
  const ctrl1Y = startPos.y + dy * 0.18 - arch;
  const ctrl2X = midX + dx * 0.2;
  const ctrl2Y = midY - arch * 0.55;

  const rawX = sampleCubicBezier(startPos.x, ctrl1X, ctrl2X, endPos.x, e);
  const rawY = sampleCubicBezier(startPos.y, ctrl1Y, ctrl2Y, endPos.y, e);

  const sizePx = startSizePx + (endSizePx - startSizePx) * easeOutCubic(t);
  const half = sizePx * 0.5;
  const pad = 6;
  const minX = half + pad;
  const maxX = Math.max(minX, viewport.width - half - pad);
  const minY = half + pad;
  const maxY = Math.max(minY, viewport.height - half - pad);

  const x = t === 0 ? startPos.x : t === 1 ? endPos.x : clamp(rawX, minX, maxX);
  const y = t === 0 ? startPos.y : t === 1 ? endPos.y : clamp(rawY, minY, maxY);

  const tiltSign = dx >= 0 ? 1 : -1;
  const rotationDeg = tiltSign * Math.sin(t * Math.PI) * 9.5;
  const opacity = 0.78 + 0.22 * easeOutQuad(t);
  const shadowBlurPx = 12 * (1 - e) + 2;

  return { x, y, sizePx, rotationDeg, opacity, shadowBlurPx };
}

export function computeBanqiRevealProfile(distanceWorld: number): BanqiRevealProfile {
  const norm = clamp((distanceWorld - 1) / 8, 0, 1);
  return {
    durationMs: Math.round(480 + norm * 80),
    peakHeight: 0.44 + norm * 0.12,
    flipStart: 0.34,
    flipMid: 0.56,
    flipEnd: 0.78,
    landingTouchdown: 0.88,
  };
}
