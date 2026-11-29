import { describe, expect, it } from 'vitest';
import {
  canSubmit,
  classifyError,
  cleanNickname,
  findPlayer,
  LeaderboardClient,
  loadNickname,
  loadPostedBest,
  nicknameProblem,
  readConfig,
  saveNickname,
  savePostedBest,
  type LeaderboardEntry,
} from './leaderboard';
import type { GameSummary } from './stats';
import type { KeyValueStore } from './storage';

const config = { url: 'https://demo.supabase.co', key: 'sb_publishable_test' };
const game: GameSummary = { id: 'game-123', score: 240, lines: 8, pieces: 30, bestCombo: 2, biggestClear: 2, gardensCleared: 0 };

function memoryStore(): KeyValueStore {
  const data: Record<string, string> = {};
  return { getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

/** A fake fetch that records requests and replies with a canned response. */
function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe('config', () => {
  it('reads the Supabase URL and publishable key', () => {
    expect(
      readConfig({ VITE_SUPABASE_URL: 'https://demo.supabase.co/', VITE_SUPABASE_ANON_KEY: ' k ' }),
    ).toEqual({ url: 'https://demo.supabase.co', key: 'k' });
  });

  it('treats missing or non-https settings as not configured', () => {
    expect(readConfig({})).toBeNull();
    expect(readConfig({ VITE_SUPABASE_URL: 'https://x.supabase.co' })).toBeNull();
    expect(readConfig({ VITE_SUPABASE_URL: 'http://x', VITE_SUPABASE_ANON_KEY: 'k' })).toBeNull();
  });
});

describe('nicknames', () => {
  it('cleans spaces', () => {
    expect(cleanNickname('  Rose   Bud ')).toBe('Rose Bud');
  });

  it('applies the same rules as the database', () => {
    expect(nicknameProblem('Anas')).toBeNull();
    expect(nicknameProblem('a_b.c-d 9')).toBeNull();
    expect(nicknameProblem('x')).toMatch(/at least/);
    expect(nicknameProblem('a'.repeat(17))).toMatch(/at most/);
    expect(nicknameProblem('no<script>')).toMatch(/only/);
    expect(nicknameProblem('émoji🌸')).toMatch(/only/);
  });

  it('remembers the last nickname', () => {
    const store = memoryStore();
    expect(loadNickname(store)).toBe('');
    saveNickname(store, '  Petal ');
    expect(loadNickname(store)).toBe('Petal');
  });

  it('keeps the highest posted score', () => {
    const store = memoryStore();
    savePostedBest(store, 300);
    savePostedBest(store, 100);
    expect(loadPostedBest(store)).toBe(300);
  });
});

describe('canSubmit', () => {
  it('rejects empty and impossible scores', () => {
    expect(canSubmit(game)).toBe(true);
    expect(canSubmit({ ...game, score: 0 })).toBe(false);
    expect(canSubmit({ ...game, pieces: 0 })).toBe(false);
    expect(canSubmit({ ...game, score: 99999, pieces: 1 })).toBe(false);
  });
});

describe('classifyError', () => {
  it('explains the database errors', () => {
    expect(classifyError(409, '{"code":"23505"}').error).toBe('duplicate');
    expect(classifyError(400, '{"message":"Too many scores submitted."}').error).toBe('rate_limited');
    expect(classifyError(400, '{"code":"23514"}').error).toBe('invalid');
    expect(classifyError(500, 'oops').error).toBe('unknown');
  });
});

describe('findPlayer', () => {
  const rows: LeaderboardEntry[] = [
    { nickname: 'Rose', score: 900, lines: 30, created_at: '' },
    { nickname: 'Anas', score: 500, lines: 20, created_at: '' },
  ];
  it('finds the player by nickname, ignoring case', () => {
    expect(findPlayer(rows, 'anas')).toBe(1);
    expect(findPlayer(rows, 'Lily')).toBe(-1);
    expect(findPlayer(rows, '')).toBe(-1);
  });
});

describe('LeaderboardClient', () => {
  it('fails soft when not configured', async () => {
    const client = new LeaderboardClient(null);
    expect(client.configured).toBe(false);
    expect(await client.top('weekly')).toMatchObject({ ok: false, error: 'not_configured' });
  });

  it('fetches the weekly and all-time boards', async () => {
    const rows = [{ nickname: 'Rose', score: 900, lines: 30, created_at: '2026-11-28' }];
    const { fn, calls } = fakeFetch(200, rows);
    const client = new LeaderboardClient(config, fn);
    expect(await client.top('weekly')).toEqual({ ok: true, value: rows });
    await client.top('all_time');
    expect(calls[0].url).toContain('/rest/v1/leaderboard_weekly');
    expect(calls[1].url).toContain('/rest/v1/leaderboard_all_time');
    expect((calls[0].init.headers as Record<string, string>).apikey).toBe(config.key);
  });

  it('asks for a rank', async () => {
    const { fn, calls } = fakeFetch(200, 7);
    const res = await new LeaderboardClient(config, fn).rank(500, 'weekly');
    expect(res).toEqual({ ok: true, value: 7 });
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ p_score: 500, p_weekly: true });
  });

  it('passes the nickname so your own older scores are left out of your rank', async () => {
    const { fn, calls } = fakeFetch(200, 3);
    await new LeaderboardClient(config, fn).rank(500, 'all_time', '  Petal ');
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ p_score: 500, p_weekly: false, p_nickname: 'Petal' });
  });

  it('submits a game with its id and the cleaned nickname', async () => {
    const { fn, calls } = fakeFetch(201, '');
    const res = await new LeaderboardClient(config, fn).submit(' Petal  Pusher ', game);
    expect(res).toEqual({ ok: true, value: true });
    expect(JSON.parse(calls[0].init.body as string)).toEqual({
      nickname: 'Petal Pusher',
      score: 240,
      lines: 8,
      pieces: 30,
      game_id: 'game-123',
    });
  });

  it('checks the nickname before sending anything', async () => {
    const { fn, calls } = fakeFetch(201, '');
    expect(await new LeaderboardClient(config, fn).submit('x', game)).toMatchObject({ ok: false, error: 'invalid' });
    expect(calls).toHaveLength(0);
  });

  it('reports a duplicate submit', async () => {
    const { fn } = fakeFetch(409, '{"code":"23505"}');
    expect(await new LeaderboardClient(config, fn).submit('Petal', game)).toMatchObject({ ok: false, error: 'duplicate' });
  });

  it('reports offline when the network fails', async () => {
    const failing = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    expect(await new LeaderboardClient(config, failing).top('all_time')).toMatchObject({ ok: false, error: 'offline' });
  });
});
