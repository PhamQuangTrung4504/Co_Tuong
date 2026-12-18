import { DIFFICULTY_ORDER, type DifficultyId } from '../config/aiLevels';
import {
  DEFAULT_TIME_CONTROL_ID,
  TIME_CONTROL_ORDER,
  type TimeControlId,
} from '../config/timeControls';
import type { Color, RepetitionRule } from '../rules/types';

export type GraphicsQuality = 'high' | 'medium' | 'low';
export type CameraAngleMode = 'classic-3d' | 'top-down';

export interface UserSettings {
  soundEnabled: boolean;
  reducedMotion: boolean;
  graphicsQuality: GraphicsQuality;
  cameraAngle: CameraAngleMode;
  defaultDifficulty: DifficultyId;
  defaultPlayerColor: Color;
  timeControlId: TimeControlId;
  repetitionRule: RepetitionRule;
}

const STORAGE_KEY = 'kydao.settings.v2';

export function getDefaultSettings(): UserSettings {
  const prefersReduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  return {
    soundEnabled: true,
    reducedMotion: prefersReduced,
    graphicsQuality: 'high',
    cameraAngle: 'classic-3d',
    defaultDifficulty: 'master',
    defaultPlayerColor: 'w',
    timeControlId: DEFAULT_TIME_CONTROL_ID,
    repetitionRule: 'asian-rules',
  };
}

export function loadSettings(): UserSettings {
  const defaults = getDefaultSettings();
  if (typeof window === 'undefined' || !window.localStorage) return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return {
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : defaults.soundEnabled,
      reducedMotion:
        typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : defaults.reducedMotion,
      graphicsQuality:
        parsed.graphicsQuality === 'high' ||
        parsed.graphicsQuality === 'medium' ||
        parsed.graphicsQuality === 'low'
          ? parsed.graphicsQuality
          : defaults.graphicsQuality,
      cameraAngle:
        parsed.cameraAngle === 'classic-3d' || parsed.cameraAngle === 'top-down'
          ? parsed.cameraAngle
          : defaults.cameraAngle,
      defaultDifficulty: DIFFICULTY_ORDER.includes(parsed.defaultDifficulty as DifficultyId)
        ? (parsed.defaultDifficulty as DifficultyId)
        : defaults.defaultDifficulty,
      defaultPlayerColor:
        parsed.defaultPlayerColor === 'w' || parsed.defaultPlayerColor === 'b'
          ? parsed.defaultPlayerColor
          : defaults.defaultPlayerColor,
      timeControlId: TIME_CONTROL_ORDER.includes(parsed.timeControlId as TimeControlId)
        ? (parsed.timeControlId as TimeControlId)
        : defaults.timeControlId,
      repetitionRule:
        parsed.repetitionRule === 'asian-rules' || parsed.repetitionRule === 'draw-on-repetition'
          ? parsed.repetitionRule
          : defaults.repetitionRule,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: UserSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors cleanly
  }
}
