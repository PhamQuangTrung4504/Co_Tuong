import { describe, expect, it, vi } from 'vitest';
import { AnimationController } from '../src/renderer/AnimationController';
import {
  computeBanqiRevealProfile,
  computeCaptureToTrayProfile,
  computeNormalMoveProfile,
  evaluateDefenderRecoilFade,
  evaluateNormalMove,
  evaluateScreenCaptureTransfer,
} from '../src/renderer/animationProfiles';

describe('AnimationController timeline', () => {
  it('supports delayed tweens and scheduled events on a single clock', () => {
    const ctrl = new AnimationController();
    const events: string[] = [];

    ctrl.scheduleEvent('impact', 120, () => events.push('impact'));
    let lastProgress = 0;
    ctrl.addDelayed(
      'delayed',
      100,
      100,
      (p) => {
        lastProgress = p;
      },
      () => events.push('done'),
    );

    ctrl.update(50);
    expect(lastProgress).toBe(0);
    expect(events).toEqual([]);

    ctrl.update(80);
    expect(events).toEqual(['impact']);
    expect(lastProgress).toBeCloseTo(0.3, 4);

    ctrl.update(100);
    expect(lastProgress).toBe(1);
    expect(events).toEqual(['impact', 'done']);
    expect(ctrl.hasActive()).toBe(false);
  });

  it('guarantees runParallel fires onAllComplete exactly once', () => {
    const ctrl = new AnimationController();
    const onAll = vi.fn();

    ctrl.runParallel(
      'cap',
      [
        { id: 'attacker', durationMs: 200, onUpdate: () => undefined },
        { id: 'defender', delayMs: 100, durationMs: 250, onUpdate: () => undefined },
      ],
      onAll,
    );

    ctrl.update(220);
    expect(onAll).not.toHaveBeenCalled();

    ctrl.update(200);
    expect(onAll).toHaveBeenCalledTimes(1);
  });

  it('invokes onCancel cleanup and prevents onAllComplete after cancellation', () => {
    const ctrl = new AnimationController();
    const onAll = vi.fn();
    const onCancel = vi.fn();

    ctrl.runParallel(
      'grp',
      [
        { id: 'a', durationMs: 300, onUpdate: () => undefined },
        { id: 'b', delayMs: 50, durationMs: 400, onUpdate: () => undefined, onCancel },
      ],
      onAll,
    );

    ctrl.update(100);
    ctrl.clearAll();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onAll).not.toHaveBeenCalled();
    expect(ctrl.hasActive()).toBe(false);
  });

  it('snaps immediately when reducedMotion is enabled', () => {
    const ctrl = new AnimationController();
    ctrl.setReducedMotion(true);
    let val = 0;
    const onDone = vi.fn();
    ctrl.addDelayed(
      'instant',
      200,
      500,
      (p) => {
        val = p;
      },
      onDone,
    );

    expect(val).toBe(1);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(ctrl.hasActive()).toBe(false);
  });
});

