import { describe, expect, it } from 'vitest';
import { Game, TRAY_SIZE } from './game';
import { seededRng } from './rng';
import { BEST_KEY, loadBest, saveBest, type KeyValueStore } from './storage';
import { boardFrom, piece } from './testUtils';

function freshGame() {
  return new Game({ rng: seededRng(1) });
}

describe('Game', () => {
  it('starts with an empty board and a full tray', () => {
    const g = freshGame();
    expect(g.score).toBe(0);
    expect(g.tray).toHaveLength(TRAY_SIZE);
    expect(g.tray.every((p) => p !== null)).toBe(true);
    expect(g.over).toBe(false);
  });

  it('rejects illegal moves without changing state', () => {
    const g = freshGame();
    g.tray = [piece('line5'), piece('dot'), piece('dot')];
    expect(g.place(0, 0, 4)).toBeNull();
    expect(g.score).toBe(0);
    expect(g.tray[0]).not.toBeNull();
  });

  it('places a piece, scores its cells and empties the tray slot', () => {
    const g = freshGame();
    g.tray = [piece('square2'), piece('dot'), piece('dot')];
    const res = g.place(0, 3, 3)!;
    expect(res.placedCells).toEqual([[3, 3], [3, 4], [4, 3], [4, 4]]);
    expect(res.score.total).toBe(4);
    expect(g.score).toBe(4);
    expect(g.tray[0]).toBeNull();
    expect(g.place(0, 0, 0)).toBeNull();
  });

  it('clears a completed row and column at the same time', () => {
    const g = freshGame();
    g.board = boardFrom([
      'XXXXXXX.',
      '.......X',
      '.......X',
      '.......X',
      '.......X',
      '.......X',
      '.......X',
      '.......X',
    ]);
    g.tray = [piece('dot'), piece('dot'), piece('dot')];
    const res = g.place(0, 0, 7)!;
    expect(res.lines).toEqual({ rows: [0], cols: [7] });
    expect(res.clearedCells).toHaveLength(15);
    expect(g.board.flat().every((v) => v === 0)).toBe(true);
    expect(res.boardCleared).toBe(true);
    // 1 cell + 30 for two lines + 300 garden-clear bonus
    expect(res.score.total).toBe(331);
    expect(g.summary().gardensCleared).toBe(1);
  });

  it('builds a combo on back-to-back clears', () => {
    const g = freshGame();
    g.board = boardFrom([
      'XXXXXXX.',
      'XXXXXXX.',
      '........',
      '........',
      '........',
      '........',
      '........',
      '.X......',
    ]);
    g.tray = [piece('dot'), piece('dot'), piece('dot')];
    expect(g.place(0, 0, 7)!.streak).toBe(1);
    const second = g.place(1, 1, 7)!;
    expect(second.streak).toBe(2);
    // 1 cell + 10 line points x1.25 (combo 2), rounded
    expect(second.score.total).toBe(1 + 13);
    expect(second.comboMovesLeft).toBe(6);
  });

  it('keeps the combo through up to 5 moves without a clear, and breaks it on the 6th', () => {
    const g = freshGame();
    g.board = boardFrom(['XXXXXXX.', ...Array(7).fill('........')]);
    g.tray = [piece('dot'), piece('dot'), piece('dot')];
    g.place(0, 0, 7); // clear -> combo 1
    expect(g.streak).toBe(1);

    // Five dots that clear nothing: the combo survives, counting down.
    const spots = [[3, 0], [3, 2], [3, 4], [5, 0], [5, 2]];
    spots.forEach(([r, c], i) => {
      g.tray = [piece('dot'), piece('dot'), piece('dot')];
      const res = g.place(0, r, c)!;
      expect(res.streak).toBe(1);
      expect(res.comboMovesLeft).toBe(5 - i);
    });

    // The 6th miss in a row breaks it.
    g.tray = [piece('dot'), piece('dot'), piece('dot')];
    const broken = g.place(0, 5, 4)!;
    expect(broken.streak).toBe(0);
    expect(broken.comboMovesLeft).toBe(0);
  });

  it('a clear inside the window grows the combo and refills the window', () => {
    const g = freshGame();
    g.board = boardFrom(['XXXXXXX.', 'XXXXXXX.', ...Array(6).fill('........')]);
    g.tray = [piece('dot'), piece('dot'), piece('dot')];
    g.place(0, 0, 7); // combo 1
    g.place(1, 4, 4); // miss, 5 left
    g.place(2, 6, 6); // miss, 4 left
    g.tray = [piece('dot'), piece('dot'), piece('dot')];
    const res = g.place(0, 1, 7)!; // clear row 1
    expect(res.streak).toBe(2);
    expect(res.comboMovesLeft).toBe(6);
    expect(g.summary().bestCombo).toBe(2);
  });

  it('deals a new tray once all three pieces are used', () => {
    const g = freshGame();
    g.tray = [piece('dot'), piece('dot'), piece('dot')];
    expect(g.place(0, 0, 0)!.refilled).toBe(false);
    expect(g.place(1, 0, 2)!.refilled).toBe(false);
    const last = g.place(2, 0, 4)!;
    expect(last.refilled).toBe(true);
    expect(g.tray.every((p) => p !== null)).toBe(true);
  });

  it('ends the game when no remaining piece fits', () => {
    const g = freshGame();
    // Board with only scattered single holes plus one spot for the dot we place.
    g.board = boardFrom(Array.from({ length: 8 }, (_, r) => (r % 2 ? 'X.X.X.X.' : '.X.X.X.X')));
    g.tray = [piece('dot'), piece('square2'), null];
    expect(g.over).toBe(false);
    const res = g.place(0, 0, 0)!;
    expect(res.gameOver).toBe(true);
    expect(g.over).toBe(true);
    expect(g.place(1, 0, 0)).toBeNull();
  });

  it('tracks the best score', () => {
    const g = new Game({ rng: seededRng(3), best: 2 });
    g.tray = [piece('square2'), piece('dot'), piece('dot')];
    expect(g.place(0, 0, 0)!.newBest).toBe(true);
    expect(g.best).toBe(4);
    g.reset();
    expect(g.score).toBe(0);
    expect(g.best).toBe(4);
  });

  it('previews lines without changing the board', () => {
    const g = freshGame();
    g.board = boardFrom(['XXXXXXX.', ...Array(7).fill('........')]);
    g.tray = [piece('dot'), piece('dot'), piece('dot')];
    expect(g.previewLines(0, 0, 7)).toEqual({ rows: [0], cols: [] });
    expect(g.board[0][7]).toBe(0);
    expect(g.previewLines(0, 0, 0)).toEqual({ rows: [], cols: [] });
  });

  it('plays a full random game to completion without errors', () => {
    const rng = seededRng(99);
    const g = new Game({ rng });
    let guard = 0;
    while (!g.over && guard++ < 5000) {
      let moved = false;
      for (let i = 0; i < TRAY_SIZE && !moved; i++) {
        for (let r = 0; r < 8 && !moved; r++) {
          for (let c = 0; c < 8 && !moved; c++) {
            if (g.place(i, r, c)) moved = true;
          }
        }
      }
      expect(moved).toBe(true);
    }
    expect(g.over).toBe(true);
    expect(g.score).toBeGreaterThan(0);
  });
});

