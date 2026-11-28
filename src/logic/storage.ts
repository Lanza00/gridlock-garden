/** The subset of the Web Storage API we use, so tests can pass an in-memory fake. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export const BEST_KEY = 'gridlock-garden:best';
export const MUTE_KEY = 'gridlock-garden:muted';

export function loadBest(store: KeyValueStore | undefined): number {
  try {
    const n = Number(store?.getItem(BEST_KEY));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

export function saveBest(store: KeyValueStore | undefined, best: number): void {
  try {
    store?.setItem(BEST_KEY, String(best));
  } catch {
    /* storage can be unavailable (e.g. private mode); the game still works */
  }
}

export function loadFlag(store: KeyValueStore | undefined, key: string): boolean {
  try {
    return store?.getItem(key) === '1';
  } catch {
    return false;
  }
}

export function saveFlag(store: KeyValueStore | undefined, key: string, value: boolean): void {
  try {
    store?.setItem(key, value ? '1' : '0');
  } catch {
    /* ignore */
  }
}

export function safeLocalStorage(): KeyValueStore | undefined {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : undefined;
  } catch {
    return undefined;
  }
}
