export type DifficultyId = 'easy' | 'medium' | 'hard' | 'expert' | 'master';

export interface DifficultyProfile {
  id: DifficultyId;
  label: string;
  subtitle: string;
  pikafish: {
    depth: number;
    movetimeMs: number;
    nodes?: number;
    skillLevel: number;
  };
  fallback: {
    depth: number;
    movetimeMs: number;
  };
  banqi: {
    determinizations: number;
    depth: number;
    movetimeMs: number;
    riskLambda: number;
  };
}

export const DIFFICULTY_LEVELS: Record<DifficultyId, DifficultyProfile> = {
  easy: {
    id: 'easy',
    label: 'Dễ',
    subtitle: 'Phù hợp làm quen nhịp cờ',
    pikafish: { depth: 3, movetimeMs: 250, nodes: 1800, skillLevel: 2 },
    fallback: { depth: 2, movetimeMs: 250 },
    banqi: { determinizations: 3, depth: 2, movetimeMs: 300, riskLambda: 0.1 },
  },
  medium: {
    id: 'medium',
    label: 'Trung bình',
    subtitle: 'Chiến thuật cơ bản, phản công rõ',
    pikafish: { depth: 6, movetimeMs: 600, nodes: 14000, skillLevel: 7 },
    fallback: { depth: 4, movetimeMs: 650 },
    banqi: { determinizations: 6, depth: 2, movetimeMs: 600, riskLambda: 0.2 },
  },
  hard: {
    id: 'hard',
    label: 'Khó',
    subtitle: 'Tính toán đòn phối hợp trung cuộc',
    pikafish: { depth: 10, movetimeMs: 1200, nodes: 80000, skillLevel: 13 },
    fallback: { depth: 5, movetimeMs: 1300 },
    banqi: { determinizations: 10, depth: 3, movetimeMs: 1100, riskLambda: 0.25 },
  },
  expert: {
    id: 'expert',
    label: 'Chuyên gia',
    subtitle: 'Sâu về thế trận và chuyển hóa ưu thế',
    pikafish: { depth: 14, movetimeMs: 2200, skillLevel: 17 },
    fallback: { depth: 6, movetimeMs: 2400 },
    banqi: { determinizations: 14, depth: 3, movetimeMs: 1800, riskLambda: 0.3 },
  },
  master: {
    id: 'master',
    label: 'Thách đấu',
    subtitle: 'Tối đa sức mạnh tìm kiếm trên trình duyệt',
    pikafish: { depth: 18, movetimeMs: 3500, skillLevel: 20 },
    fallback: { depth: 7, movetimeMs: 3600 },
    banqi: { determinizations: 18, depth: 4, movetimeMs: 2800, riskLambda: 0.35 },
  },
};

export const DIFFICULTY_ORDER: DifficultyId[] = ['easy', 'medium', 'hard', 'expert', 'master'];