describe('best score storage', () => {
  function memoryStore(): KeyValueStore & { data: Record<string, string> } {
    const data: Record<string, string> = {};
    return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
  }

  it('round-trips the best score', () => {
    const s = memoryStore();
    expect(loadBest(s)).toBe(0);
    saveBest(s, 321);
    expect(s.data[BEST_KEY]).toBe('321');
    expect(loadBest(s)).toBe(321);
  });

  it('ignores garbage and missing storage', () => {
    const s = memoryStore();
    s.data[BEST_KEY] = 'banana';
    expect(loadBest(s)).toBe(0);
    expect(loadBest(undefined)).toBe(0);
    expect(() => saveBest(undefined, 5)).not.toThrow();
  });
});

describe('undo', () => {
  it('restores board, tray, score and streak from before the last move', () => {
    const g = freshGame();
    g.board = boardFrom(['XXXXXXX.', ...Array(7).fill('........')]);
    g.tray = [piece('dot'), piece('square2'), piece('line3')];
    const boardBefore = g.board.map((r) => r.slice());
    const trayBefore = g.tray.slice();

    g.place(0, 0, 7); // clears row 0
    expect(g.score).toBeGreaterThan(0);
    expect(g.streak).toBe(1);

    expect(g.canUndo()).toBe(true);
    expect(g.undo()).toBe(true);
    expect(g.board).toEqual(boardBefore);
    expect(g.tray).toEqual(trayBefore);
    expect(g.score).toBe(0);
    expect(g.streak).toBe(0);
    expect(g.moves).toBe(0);
  });

  it('allows only one undo per game, and resets it on a new game', () => {
    const g = freshGame();
    g.tray = [piece('dot'), piece('dot'), piece('dot')];
    expect(g.canUndo()).toBe(false); // nothing to undo yet
    g.place(0, 0, 0);
    expect(g.undo()).toBe(true);
    g.place(0, 0, 0);
    expect(g.canUndo()).toBe(false);
    expect(g.undo()).toBe(false);
    g.reset();
    expect(g.undosLeft).toBe(1);
  });

  it('rescues a game that just ended', () => {
    const g = freshGame();
    g.board = boardFrom(Array.from({ length: 8 }, (_, r) => (r % 2 ? 'X.X.X.X.' : '.X.X.X.X')));
    g.tray = [piece('dot'), piece('square2'), null];
    g.place(0, 0, 0);
    expect(g.over).toBe(true);
    expect(g.undo()).toBe(true);
    expect(g.over).toBe(false);
    expect(g.tray[0]).not.toBeNull();
  });

  it('undoes a refill back to the previous tray', () => {
    const g = freshGame();
    g.tray = [null, null, piece('dot')];
    const res = g.place(2, 4, 4)!;
    expect(res.refilled).toBe(true);
    g.undo();
    expect(g.tray[0]).toBeNull();
    expect(g.tray[1]).toBeNull();
    expect(g.tray[2]?.shape.id).toBe('dot-0');
  });

  it('rolls the best score back with the move', () => {
    const g = new Game({ rng: seededRng(5), best: 3 });
    g.tray = [piece('square2'), piece('dot'), piece('dot')];
    g.place(0, 0, 0);
    expect(g.best).toBe(4);
    g.undo();
    expect(g.best).toBe(3);
  });
});

describe('findHint', () => {
  it('returns a legal move', () => {
    const g = freshGame();
    const hint = g.findHint()!;
    expect(hint).not.toBeNull();
    expect(g.canPlace(hint.trayIndex, hint.row, hint.col)).toBe(true);
  });

  it('prefers the move that clears the most lines', () => {
    const g = freshGame();
    g.board = boardFrom(['XXXXXXX.', ...Array(7).fill('........')]);
    g.tray = [piece('square2'), piece('dot'), null];
    expect(g.findHint()).toEqual({ trayIndex: 1, row: 0, col: 7, lines: 1 });
  });

  it('returns null when nothing fits', () => {
    const g = freshGame();
    g.board = boardFrom(Array(8).fill('XXXXXXXX'));
    g.tray = [piece('dot'), null, null];
    g.over = !g.hasAnyMove();
    expect(g.findHint()).toBeNull();
  });
});
