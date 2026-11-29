import { describe, expect, it } from 'vitest';
import { Game } from './game';
import { seededRng } from './rng';
import {
  averageScore,
  emptyStats,
  loadStats,
  RECENT_LIMIT,
  recordGame,
  saveStats,
  STATS_KEY,
  type GameSummary,
  type Stats,
} from './stats';
import type { KeyValueStore } from './storage';
import { boardFrom, piece } from './testUtils';

function game(id: string, over: Partial<GameSummary> = {}): GameSummary {
  return { id, score: 100, lines: 4, pieces: 20, bestCombo: 2, biggestClear: 1, gardensCleared: 0, ...over };
}

function memoryStore(): KeyValueStore & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

const withoutLast = ({ last: _last, ...rest }: Stats) => rest;

describe('recordGame', () => {
  it('adds a game to the totals and bests', () => {
    const s = recordGame(emptyStats(), game('a', { score: 120, lines: 5, pieces: 18, bestCombo: 3, biggestClear: 2 }));
    expect(withoutLast(s)).toEqual({
      gamesPlayed: 1,
      totalScore: 120,
      bestScore: 120,
      totalLines: 5,
      totalPieces: 18,
      bestCombo: 3,
      biggestClear: 2,
      gardensCleared: 0,
      recent: [120],
    });
  });

  it('keeps all-time bests across games', () => {
    let s = recordGame(emptyStats(), game('a', { score: 300, bestCombo: 5 }));
    s = recordGame(s, game('b', { score: 50, bestCombo: 1, biggestClear: 3 }));
    expect(s.gamesPlayed).toBe(2);
    expect(s.bestScore).toBe(300);
    expect(s.bestCombo).toBe(5);
    expect(s.biggestClear).toBe(3);
    expect(averageScore(s)).toBe(175);
  });

  it('does not change the input', () => {
    const start = emptyStats();
    recordGame(start, game('a'));
    expect(start).toEqual(emptyStats());
  });

  it('adds up gardens cleared, and replaces them when a rescued game is recorded again', () => {
    let s = recordGame(emptyStats(), game('a', { gardensCleared: 2 }));
    s = recordGame(s, game('b', { gardensCleared: 1 }));
    expect(s.gardensCleared).toBe(3);
    s = recordGame(s, game('b', { gardensCleared: 2 }));
    expect(s.gardensCleared).toBe(4);
  });

  it('ignores games with no moves', () => {
    expect(recordGame(emptyStats(), game('a', { pieces: 0, score: 0 }))).toEqual(emptyStats());
  });

  it('keeps only the last 10 scores', () => {
    let s = emptyStats();
    for (let i = 1; i <= 13; i++) s = recordGame(s, game(`g${i}`, { score: i }));
    expect(s.recent).toHaveLength(RECENT_LIMIT);
    expect(s.recent[0]).toBe(4);
    expect(s.recent[s.recent.length - 1]).toBe(13);
    expect(s.gamesPlayed).toBe(13);
  });

  it('replaces, not double counts, a game rescued with undo and finished again', () => {
    let s = recordGame(emptyStats(), game('old', { score: 40 }));
    const before = s;
    s = recordGame(s, game('x', { score: 500, lines: 6, pieces: 30, bestCombo: 4, biggestClear: 3 }));
    // Same game ends again after an undo, with a different final result.
    s = recordGame(s, game('x', { score: 520, lines: 7, pieces: 32, bestCombo: 2, biggestClear: 2 }));

    expect(s.gamesPlayed).toBe(2);
    expect(s.totalScore).toBe(40 + 520);
    expect(s.totalLines).toBe(before.totalLines + 7);
    expect(s.totalPieces).toBe(before.totalPieces + 32);
    expect(s.bestScore).toBe(520);
    // The first record's bests are rolled back, then the new record's apply.
    expect(s.bestCombo).toBe(2);
    expect(s.biggestClear).toBe(2);
    expect(s.recent).toEqual([40, 520]);
  });

  it('restores a score pushed out of the recent list when replacing', () => {
    let s = emptyStats();
    for (let i = 1; i <= 10; i++) s = recordGame(s, game(`g${i}`, { score: i }));
    s = recordGame(s, game('x', { score: 99 }));
    s = recordGame(s, game('x', { score: 77 }));
    expect(s.recent).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 77]);
  });
});

describe('stats storage', () => {
  it('round-trips through storage', () => {
    const store = memoryStore();
    const s = recordGame(emptyStats(), game('a'));
    saveStats(store, s);
    expect(loadStats(store)).toEqual(s);
  });

  it('loads stats saved before gardens cleared were counted', () => {
    const store = memoryStore();
    const { gardensCleared: _g, ...old } = recordGame(emptyStats(), game('a'));
    store.data[STATS_KEY] = JSON.stringify(old);
    expect(loadStats(store)).toMatchObject({ gamesPlayed: 1, gardensCleared: 0 });
  });

  it('falls back to empty stats for missing or bad data', () => {
    const store = memoryStore();
    expect(loadStats(store)).toEqual(emptyStats());
    expect(loadStats(undefined)).toEqual(emptyStats());
    store.data[STATS_KEY] = '{not json';
    expect(loadStats(store)).toEqual(emptyStats());
    store.data[STATS_KEY] = JSON.stringify({ ...emptyStats(), gamesPlayed: -3 });
    expect(loadStats(store)).toEqual(emptyStats());
  });
});

describe('Game.summary', () => {
  it('tracks lines, pieces, best combo and biggest clear', () => {
    const g = new Game({ rng: seededRng(2) });
    g.board = boardFrom(['XXXXXXX.', 'XXXXXXX.', ...Array(6).fill('........')]);
    g.tray = [piece('dot'), piece('dot'), piece('square2')];
    g.place(0, 0, 7);
    g.place(1, 1, 7);
    expect(g.summary()).toMatchObject({ id: g.id, lines: 2, pieces: 2, bestCombo: 2, biggestClear: 1 });
  });

  it('rolls counters back on undo and keeps the same id', () => {
    const g = new Game({ rng: seededRng(2) });
    const id = g.id;
    g.board = boardFrom(['XXXXXXX.', ...Array(7).fill('........')]);
    g.tray = [piece('dot'), piece('dot'), piece('dot')];
    g.place(0, 0, 7);
    g.undo();
    expect(g.summary()).toMatchObject({ id, lines: 0, pieces: 0, bestCombo: 0, biggestClear: 0, score: 0 });
  });

  it('gets a new id on reset', () => {
    const g = new Game({ rng: seededRng(2) });
    const id = g.id;
    g.reset();
    expect(g.id).not.toBe(id);
  });
});
