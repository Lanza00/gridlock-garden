import { BOARD_SIZE, type Board } from './board';
import type { Counters, GameState, Snapshot } from './game';
import { ALL_SHAPES, COLOR_COUNT, type Piece } from './pieces';
import type { KeyValueStore } from './storage';

/** localStorage key for the unfinished game, so the home screen can offer Continue. */
export const SAVE_KEY = 'gridlock-garden:save';
const VERSION = 1;

/** Pieces are stored by shape id and colour, so saves stay small and survive code changes. */
type SavedPiece = { s: string; c: number } | null;

interface SavedSnapshot extends Omit<Snapshot, 'tray'> {
  tray: SavedPiece[];
}

interface SaveFile extends Omit<GameState, 'tray' | 'snapshot'> {
  v: number;
  tray: SavedPiece[];
  snapshot: SavedSnapshot | null;
}

const SHAPES_BY_ID = new Map(ALL_SHAPES.map((s) => [s.id, s]));

const toSaved = (p: Piece | null): SavedPiece => (p ? { s: p.shape.id, c: p.color } : null);

function fromSaved(p: unknown): Piece | null | undefined {
  if (p === null) return null;
  if (!p || typeof p !== 'object') return undefined;
  const { s, c } = p as { s?: unknown; c?: unknown };
  const shape = typeof s === 'string' ? SHAPES_BY_ID.get(s) : undefined;
  if (!shape || !Number.isInteger(c) || (c as number) < 0 || (c as number) >= COLOR_COUNT) return undefined;
  return { shape, color: c as number };
}

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

function validBoard(b: unknown): b is Board {
  return (
    Array.isArray(b) &&
    b.length === BOARD_SIZE &&
    b.every(
      (row) =>
        Array.isArray(row) &&
        row.length === BOARD_SIZE &&
        row.every((v) => Number.isInteger(v) && v >= 0 && v <= COLOR_COUNT),
    )
  );
}

function validCounters(c: unknown): c is Counters {
  const x = c as Counters;
  if (!x || !isCount(x.lines) || !isCount(x.bestCombo) || !isCount(x.biggestClear)) return false;
  // Saves from before gardensCleared existed don't have it.
  x.gardensCleared ??= 0;
  return isCount(x.gardensCleared);
}

function readTray(t: unknown): (Piece | null)[] | undefined {
  if (!Array.isArray(t)) return undefined;
  const tray = t.map(fromSaved);
  return tray.some((p) => p === undefined) ? undefined : (tray as (Piece | null)[]);
}

export function serializeGame(state: GameState): string {
  const file: SaveFile = {
    ...state,
    v: VERSION,
    tray: state.tray.map(toSaved),
    snapshot: state.snapshot ? { ...state.snapshot, tray: state.snapshot.tray.map(toSaved) } : null,
  };
  return JSON.stringify(file);
}

/** Parses a save, returning null for anything missing, outdated or malformed. */
export function deserializeGame(raw: string | null | undefined): GameState | null {
  if (!raw) return null;
  let f: SaveFile;
  try {
    f = JSON.parse(raw) as SaveFile;
  } catch {
    return null;
  }
  if (!f || f.v !== VERSION || typeof f.id !== 'string') return null;
  if (!validBoard(f.board) || !validCounters(f.counters)) return null;
  // Saves made before the combo window existed don't have movesSinceClear.
  const movesSinceClear = f.movesSinceClear ?? 0;
  if (![f.score, f.streak, movesSinceClear, f.moves, f.undosLeft].every(isCount)) return null;
  const tray = readTray(f.tray);
  if (!tray) return null;

  let snapshot: Snapshot | null = null;
  if (f.snapshot) {
    const s = f.snapshot;
    const snapTray = readTray(s.tray);
    if (!snapTray || !validBoard(s.board) || !validCounters(s.counters)) return null;
    const snapMoves = s.movesSinceClear ?? 0;
    if (![s.score, s.best, s.streak, snapMoves, s.moves].every(isCount)) return null;
    snapshot = { ...s, movesSinceClear: snapMoves, tray: snapTray };
  }

  return {
    id: f.id,
    board: f.board,
    tray,
    score: f.score,
    streak: f.streak,
    movesSinceClear,
    moves: f.moves,
    over: !!f.over,
    undosLeft: f.undosLeft,
    counters: f.counters,
    snapshot,
  };
}

/** Saves an unfinished game; a finished or untouched game clears the save instead. */
export function saveGame(store: KeyValueStore | undefined, state: GameState): void {
  if (state.over || state.moves === 0) {
    clearSavedGame(store);
    return;
  }
  try {
    store?.setItem(SAVE_KEY, serializeGame(state));
  } catch {
    /* storage full or unavailable: Continue just won't be offered */
  }
}

export function loadSavedGame(store: KeyValueStore | undefined): GameState | null {
  try {
    const state = deserializeGame(store?.getItem(SAVE_KEY));
    return state && !state.over && state.moves > 0 ? state : null;
  } catch {
    return null;
  }
}

export function clearSavedGame(store: KeyValueStore | undefined): void {
  try {
    if (store?.removeItem) store.removeItem(SAVE_KEY);
    else store?.setItem(SAVE_KEY, '');
  } catch {
    /* ignore */
  }
}
