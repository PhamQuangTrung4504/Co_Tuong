import { describe, expect, it, vi } from 'vitest';
import { AnimationController } from '../src/renderer/AnimationController';
import {
  computeBanqiRevealProfile,
  computeCaptureProfile,
  computeEjectionVector,
  computeNormalMoveProfile,
  evaluateCapturedEjection,
  evaluateNormalMove,
} from '../src/renderer/animationProfiles';

describe('AnimationController timeline', () => {
  it('supports delayed tweens and scheduled events on a single clock', () => {
    const ctrl = new AnimationController();
    const events: string[] = [];

    ctrl.scheduleEvent('impact', 120, () => events.push('impact'));
    let lastProgress = 0;
    ctrl.addDelayed('delayed', 100, 100, (p) => {
      lastProgress = p;
    }, () => events.push('done'));

    ctrl.update(50);
    expect(lastProgress).toBe(0);
    expect(events).toEqual([]);

    ctrl.update(80); // elapsed = 130ms
    expect(events).toEqual(['impact']);
    expect(lastProgress).toBeCloseTo(0.3, 4);

    ctrl.update(100); // elapsed = 230ms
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
    ctrl.addDelayed('instant', 200, 500, (p) => {
      val = p;
    }, onDone);

    expect(val).toBe(1);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(ctrl.hasActive()).toBe(false);
  });
});

describe('animationProfiles math', () => {
  it('scales normal move duration and peak height with distance and settles cleanly', () => {
    const shortP = computeNormalMoveProfile(1);
    const longP = computeNormalMoveProfile(9);

    expect(shortP.durationMs).toBeGreaterThanOrEqual(380);
    expect(longP.durationMs).toBeLessThanOrEqual(500);
    expect(longP.durationMs).toBeGreaterThan(shortP.durationMs);
    expect(shortP.peakHeight).toBeGreaterThanOrEqual(0.45);
    expect(longP.peakHeight).toBeLessThanOrEqual(0.75);
    expect(longP.peakHeight).toBeGreaterThan(shortP.peakHeight);

    const start = { x: -3, y: 0, z: 2 };
    const target = { x: 2, y: 0, z: -2 };
    const mid = evaluateNormalMove(start, target, longP, 0.48);
    expect(mid.yOffset).toBeGreaterThan(0.4);
    expect(Math.abs(mid.rotX)).toBeLessThanOrEqual(0.12);
    expect(Math.abs(mid.rotZ)).toBeLessThanOrEqual(0.12);

    const end = evaluateNormalMove(start, target, longP, 1);
    expect(end.x).toBeCloseTo(target.x, 5);
    expect(end.z).toBeCloseTo(target.z, 5);
    expect(end.yOffset).toBeCloseTo(0, 5);
    expect(end.rotX).toBe(0);
    expect(end.rotZ).toBe(0);
    expect(end.scaleY).toBe(1);
  });

  it('computes board-edge ejections inside frustum across desktop and portrait phone', () => {
    const hw = 4.86;
    const hd = 5.36;

    // Desktop left/right edge and center captures
    for (const capPos of [
      { x: 0, z: -1.5 },
      { x: -4, z: 4.5 },
      { x: 4, z: -4.5 },
      { x: -3, z: -4.5 },
    ]) {
      const plan = computeEjectionVector(capPos, { x: 0, z: -1 }, hw, hd, 7.6, 5.58);
      expect(plan.clearsHorizontally).toBe(true);
      expect(Math.abs(plan.bounceX)).toBeGreaterThan(hw);
      expect(Math.abs(plan.endX)).toBeLessThanOrEqual(7.6 - 0.35 + 1e-4);
      expect(Math.abs(plan.endZ)).toBeLessThanOrEqual(5.58 - 0.35 + 1e-4);
      expect(Math.abs(plan.totalSpinRad)).toBeGreaterThan(Math.PI * 2);
    }

    // Narrow portrait smartphone (390x844): clears vertically into open space
    const phonePlan = computeEjectionVector({ x: 0, z: -1.5 }, { x: 0, z: -1 }, hw, hd, 5.0, 8.77);
    expect(phonePlan.clearsHorizontally).toBe(false);
    expect(Math.abs(phonePlan.bounceZ)).toBeGreaterThan(hd);
    expect(Math.abs(phonePlan.endZ)).toBeLessThanOrEqual(8.77 - 0.35 + 1e-4);
  });

  it('produces recoil, high airborne tumble, table bounce, and clean exit', () => {
    const capProfile = computeCaptureProfile(4);
    expect(capProfile.totalDurationMs).toBeGreaterThanOrEqual(650);
    expect(capProfile.totalDurationMs).toBeLessThanOrEqual(850);

    const plan = computeEjectionVector({ x: 0, z: -1.5 }, { x: 0, z: -1 }, 4.86, 5.36, 7.6, 5.58);
    const baseY = 0.124;
    const start = { x: 0, y: baseY, z: -1.5 };

    const recoil = evaluateCapturedEjection(start, plan, baseY, 0.42, 0.08);
    expect(recoil.y).toBeGreaterThan(baseY);

    const apex = evaluateCapturedEjection(start, plan, baseY, 0.42, 0.42);
    expect(apex.y).toBeGreaterThan(baseY + 0.45);
    expect(Math.abs(apex.rotZ)).toBeGreaterThan(1.5);

    const bounce = evaluateCapturedEjection(start, plan, baseY, 0.42, 0.8);
    expect(bounce.shadowOpacity).toBe(0);
    expect(Math.abs(bounce.x)).toBeGreaterThan(4.86);

    const end = evaluateCapturedEjection(start, plan, baseY, 0.42, 1);
    expect(end.scale).toBeCloseTo(0.01, 2);

    const banqi = computeBanqiRevealProfile(2);
    expect(banqi.durationMs).toBeGreaterThanOrEqual(480);
    expect(banqi.flipMid).toBeGreaterThan(banqi.flipStart);
    expect(banqi.flipEnd).toBeGreaterThan(banqi.flipMid);
  });
});
