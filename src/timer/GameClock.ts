import {
  DEFAULT_TIME_CONTROL_ID,
  TIME_CONTROLS,
  type TimeControlId,
  type TimeControlPreset,
} from '../config/timeControls';
import type { Color } from '../rules/types';

export interface ClockSnapshot {
  running: boolean;
  paused: boolean;
  activeColor: Color;
  presetId: TimeControlId;
  totalRemainingMs: Record<Color, number | null>;
  turnRemainingMs: number | null;
  turnLimitMs: number | null;
  totalLimitMs: number | null;
  expired: { color: Color; kind: 'turn' | 'total' } | null;
}

export interface GameClockCallbacks {
  onTick?: (snapshot: ClockSnapshot) => void;
  onWarning?: (color: Color, secondsLeft: 30 | 10 | 5) => void;
  onTimeout?: (color: Color, kind: 'turn' | 'total') => void;
}

const WARNING_THRESHOLDS: ReadonlyArray<30 | 10 | 5> = [30, 10, 5];

export class GameClock {
  private preset: TimeControlPreset;
  private readonly now: () => number;
  private callbacks: GameClockCallbacks;

  private running = false;
  private paused = false;
  private activeColor: Color = 'w';
  private lastTimestamp = 0;

  private totalRemaining: Record<Color, number | null> = { w: null, b: null };
  private turnRemaining: number | null = null;
  private warnedThresholds = new Set<number>();
  private expired: { color: Color; kind: 'turn' | 'total' } | null = null;
  private intervalId: ReturnType<typeof setInterval> | null = null;

  constructor(
    presetId: TimeControlId = DEFAULT_TIME_CONTROL_ID,
    callbacks: GameClockCallbacks = {},
    nowFn: () => number = () => Date.now(),
  ) {
    this.preset = TIME_CONTROLS[presetId];
    this.callbacks = callbacks;
    this.now = nowFn;
    this.reset(presetId, 'w');
  }

  setCallbacks(callbacks: GameClockCallbacks): void {
    this.callbacks = callbacks;
  }

  reset(presetId: TimeControlId = this.preset.id, startingColor: Color = 'w'): void {
    this.stopInterval();
    this.preset = TIME_CONTROLS[presetId];
    this.running = false;
    this.paused = false;
    this.activeColor = startingColor;
    this.lastTimestamp = 0;
    this.totalRemaining = {
      w: this.preset.totalMs,
      b: this.preset.totalMs,
    };
    this.turnRemaining = this.preset.turnMs;
    this.warnedThresholds.clear();
    this.expired = null;
    this.callbacks.onTick?.(this.snapshot());
  }

  start(activeColor: Color = this.activeColor): void {
    if (this.expired) return;
    this.activeColor = activeColor;
    this.running = true;
    this.paused = false;
    this.lastTimestamp = this.now();
    this.startInterval();
    this.callbacks.onTick?.(this.snapshot());
  }

  pause(): void {
    if (!this.running || this.paused) return;
    this.sync();
    this.paused = true;
    this.stopInterval();
    this.callbacks.onTick?.(this.snapshot());
  }

  resume(): void {
    if (!this.running || !this.paused || this.expired) return;
    this.paused = false;
    this.lastTimestamp = this.now();
    this.startInterval();
    this.callbacks.onTick?.(this.snapshot());
  }

  restoreState(state: {
    totalRemainingMs: Record<Color, number | null>;
    turnRemainingMs: number | null;
    activeColor: Color;
  }): void {
    this.activeColor = state.activeColor;
    this.totalRemaining = { ...state.totalRemainingMs };
    this.turnRemaining = state.turnRemainingMs;
    this.warnedThresholds.clear();
    this.expired = null;
    this.lastTimestamp = this.now();
    this.callbacks.onTick?.(this.snapshot());
  }

  stop(): void {
    if (this.running && !this.paused) {
      this.sync();
    }
    this.running = false;
    this.paused = false;
    this.stopInterval();
    this.callbacks.onTick?.(this.snapshot());
  }

  switchTurn(nextColor: Color): void {
    if (this.expired) return;
    if (this.running && !this.paused) {
      this.sync();
      if (this.expired) return;
    }
    this.activeColor = nextColor;
    this.turnRemaining = this.preset.turnMs;
    this.warnedThresholds.clear();
    this.lastTimestamp = this.now();
    this.callbacks.onTick?.(this.snapshot());
  }

  sync(): ClockSnapshot {
    if (!this.running || this.paused || this.expired) {
      return this.snapshot();
    }

    const currentNow = this.now();
    const elapsed = Math.max(0, currentNow - this.lastTimestamp);
    this.lastTimestamp = currentNow;

    if (elapsed > 0) {
      const activeTotal = this.totalRemaining[this.activeColor];
      if (activeTotal !== null) {
        const nextTotal = Math.max(0, activeTotal - elapsed);
        this.totalRemaining[this.activeColor] = nextTotal;
      }

      if (this.turnRemaining !== null) {
        this.turnRemaining = Math.max(0, this.turnRemaining - elapsed);
      }

      // Evaluate warnings on effective minimum remaining time for the active player
      const effectiveMs = this.getEffectiveRemainingMs(this.activeColor);
      if (effectiveMs !== null && effectiveMs > 0) {
        for (const threshold of WARNING_THRESHOLDS) {
          if (effectiveMs <= threshold * 1000 && !this.warnedThresholds.has(threshold)) {
            this.warnedThresholds.add(threshold);
            this.callbacks.onWarning?.(this.activeColor, threshold);
          }
        }
      }

      const finalTotal = this.totalRemaining[this.activeColor];
      if (finalTotal !== null && finalTotal <= 0) {
        this.handleExpiration(this.activeColor, 'total');
      } else if (this.turnRemaining !== null && this.turnRemaining <= 0) {
        this.handleExpiration(this.activeColor, 'turn');
      }
    }

    const snap = this.snapshot();
    this.callbacks.onTick?.(snap);
    return snap;
  }

  private getEffectiveRemainingMs(color: Color): number | null {
    const total = this.totalRemaining[color];
    const turn = color === this.activeColor ? this.turnRemaining : this.preset.turnMs;
    if (total === null && turn === null) return null;
    if (total === null) return turn;
    if (turn === null) return total;
    return Math.min(total, turn);
  }

  private handleExpiration(color: Color, kind: 'turn' | 'total'): void {
    this.expired = { color, kind };
    this.running = false;
    this.paused = false;
    this.stopInterval();
    this.callbacks.onTimeout?.(color, kind);
  }

  snapshot(): ClockSnapshot {
    return {
      running: this.running,
      paused: this.paused,
      activeColor: this.activeColor,
      presetId: this.preset.id,
      totalRemainingMs: { ...this.totalRemaining },
      turnRemainingMs: this.turnRemaining,
      turnLimitMs: this.preset.turnMs,
      totalLimitMs: this.preset.totalMs,
      expired: this.expired ? { ...this.expired } : null,
    };
  }

  private startInterval(): void {
    this.stopInterval();
    if (typeof globalThis.setInterval === 'function') {
      this.intervalId = setInterval(() => {
        this.sync();
      }, 200);
    }
  }

  private stopInterval(): void {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  destroy(): void {
    this.stopInterval();
  }
}

export function formatClockMs(ms: number | null): string {
  if (ms === null) return '∞';
  const clamped = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
