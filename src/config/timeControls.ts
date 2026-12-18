export type TimeControlId = '15m_1m' | '10m_1m' | '5m_30s' | 'unlimited';

export interface TimeControlPreset {
  id: TimeControlId;
  label: string;
  description: string;
  totalMs: number | null;
  turnMs: number | null;
}

export const DEFAULT_TIME_CONTROL_ID: TimeControlId = '15m_1m';

export const TIME_CONTROLS: Record<TimeControlId, TimeControlPreset> = {
  '15m_1m': {
    id: '15m_1m',
    label: '15 phút + 1 phút/lượt',
    description: 'Tiêu chuẩn mặc định',
    totalMs: 15 * 60 * 1000,
    turnMs: 60 * 1000,
  },
  '10m_1m': {
    id: '10m_1m',
    label: '10 phút + 1 phút/lượt',
    description: 'Nhịp nhanh cân bằng',
    totalMs: 10 * 60 * 1000,
    turnMs: 60 * 1000,
  },
  '5m_30s': {
    id: '5m_30s',
    label: '5 phút + 30 giây/lượt',
    description: 'Cờ chớp tốc độ cao',
    totalMs: 5 * 60 * 1000,
    turnMs: 30 * 1000,
  },
  unlimited: {
    id: 'unlimited',
    label: 'Không giới hạn',
    description: 'Nghiên cứu thoải mái',
    totalMs: null,
    turnMs: null,
  },
};

export const TIME_CONTROL_ORDER: TimeControlId[] = ['15m_1m', '10m_1m', '5m_30s', 'unlimited'];