describe('animationProfiles math', () => {
  it('keeps normal move gentle (0.25-0.42 height, <= 5 deg tilt) and settles cleanly', () => {
    const shortP = computeNormalMoveProfile(1);
    const longP = computeNormalMoveProfile(9);

    expect(shortP.durationMs).toBeGreaterThanOrEqual(380);
    expect(longP.durationMs).toBeLessThanOrEqual(500);
    expect(longP.durationMs).toBeGreaterThan(shortP.durationMs);
    expect(shortP.peakHeight).toBeGreaterThanOrEqual(0.25);
    expect(longP.peakHeight).toBeLessThanOrEqual(0.42 + 1e-4);
    expect(longP.peakHeight).toBeGreaterThan(shortP.peakHeight);

    const start = { x: -3, y: 0, z: 2 };
    const target = { x: 2, y: 0, z: -2 };
    const mid = evaluateNormalMove(start, target, longP, 0.48);
    expect(mid.yOffset).toBeGreaterThan(0.2);
    expect(mid.yOffset).toBeLessThanOrEqual(0.46);
    const maxAllowedTiltRad = (5 * Math.PI) / 180;
    expect(Math.abs(mid.rotX)).toBeLessThanOrEqual(maxAllowedTiltRad);
    expect(Math.abs(mid.rotZ)).toBeLessThanOrEqual(maxAllowedTiltRad);

    const end = evaluateNormalMove(start, target, longP, 1);
    expect(end.x).toBeCloseTo(target.x, 5);
    expect(end.z).toBeCloseTo(target.z, 5);
    expect(end.yOffset).toBeCloseTo(0, 5);
    expect(end.rotX).toBe(0);
    expect(end.rotZ).toBe(0);
    expect(end.scaleY).toBe(1);
  });

  it('computes Capture-to-Tray timing and gentle defender recoil/fade (0.72-0.82 opacity)', () => {
    const profile = computeCaptureToTrayProfile(5, 520);
    expect(profile.attackerDurationMs).toBeGreaterThanOrEqual(390);
    expect(profile.attackerDurationMs).toBeLessThanOrEqual(470);
    expect(profile.recoilFadeDurationMs).toBeGreaterThanOrEqual(60);
    expect(profile.recoilFadeDurationMs).toBeLessThanOrEqual(100);
    expect(profile.handoffTimeMs).toBe(profile.impactTimeMs + profile.recoilFadeDurationMs);
    expect(profile.transferDurationMs).toBeGreaterThanOrEqual(360);
    expect(profile.transferDurationMs).toBeLessThanOrEqual(490);
    expect(profile.peakHeight).toBeLessThanOrEqual(0.42 + 1e-4);

    const start = { x: -3, y: 0.124, z: -4.5 };
    const recoilStart = evaluateDefenderRecoilFade(start, { x: 0, z: -1 }, 0.124, 0);
    expect(recoilStart.opacity).toBeCloseTo(1, 3);
    expect(recoilStart.shadowOpacity).toBeCloseTo(1, 3);

    const recoilEnd = evaluateDefenderRecoilFade(start, { x: 0, z: -1 }, 0.124, 1);
    expect(recoilEnd.opacity).toBeGreaterThanOrEqual(0.72);
    expect(recoilEnd.opacity).toBeLessThanOrEqual(0.82);
    expect(recoilEnd.shadowOpacity).toBe(0);
    expect(Math.hypot(recoilEnd.x - start.x, recoilEnd.z - start.z)).toBeLessThanOrEqual(0.12);
  });

  it('transfers captured pieces smoothly to attacker tray inside viewport on desktop and phone', () => {
    const cases = [
      // Desktop 1440x900: Red captures Black -> bottom-left tray
      {
        start: { x: 720, y: 310 },
        end: { x: 112, y: 810 },
        startSize: 64,
        endSize: 24,
        viewport: { width: 1440, height: 900 },
      },
      // Desktop 1440x900: AI Black captures Red -> top-left tray
      {
        start: { x: 960, y: 540 },
        end: { x: 112, y: 185 },
        startSize: 64,
        endSize: 24,
        viewport: { width: 1440, height: 900 },
      },
      // Smartphone 390x844: Red captures Black -> bottom bar tray
      {
        start: { x: 195, y: 260 },
        end: { x: 48, y: 742 },
        startSize: 38,
        endSize: 20,
        viewport: { width: 390, height: 844 },
      },
      // Smartphone 390x844: Black captures Red -> top bar tray
      {
        start: { x: 340, y: 520 },
        end: { x: 48, y: 98 },
        startSize: 38,
        endSize: 20,
        viewport: { width: 390, height: 844 },
      },
    ];

    for (const c of cases) {
      const s0 = evaluateScreenCaptureTransfer(c.start, c.end, c.startSize, c.endSize, c.viewport, 0);
      expect(s0.x).toBeCloseTo(c.start.x, 3);
      expect(s0.y).toBeCloseTo(c.start.y, 3);
      expect(s0.sizePx).toBeCloseTo(c.startSize, 3);
      expect(s0.opacity).toBeGreaterThanOrEqual(0.72);
      expect(s0.opacity).toBeLessThanOrEqual(0.84);

      for (let i = 1; i < 10; i++) {
        const t = i / 10;
        const sample = evaluateScreenCaptureTransfer(
          c.start,
          c.end,
          c.startSize,
          c.endSize,
          c.viewport,
          t,
        );
        const half = sample.sizePx * 0.5;
        expect(sample.x - half).toBeGreaterThanOrEqual(0);
        expect(sample.x + half).toBeLessThanOrEqual(c.viewport.width);
        expect(sample.y - half).toBeGreaterThanOrEqual(0);
        expect(sample.y + half).toBeLessThanOrEqual(c.viewport.height);
        expect(Math.abs(sample.rotationDeg)).toBeLessThanOrEqual(12);
      }

      const s1 = evaluateScreenCaptureTransfer(c.start, c.end, c.startSize, c.endSize, c.viewport, 1);
      expect(s1.x).toBeCloseTo(c.end.x, 3);
      expect(s1.y).toBeCloseTo(c.end.y, 3);
      expect(s1.sizePx).toBeCloseTo(c.endSize, 3);
      expect(s1.rotationDeg).toBeCloseTo(0, 4);
      expect(s1.opacity).toBeCloseTo(1, 3);
    }

    const banqi = computeBanqiRevealProfile(2);
    expect(banqi.durationMs).toBeGreaterThanOrEqual(480);
    expect(banqi.flipMid).toBeGreaterThan(banqi.flipStart);
    expect(banqi.flipEnd).toBeGreaterThan(banqi.flipMid);
  });
});
