import type { DifficultyId } from '../config/aiLevels';
import { DEFAULT_TIME_CONTROL_ID, type TimeControlId } from '../config/timeControls';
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

const STORAGE_KEY = 'kydao.settings.v1';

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
    defaultDifficulty: 'medium',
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
      ...defaults,
      ...parsed,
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
