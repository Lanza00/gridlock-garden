import type { KeyValueStore } from './storage';

export const STATS_KEY = 'gridlock-garden:stats';
export const RECENT_LIMIT = 10;

/** What one finished game contributes to the lifetime stats. */
export interface GameSummary {
  /** Game id, so a game rescued with undo and finished again replaces its first record. */
  id: string;
  score: number;
  lines: number;
  pieces: number;
  bestCombo: number;
  biggestClear: number;
  gardensCleared: number;
}

export interface Stats {
  gamesPlayed: number;
  totalScore: number;
  bestScore: number;
  totalLines: number;
  totalPieces: number;
  bestCombo: number;
  biggestClear: number;
  /** Times the whole board was cleared, across all games. */
  gardensCleared: number;
  /** Last scores, oldest first, at most RECENT_LIMIT. */
  recent: number[];
  /** The most recent record and the all-time bests from before it, so it can be replaced exactly. */
  last?: {
    game: GameSummary;
    prevBestScore: number;
    prevBestCombo: number;
    prevBiggestClear: number;
    droppedRecent?: number;
  };
}

export function emptyStats(): Stats {
  return {
    gamesPlayed: 0,
    totalScore: 0,
    bestScore: 0,
    totalLines: 0,
    totalPieces: 0,
    bestCombo: 0,
    biggestClear: 0,
    gardensCleared: 0,
    recent: [],
  };
}

/** Takes the last record back out, restoring the totals and bests from before it. */
function withoutLast(stats: Stats): Stats {
  const last = stats.last;
  if (!last) return stats;
  const recent = stats.recent.slice(0, -1);
  if (last.droppedRecent !== undefined) recent.unshift(last.droppedRecent);
  return {
    gamesPlayed: stats.gamesPlayed - 1,
    totalScore: stats.totalScore - last.game.score,
    bestScore: last.prevBestScore,
    totalLines: stats.totalLines - last.game.lines,
    totalPieces: stats.totalPieces - last.game.pieces,
    bestCombo: last.prevBestCombo,
    biggestClear: last.prevBiggestClear,
    gardensCleared: stats.gardensCleared - (last.game.gardensCleared ?? 0),
    recent,
  };
}

/**
 * Adds a finished game. If the same game was already recorded (it ended, was
 * rescued with undo, then ended again), the old record is replaced, so a game
 * is never counted twice. Returns a new object; the input is not changed.
 */
export function recordGame(stats: Stats, game: GameSummary): Stats {
  if (game.pieces === 0) return stats;
  const base = stats.last?.game.id === game.id ? withoutLast(stats) : stats;

  const recent = [...base.recent, game.score];
  const droppedRecent = recent.length > RECENT_LIMIT ? recent.shift() : undefined;

  return {
    gamesPlayed: base.gamesPlayed + 1,
    totalScore: base.totalScore + game.score,
    bestScore: Math.max(base.bestScore, game.score),
    totalLines: base.totalLines + game.lines,
    totalPieces: base.totalPieces + game.pieces,
    bestCombo: Math.max(base.bestCombo, game.bestCombo),
    biggestClear: Math.max(base.biggestClear, game.biggestClear),
    gardensCleared: base.gardensCleared + game.gardensCleared,
    recent,
    last: {
      game: { ...game },
      prevBestScore: base.bestScore,
      prevBestCombo: base.bestCombo,
      prevBiggestClear: base.biggestClear,
      droppedRecent,
    },
  };
}

export function averageScore(stats: Stats): number {
  return stats.gamesPlayed > 0 ? Math.round(stats.totalScore / stats.gamesPlayed) : 0;
}

const NUMBER_FIELDS = [
  'gamesPlayed',
  'totalScore',
  'bestScore',
  'totalLines',
  'totalPieces',
  'bestCombo',
  'biggestClear',
] as const;

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Loads stats, falling back to empty stats if storage is missing or the data is malformed. */
export function loadStats(store: KeyValueStore | undefined): Stats {
  try {
    const raw = store?.getItem(STATS_KEY);
    if (!raw) return emptyStats();
    const data = JSON.parse(raw) as Partial<Stats>;
    const stats = emptyStats();
    for (const key of NUMBER_FIELDS) {
      const v = data[key];
      if (!isCount(v)) return emptyStats();
      stats[key] = Math.floor(v);
    }
    // Added later: older saved stats don't have it.
    if (isCount(data.gardensCleared)) stats.gardensCleared = Math.floor(data.gardensCleared);
    if (Array.isArray(data.recent)) stats.recent = data.recent.filter(isCount).slice(-RECENT_LIMIT);
    if (data.last && typeof data.last.game?.id === 'string') stats.last = data.last;
    return stats;
  } catch {
    return emptyStats();
  }
}

export function saveStats(store: KeyValueStore | undefined, stats: Stats): void {
  try {
    store?.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    /* storage unavailable; stats just won't persist */
  }
}
