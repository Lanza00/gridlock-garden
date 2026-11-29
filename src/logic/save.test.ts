import { describe, expect, it } from 'vitest';
import { Game } from './game';
import { seededRng } from './rng';
import { clearSavedGame, deserializeGame, loadSavedGame, SAVE_KEY, saveGame, serializeGame } from './save';
import type { KeyValueStore } from './storage';
import { boardFrom, piece } from './testUtils';

function memoryStore(): KeyValueStore & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => void (data[k] = v),
    removeItem: (k) => void delete data[k],
  };
}

/** A game a few moves in, with a combo running and an undo available. */
function midGame(): Game {
  const g = new Game({ rng: seededRng(4) });
  g.board = boardFrom(['XXXXXXX.', 'XXXXXX..', ...Array(6).fill('........')]);
  g.tray = [piece('dot', 0, 2), piece('line2', 0, 3), piece('L', 3, 5)];
  g.place(0, 0, 7); // clears row 0, streak 1
  return g;
}

describe('save and continue', () => {
  it('round-trips a game in progress exactly', () => {
    const g = midGame();
    const restored = deserializeGame(serializeGame(g.toState()))!;
    expect(restored).toEqual(g.toState());
  });

  it('rebuilds a playable game with board, pieces, score, combo and undo', () => {
    const g = midGame();
    const copy = Game.fromState(deserializeGame(serializeGame(g.toState()))!, { rng: seededRng(9) });
    expect(copy.board).toEqual(g.board);
    expect(copy.tray).toEqual(g.tray);
    expect(copy.score).toBe(g.score);
    expect(copy.streak).toBe(1);
    expect(copy.id).toBe(g.id);
    expect(copy.summary()).toEqual(g.summary());

    // The combo keeps going after continuing.
    expect(copy.place(1, 1, 6)!.streak).toBe(2);

    // The undo saved before the last move still works after continuing.
    const fresh = Game.fromState(g.toState());
    expect(fresh.canUndo()).toBe(true);
    fresh.undo();
    expect(fresh.score).toBe(0);
    expect(fresh.board[0].filter(Boolean)).toHaveLength(7);
  });

  it('keeps a higher stored best score when continuing', () => {
    const g = midGame();
    expect(Game.fromState(g.toState(), { best: 999 }).best).toBe(999);
    expect(Game.fromState(g.toState(), { best: 0 }).best).toBe(g.score);
  });

  it('saves to storage and loads it back', () => {
    const store = memoryStore();
    const g = midGame();
    saveGame(store, g.toState());
    expect(store.data[SAVE_KEY]).toBeTruthy();
    expect(loadSavedGame(store)).toEqual(g.toState());
  });

  it('clears the save for finished or untouched games', () => {
    const store = memoryStore();
    saveGame(store, midGame().toState());
    saveGame(store, new Game({ rng: seededRng(1) }).toState()); // no moves yet
    expect(store.data[SAVE_KEY]).toBeUndefined();

    saveGame(store, midGame().toState());
    const over = midGame();
    over.over = true;
    saveGame(store, over.toState());
    expect(loadSavedGame(store)).toBeNull();
  });

  it('clearSavedGame removes the save', () => {
    const store = memoryStore();
    saveGame(store, midGame().toState());
    clearSavedGame(store);
    expect(loadSavedGame(store)).toBeNull();
  });

  it('restores the combo window when continuing', () => {
    const g = midGame(); // combo 1 after a clear
    g.tray = [piece('dot'), piece('dot'), piece('dot')];
    g.place(0, 5, 5); // a miss: 5 moves left
    const copy = Game.fromState(deserializeGame(serializeGame(g.toState()))!);
    expect(copy.streak).toBe(1);
    expect(copy.comboMovesLeft()).toBe(5);
  });

  it('loads saves made before the combo window existed', () => {
    const old = JSON.parse(serializeGame(midGame().toState()));
    delete old.movesSinceClear;
    const state = deserializeGame(JSON.stringify(old))!;
    expect(state.movesSinceClear).toBe(0);
  });

  it('loads saves made before gardens cleared were counted', () => {
    const old = JSON.parse(serializeGame(midGame().toState()));
    delete old.counters.gardensCleared;
    expect(deserializeGame(JSON.stringify(old))!.counters.gardensCleared).toBe(0);
  });

  it('ignores corrupt or tampered saves', () => {
    const good = JSON.parse(serializeGame(midGame().toState()));
    const bad = (patch: object) => JSON.stringify({ ...good, ...patch });
    expect(deserializeGame('not json')).toBeNull();
    expect(deserializeGame(null)).toBeNull();
    expect(deserializeGame(bad({ v: 99 }))).toBeNull();
    expect(deserializeGame(bad({ board: [[1, 2]] }))).toBeNull();
    expect(deserializeGame(bad({ score: -5 }))).toBeNull();
    expect(deserializeGame(bad({ tray: [{ s: 'no-such-shape', c: 0 }] }))).toBeNull();
    expect(deserializeGame(bad({ tray: [{ s: 'dot-0', c: 42 }] }))).toBeNull();
    expect(loadSavedGame(undefined)).toBeNull();
  });
});
