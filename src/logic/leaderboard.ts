import { isCleanNickname } from './profanity';
import type { GameSummary } from './stats';
import type { KeyValueStore } from './storage';

/**
 * Online leaderboard backed by Supabase (see supabase/schema.sql). Talks to the
 * Supabase REST API with plain fetch, so there is no SDK to ship. Every call
 * fails soft: if the network or config is missing, the game carries on.
 */

export const NICKNAME_KEY = 'gridlock-garden:nickname';
export const POSTED_BEST_KEY = 'gridlock-garden:posted-best';
export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 16;
const NICKNAME_PATTERN = /^[A-Za-z0-9 _.-]+$/;
/** Mirrors the database's sanity check, so obviously bad scores aren't sent. */
export const MAX_POINTS_PER_PIECE = 500;
const TIMEOUT_MS = 8000;

export interface LeaderboardConfig {
  url: string;
  key: string;
}

export interface LeaderboardEntry {
  nickname: string;
  score: number;
  lines: number;
  created_at: string;
}

export type Board = 'weekly' | 'all_time';

export type LeaderboardError = 'not_configured' | 'offline' | 'invalid' | 'duplicate' | 'rate_limited' | 'unknown';

export type Result<T> = { ok: true; value: T } | { ok: false; error: LeaderboardError; message: string };

/** Reads the Supabase settings. Returns null when the leaderboard is not set up. */
export function readConfig(env: Record<string, string | undefined>): LeaderboardConfig | null {
  const url = env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, '');
  const key = env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !key || !/^https:\/\//.test(url)) return null;
  return { url, key };
}

/** Trims and collapses spaces; the database rejects leading/trailing spaces. */
export function cleanNickname(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

/** Returns an error message for a bad nickname, or null if it's fine. Same rules as the database. */
export function nicknameProblem(raw: string): string | null {
  const name = cleanNickname(raw);
  if (name.length < NICKNAME_MIN) return `Use at least ${NICKNAME_MIN} characters`;
  if (name.length > NICKNAME_MAX) return `Use at most ${NICKNAME_MAX} characters`;
  if (!NICKNAME_PATTERN.test(name)) return 'Letters, numbers, spaces and _ . - only';
  if (!isCleanNickname(name)) return 'Please pick a friendlier nickname';
  return null;
}

/** Whether a finished game can be posted at all. */
export function canSubmit(game: GameSummary): boolean {
  return game.score >= 1 && game.pieces >= 1 && game.score <= game.pieces * MAX_POINTS_PER_PIECE;
}

export function loadNickname(store: KeyValueStore | undefined): string {
  try {
    return store?.getItem(NICKNAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveNickname(store: KeyValueStore | undefined, name: string): void {
  try {
    store?.setItem(NICKNAME_KEY, cleanNickname(name));
  } catch {
    /* ignore */
  }
}

/** Highest score this player has posted, used to find their rank when they're outside the top 50. */
export function loadPostedBest(store: KeyValueStore | undefined): number {
  try {
    const n = Number(store?.getItem(POSTED_BEST_KEY));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

export function savePostedBest(store: KeyValueStore | undefined, score: number): void {
  try {
    if (score > loadPostedBest(store)) store?.setItem(POSTED_BEST_KEY, String(score));
  } catch {
    /* ignore */
  }
}

/** Turns a failed response into a friendly error. */
export function classifyError(status: number, body: string): { error: LeaderboardError; message: string } {
  if (status === 409 || body.includes('23505')) return { error: 'duplicate', message: 'This game was already posted.' };
  if (body.includes('Too many scores') || body.includes('Daily score limit')) {
    return { error: 'rate_limited', message: 'Too many scores right now. Try again in a minute.' };
  }
  if (body.includes('nickname_clean')) return { error: 'invalid', message: 'Please pick a friendlier nickname' };
  if (status === 400 || body.includes('23514')) return { error: 'invalid', message: "That score or nickname wasn't accepted." };
  return { error: 'unknown', message: 'The leaderboard had a problem. Try again later.' };
}

/** Index of the player's row in a list (by nickname, case-insensitive), or -1. */
export function findPlayer(entries: LeaderboardEntry[], nickname: string): number {
  const name = cleanNickname(nickname).toLowerCase();
  if (!name) return -1;
  return entries.findIndex((e) => e.nickname.toLowerCase() === name);
}

export class LeaderboardClient {
  constructor(
    private readonly config: LeaderboardConfig | null,
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
  ) {}

  get configured(): boolean {
    return this.config !== null;
  }

  private async request<T>(path: string, init: RequestInit, parse: (text: string) => T): Promise<Result<T>> {
    if (!this.config) return { ok: false, error: 'not_configured', message: 'The leaderboard is not set up yet.' };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await this.fetchFn(`${this.config.url}/rest/v1/${path}`, {
        ...init,
        signal: controller.signal,
        headers: { apikey: this.config.key, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
      });
      const text = await res.text();
      if (!res.ok) return { ok: false, ...classifyError(res.status, text) };
      return { ok: true, value: parse(text) };
    } catch {
      return { ok: false, error: 'offline', message: "You're offline. The leaderboard will be back when you reconnect." };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Top 50 for the week or all time. */
  top(board: Board): Promise<Result<LeaderboardEntry[]>> {
    const view = board === 'weekly' ? 'leaderboard_weekly' : 'leaderboard_all_time';
    return this.request(`${view}?select=nickname,score,lines,created_at`, { method: 'GET' }, (t) => JSON.parse(t) as LeaderboardEntry[]);
  }

  /**
   * Where a score places (1 = top), counting other players rather than rows.
   * Pass the player's nickname so their own older scores don't push them down.
   */
  rank(score: number, board: Board, nickname?: string): Promise<Result<number>> {
    const body: Record<string, unknown> = { p_score: score, p_weekly: board === 'weekly' };
    if (nickname) body.p_nickname = cleanNickname(nickname);
    return this.request(
      'rpc/score_rank',
      { method: 'POST', body: JSON.stringify(body) },
      (t) => Number(JSON.parse(t)),
    );
  }

  /** Posts a finished game. The game id stops the same game being posted twice. */
  submit(nickname: string, game: GameSummary): Promise<Result<true>> {
    const problem = nicknameProblem(nickname);
    if (problem) return Promise.resolve({ ok: false, error: 'invalid', message: problem });
    if (!canSubmit(game)) return Promise.resolve({ ok: false, error: 'invalid', message: "This score can't be posted." });
    return this.request(
      'scores',
      {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          nickname: cleanNickname(nickname),
          score: game.score,
          lines: game.lines,
          pieces: game.pieces,
          game_id: game.id,
        }),
      },
      () => true as const,
    );
  }
}
