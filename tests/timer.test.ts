import { describe, expect, it } from 'vitest';
import { formatClockMs, GameClock } from '../src/timer/GameClock';

describe('Dual Match & Turn Clock System', () => {
  it('initializes with 15 minutes total and 1 minute per turn by default', () => {
    const clock = new GameClock('15m_1m', {}, () => 0);
    const snap = clock.snapshot();
    expect(snap.totalRemainingMs.w).toBe(900_000);
    expect(snap.totalRemainingMs.b).toBe(900_000);
    expect(snap.turnRemainingMs).toBe(60_000);
    expect(formatClockMs(snap.totalRemainingMs.w)).toBe('15:00');
    expect(formatClockMs(snap.turnRemainingMs)).toBe('01:00');
    clock.destroy();
  });

  it('counts down only active side and resets turn clock on switchTurn', () => {
    let now = 1000;
    const clock = new GameClock('15m_1m', {}, () => now);
    clock.start('w');

    now += 15_000;
    clock.switchTurn('b');
    let snap = clock.snapshot();
    expect(snap.activeColor).toBe('b');
    expect(snap.totalRemainingMs.w).toBe(885_000);
    expect(snap.totalRemainingMs.b).toBe(900_000);
    expect(snap.turnRemainingMs).toBe(60_000);

    now += 8_000;
    snap = clock.sync();
    expect(snap.totalRemainingMs.b).toBe(892_000);
    expect(snap.turnRemainingMs).toBe(52_000);
    expect(snap.totalRemainingMs.w).toBe(885_000);
    clock.destroy();
  });

  it('emits 30s, 10s, and 5s warnings once and detects turn timeout accurately', () => {
    let now = 0;
    const warnings: Array<{ color: string; sec: number }> = [];
    const timeouts: Array<{ color: string; kind: string }> = [];

    const clock = new GameClock(
      '15m_1m',
      {
        onWarning: (color, sec) => warnings.push({ color, sec }),
        onTimeout: (color, kind) => timeouts.push({ color, kind }),
      },
      () => now,
    );

    clock.start('w');
    now += 31_000; // 29s left -> triggers 30s warning
    clock.sync();
    now += 5_000; // 24s left -> no duplicate 30s warning
    clock.sync();
    now += 15_000; // 9s left -> triggers 10s warning
    clock.sync();
    now += 5_000; // 4s left -> triggers 5s warning
    clock.sync();

    expect(warnings).toEqual([
      { color: 'w', sec: 30 },
      { color: 'w', sec: 10 },
      { color: 'w', sec: 5 },
    ]);

    now += 4_500; // 0ms left -> turn timeout
    clock.sync();
    expect(timeouts).toEqual([{ color: 'w', kind: 'turn' }]);
    expect(clock.snapshot().expired).toEqual({ color: 'w', kind: 'turn' });
    clock.destroy();
  });

  it('reconciles background tab throttling jumps and pause/resume without drift', () => {
    let now = 10_000;
    const timeouts: Array<{ color: string; kind: string }> = [];
    const clock = new GameClock(
      '15m_1m',
      { onTimeout: (color, kind) => timeouts.push({ color, kind }) },
      () => now,
    );

    clock.start('w');
    now += 20_000;
    clock.pause();
    now += 120_000; // 2 minutes spent paused -> must not deduct
    clock.resume();
    expect(clock.snapshot().turnRemainingMs).toBe(40_000);
    expect(clock.snapshot().totalRemainingMs.w).toBe(880_000);

    // Simulate browser tab background throttling for 45 seconds (> 40s turn remaining)
    now += 45_000;
    clock.sync();
    expect(timeouts).toEqual([{ color: 'w', kind: 'turn' }]);
    clock.destroy();
  });

  it('supports unlimited time control without ever timing out', () => {
    let now = 0;
    const timeouts: string[] = [];
    const clock = new GameClock(
      'unlimited',
      { onTimeout: (c) => timeouts.push(c) },
      () => now,
    );
    clock.start('w');
    now += 3_600_000;
    const snap = clock.sync();
    expect(snap.totalRemainingMs.w).toBeNull();
    expect(snap.turnRemainingMs).toBeNull();
    expect(timeouts).toHaveLength(0);
    clock.destroy();
  });
});
