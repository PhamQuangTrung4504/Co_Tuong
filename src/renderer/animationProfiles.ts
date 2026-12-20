import {
  easeInCubic,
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

export interface CaptureProfile {
  attackerDurationMs: number;
  impactTimeMs: number;
  recoilDurationMs: number;
  ejectionDurationMs: number;
  totalDurationMs: number;
  bounceTimeMs: number;
  peakHeight: number;
}

export interface EjectionPlan {
  dirX: number;
  dirZ: number;
  bounceX: number;
  bounceZ: number;
  endX: number;
  endZ: number;
  peakHeight: number;
  totalSpinRad: number;
  clearsHorizontally: boolean;
}

export interface EjectionSample {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotZ: number;
  scale: number;
  shadowOpacity: number;
}

export interface BanqiRevealProfile {
  durationMs: number;
  peakHeight: number;
  flipStart: number;
  flipMid: number;
  flipEnd: number;
  landingTouchdown: number;
}

const MAX_TILT_RAD = (6.2 * Math.PI) / 180;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function computeNormalMoveProfile(distanceWorld: number): NormalMoveProfile {
  const norm = clamp((distanceWorld - 1) / 8, 0, 1);
  return {
    durationMs: Math.round(380 + norm * 120),
    peakHeight: 0.45 + norm * 0.29,
    anticipationEnd: 0.12,
    flightEnd: 0.84,
    landingTouchdown: 0.85,
  };
}

/**
 * 6-stage physical move: anticipation lift -> takeoff -> Cubic Bezier 3D arc
 * with subtle <= 6.2 deg lean -> touchdown compression -> micro-bounce -> settle.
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
      yOffset: 0.11 * e,
      z: start.z,
      rotX: -0.025 * uz * e,
      rotZ: 0.025 * ux * e,
      scaleX: 1 - 0.015 * e,
      scaleY: 1 + 0.03 * e,
      scaleZ: 1 - 0.015 * e,
      shadowOpacity: 1 - 0.18 * e,
      shadowScale: 1 + 0.06 * e,
    };
  }

  if (t <= profile.flightEnd) {
    const u = (t - profile.anticipationEnd) / (profile.flightEnd - profile.anticipationEnd);
    const exz = easeInOutCubic(u);
    const x = start.x + dx * exz;
    const z = start.z + dz * exz;

    const p0 = 0.11;
    const p1 = profile.peakHeight * 1.18;
    const p2 = profile.peakHeight * 1.08;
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
      shadowOpacity: clamp(1 - yOffset * 0.72, 0.34, 1),
      shadowScale: 1 + yOffset * 0.28,
    };
  }

  // Landing compression + micro-bounce settle
  const u = (t - profile.flightEnd) / (1 - profile.flightEnd);
  if (u < 0.38) {
    const c = Math.sin((u / 0.38) * Math.PI);
    return {
      x: target.x,
      yOffset: 0,
      z: target.z,
      rotX: 0,
      rotZ: 0,
      scaleX: 1 + 0.045 * c,
      scaleY: 1 - 0.09 * c,
      scaleZ: 1 + 0.045 * c,
      shadowOpacity: 1,
      shadowScale: 1 + 0.03 * c,
    };
  }
  const b = (u - 0.38) / 0.62;
  const bounceY = Math.sin(b * Math.PI) * 0.032 * (1 - b * 0.45);
  return {
    x: target.x,
    yOffset: bounceY,
    z: target.z,
    rotX: 0,
    rotZ: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    shadowOpacity: clamp(1 - bounceY * 1.4, 0.9, 1),
    shadowScale: 1 + bounceY * 0.4,
  };
}

export function computeCaptureProfile(distanceWorld: number): CaptureProfile {
  const norm = clamp((distanceWorld - 1) / 8, 0, 1);
  const attackerDurationMs = Math.round(420 + norm * 75);
  const impactTimeMs = Math.round(attackerDurationMs * 0.5);
  const ejectionDurationMs = 520;
  const totalDurationMs = Math.min(840, Math.max(720, impactTimeMs + ejectionDurationMs));
  const adjustedEjectionMs = totalDurationMs - impactTimeMs;
  return {
    attackerDurationMs,
    impactTimeMs,
    recoilDurationMs: Math.round(adjustedEjectionMs * 0.12),
    ejectionDurationMs: adjustedEjectionMs,
    totalDurationMs,
    bounceTimeMs: impactTimeMs + Math.round(adjustedEjectionMs * 0.72),
    peakHeight: 0.58 + norm * 0.22,
  };
}

/**
 * Computes a deterministic board-edge knockback direction guaranteed to clear a wooden
 * rail and stay inside the visible orthographic camera frustum across desktop & mobile.
 */
export function computeEjectionVector(
  capPos: { x: number; z: number },
  attackerDir: { x: number; z: number },
  boardHalfW: number,
  boardHalfD: number,
  orthoRight: number,
  orthoTop: number,
): EjectionPlan {
  const safeRight = Math.max(boardHalfW + 0.35, orthoRight - 0.36);
  const safeTop = Math.max(boardHalfD + 0.35, orthoTop - 0.36);
  const visibleRight = Math.max(0.5, orthoRight - 0.36);
  const visibleTop = Math.max(0.5, orthoTop - 0.36);
  const horizMargin = orthoRight - boardHalfW;
  const vertMargin = orthoTop - boardHalfD;

  const clearsHorizontally = horizMargin >= 0.85 || vertMargin < 1.25;
  const len = Math.hypot(attackerDir.x, attackerDir.z) || 1;
  const ax = attackerDir.x / len;
  const az = attackerDir.z / len;

  let bounceX: number;
  let bounceZ: number;
  let endX: number;
  let endZ: number;

  if (clearsHorizontally) {
    // Eject cleanly over the nearest open left/right wooden rail
    const signX =
      Math.abs(capPos.x) > 0.6
        ? Math.sign(capPos.x)
        : Math.abs(ax) > 0.25
          ? Math.sign(ax)
          : capPos.z >= 0
            ? 1
            : -1;
    const desiredBounceX = signX * (boardHalfW + Math.min(0.68, Math.max(0.38, horizMargin * 0.55)));
    const desiredEndX = signX * Math.min(safeRight, Math.abs(desiredBounceX) + 0.42);
    const driftZ = clamp(az * 1.15 + (capPos.z >= 0 ? 0.35 : -0.35), -1.1, 1.1);

    bounceX = clamp(desiredBounceX, -visibleRight, visibleRight);
    endX = clamp(desiredEndX, -visibleRight, visibleRight);
    bounceZ = clamp(capPos.z + driftZ * 0.72, -visibleTop, visibleTop);
    endZ = clamp(capPos.z + driftZ * 1.18, -visibleTop, visibleTop);
  } else {
    // Narrow portrait smartphone: eject cleanly over the top/bottom rail into open backdrop
    const signZ =
      Math.abs(capPos.z) > 0.35
        ? Math.sign(capPos.z)
        : Math.abs(az) > 0.2
          ? Math.sign(az)
          : -1;
    const desiredBounceZ = signZ * (boardHalfD + Math.min(0.75, Math.max(0.45, vertMargin * 0.42)));
    const desiredEndZ = signZ * Math.min(safeTop, Math.abs(desiredBounceZ) + 0.58);
    const driftX = clamp(ax * 0.8 + (capPos.x >= 0 ? -0.35 : 0.35), -1.4, 1.4);

    bounceZ = clamp(desiredBounceZ, -visibleTop, visibleTop);
    endZ = clamp(desiredEndZ, -visibleTop, visibleTop);
    bounceX = clamp(capPos.x + driftX * 0.65, -visibleRight, visibleRight);
    endX = clamp(capPos.x + driftX * 1.05, -visibleRight, visibleRight);
  }

  const dx = endX - capPos.x;
  const dz = endZ - capPos.z;
  const dLen = Math.hypot(dx, dz) || 1;
  const spinDir = dx >= 0 ? -1 : 1;

  return {
    dirX: dx / dLen,
    dirZ: dz / dLen,
    bounceX,
    bounceZ,
    endX,
    endZ,
    peakHeight: 0.72 + clamp(dLen * 0.08, 0, 0.32),
    totalSpinRad: spinDir * (Math.PI * 2.15),
    clearsHorizontally,
  };
}

/**
 * Evaluates captured piece recoil -> airborne tumble over rail -> table bounce/roll -> exit.
 */
export function evaluateCapturedEjection(
  start: Vec3Like,
  plan: EjectionPlan,
  basePieceY: number,
  boardThickness: number,
  tRaw: number,
): EjectionSample {
  const t = clamp(tRaw, 0, 1);
  const tableY = -boardThickness + basePieceY * 0.55;

  // Stage 1: sharp collision recoil & compression (separates cleanly from attacker)
  if (t < 0.14) {
    const p = t / 0.14;
    const e = easeOutQuad(p);
    return {
      x: start.x + plan.dirX * 0.24 * e,
      y: basePieceY + 0.12 * e,
      z: start.z + plan.dirZ * 0.24 * e,
      rotX: plan.dirZ * 0.32 * e,
      rotZ: -plan.dirX * 0.32 * e,
      scale: 1 - 0.05 * Math.sin(p * Math.PI),
      shadowOpacity: Math.max(0.22, 1 - 0.62 * e),
    };
  }

  // Stage 2: knocked airborne over board edge with decelerating tumble
  if (t < 0.72) {
    const u = (t - 0.14) / 0.58;
    const exz = easeOutQuad(u);
    const sx = start.x + plan.dirX * 0.24;
    const sz = start.z + plan.dirZ * 0.24;
    const x = sx + (plan.bounceX - sx) * exz;
    const z = sz + (plan.bounceZ - sz) * exz;

    const p0 = basePieceY + 0.12;
    const p1 = basePieceY + plan.peakHeight * 1.18;
    const p2 = basePieceY + plan.peakHeight * 0.72;
    const y = sampleCubicBezier(p0, p1, p2, tableY, u);

    const spinEase = easeOutCubic(u);
    const spin = plan.totalSpinRad * 0.78 * spinEase;
    return {
      x,
      y,
      z,
      rotX: plan.dirZ * spin * 0.72,
      rotZ: spin * (Math.abs(plan.dirX) >= Math.abs(plan.dirZ) ? 1 : 0.65),
      scale: 1,
      shadowOpacity: Math.max(0, (1 - u * 1.8) * 0.45),
    };
  }

  // Stage 3: single crisp table-level bounce & short roll
  if (t < 0.88) {
    const u = (t - 0.72) / 0.16;
    const er = easeOutQuad(u);
    const x = plan.bounceX + (plan.endX - plan.bounceX) * er;
    const z = plan.bounceZ + (plan.endZ - plan.bounceZ) * er;
    const bounceY = Math.sin(u * Math.PI) * 0.14;
    const spin = plan.totalSpinRad * (0.78 + 0.22 * er);
    return {
      x,
      y: tableY + bounceY,
      z,
      rotX: plan.dirZ * spin * 0.72,
      rotZ: spin * (Math.abs(plan.dirX) >= Math.abs(plan.dirZ) ? 1 : 0.65),
      scale: 1,
      shadowOpacity: 0,
    };
  }

  // Stage 4: clean exit off-table
  const u = (t - 0.88) / 0.12;
  const e = easeInCubic(u);
  const spin = plan.totalSpinRad;
  return {
    x: plan.endX + plan.dirX * 0.08 * e,
    y: tableY - 0.16 * e,
    z: plan.endZ + plan.dirZ * 0.08 * e,
    rotX: plan.dirZ * spin * 0.72,
    rotZ: spin * (Math.abs(plan.dirX) >= Math.abs(plan.dirZ) ? 1 : 0.65),
    scale: Math.max(0.01, 1 - 0.99 * e),
    shadowOpacity: 0,
  };
}

export function computeBanqiRevealProfile(distanceWorld: number): BanqiRevealProfile {
  const norm = clamp((distanceWorld - 1) / 8, 0, 1);
  return {
    durationMs: Math.round(480 + norm * 80),
    peakHeight: 0.78 + norm * 0.12,
    flipStart: 0.34,
    flipMid: 0.56,
    flipEnd: 0.78,
    landingTouchdown: 0.88,
  };
}
