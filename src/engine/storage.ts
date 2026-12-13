import { GameMode, PlayType } from './gameRules';

export interface MatchRecord {
  id: string;
  dateIso: string;
  mode: GameMode;
  playType: PlayType;
  myScore: number;
  oppScore: number;
  oppName: string;
  won: boolean;
  draw: boolean;
}

export interface ModeStats {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  totalScore: number;
  records: MatchRecord[];
}

export interface AllStats {
  classic: ModeStats;
  expansion: ModeStats;
  nickname: string;
}

const STORAGE_KEY = 'hidden_word_stats_v1';

const emptyModeStats = (): ModeStats => ({
  games: 0,
  wins: 0,
  draws: 0,
  losses: 0,
  totalScore: 0,
  records: [],
});

export function loadStats(): AllStats {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        classic: emptyModeStats(),
        expansion: emptyModeStats(),
        nickname: '도전자',
      };
    }
    const parsed = JSON.parse(raw) as Partial<AllStats>;
    return {
      classic: { ...emptyModeStats(), ...(parsed.classic ?? {}) },
      expansion: { ...emptyModeStats(), ...(parsed.expansion ?? {}) },
      nickname: parsed.nickname || '도전자',
    };
  } catch {
    return {
      classic: emptyModeStats(),
      expansion: emptyModeStats(),
      nickname: '도전자',
    };
  }
}

export function saveNickname(nickname: string): AllStats {
  const stats = loadStats();
  stats.nickname = nickname.trim() || '도전자';
  localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  return stats;
}

export function recordMatchResult(entry: Omit<MatchRecord, 'id' | 'dateIso'>): AllStats {
  const stats = loadStats();
  const bucket = stats[entry.mode];
  const rec: MatchRecord = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    dateIso: new Date().toISOString(),
  };
  bucket.games += 1;
  if (entry.won) bucket.wins += 1;
  else if (entry.draw) bucket.draws += 1;
  else bucket.losses += 1;
  bucket.totalScore += entry.myScore;
  bucket.records = [rec, ...bucket.records].slice(0, 20);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  return stats;
}

/**
 * 챌린지 점수 = 한 판 평균 승점 + min(판수, 20) × 0.3
 */
export function computeChallengeScore(m: ModeStats): {
  avgScore: number;
  gameBonus: number;
  challengeScore: number;
} {
  const avgScore = m.games > 0 ? m.totalScore / m.games : 0;
  const gameBonus = Math.min(m.games, 20) * 0.3;
  const challengeScore = avgScore + gameBonus;
  return {
    avgScore: Math.round(avgScore * 10) / 10,
    gameBonus: Math.round(gameBonus * 10) / 10,
    challengeScore: Math.round(challengeScore * 10) / 10,
  };
}

export interface RivalEntry {
  name: string;
  score: number;
  badge: string;
  isUser?: boolean;
}

export function getLeaderboard(mode: GameMode, stats: AllStats): RivalEntry[] {
  const baseRivals: RivalEntry[] =
    mode === 'classic'
      ? [
          { name: '킬러', score: 30.2, badge: '🧠' },
          { name: '쿠루', score: 27.9, badge: '😈' },
          { name: 'Xogh', score: 25.7, badge: '🔮' },
          { name: '모라 마스터', score: 21.4, badge: '🤖' },
          { name: '루키 전략가', score: 15.0, badge: '⚡' },
        ]
      : [
          { name: '시맨틱 킹', score: 28.5, badge: '👑' },
          { name: '은유 장인', score: 24.8, badge: '✨' },
          { name: '모라 하드', score: 20.6, badge: '🤖' },
          { name: '단서 추적자', score: 16.2, badge: '🔍' },
          { name: '확장판 도전자', score: 11.5, badge: '🧩' },
        ];

  const { challengeScore } = computeChallengeScore(stats[mode]);
  const all: RivalEntry[] = [
    ...baseRivals,
    { name: stats.nickname || '나', score: challengeScore, badge: '🎯', isUser: true },
  ];
  all.sort((a, b) => b.score - a.score);
  return all;
}
