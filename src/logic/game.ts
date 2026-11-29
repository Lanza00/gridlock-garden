import {
  canPlace,
  canPlaceAnywhere,
  cloneBoard,
  cellsInLines,
  clearLines,
  createBoard,
  findFullLines,
  isEmpty,
  placeShape,
  type Board,
  type Lines,
} from './board';
import { dealPieces } from './dealer';
import { ALL_SHAPES, type Cell, type Piece } from './pieces';
import type { Rng } from './rng';
import { COMBO_WINDOW, scoreMove, type MoveScore } from './scoring';
import type { GameSummary } from './stats';

export const TRAY_SIZE = 3;
/** Rescue moves allowed per game. */
export const UNDOS_PER_GAME = 1;

export interface Hint {
  trayIndex: number;
  row: number;
  col: number;
  /** How many rows + columns this move would clear. */
  lines: number;
}

export interface Snapshot {
  board: Board;
  tray: (Piece | null)[];
  score: number;
  best: number;
  streak: number;
  movesSinceClear: number;
  moves: number;
  counters: Counters;
}

/** Per-game numbers that feed the stats screen. */
export interface Counters {
  lines: number;
  bestCombo: number;
  biggestClear: number;
  /** Moves that left the board completely empty. */
  gardensCleared: number;
}

let nextGameId = 1;

/** Plain-data copy of a game in progress. */
export interface GameState {
  id: string;
  board: Board;
  tray: (Piece | null)[];
  score: number;
  streak: number;
  movesSinceClear: number;
  moves: number;
  over: boolean;
  undosLeft: number;
  counters: Counters;
  snapshot: Snapshot | null;
}

export interface PlaceResult {
  /** Board cells the piece now occupies (before any clear). */
  placedCells: Cell[];
  /** Rows and columns that were completed and cleared. */
  lines: Lines;
  /** Cells removed by the clear (row/column overlaps counted once). */
  clearedCells: Cell[];
  score: MoveScore;
  /** Combo after this move. It survives up to COMBO_WINDOW - 1 placements in a row that clear nothing. */
  streak: number;
  /** Placements left to clear a line before the combo breaks (0 when there is no combo). */
  comboMovesLeft: number;
  boardCleared: boolean;
  /** True when this move used the last tray piece and a new tray was dealt. */
  refilled: boolean;
  gameOver: boolean;
  newBest: boolean;
}

export interface GameOptions {
  rng?: Rng;
  best?: number;
}

/**
 * Pure game state for Gridlock Garden. No rendering and no timers: the Phaser
 * scene drives it and animates whatever each move returns.
 */
export class Game {
  board: Board = createBoard();
  tray: (Piece | null)[] = [];
  score = 0;
  best: number;
  /** Current combo: clears made without COMBO_WINDOW misses in a row. */
  streak = 0;
  /** Placements since the last clear; the combo breaks when this reaches COMBO_WINDOW. */
  movesSinceClear = 0;
  over = false;
  moves = 0;
  undosLeft = UNDOS_PER_GAME;
  /** Unique per game, so stats can tell a rescued (undone) game from a new one. */
  id = '';
  private counters: Counters = { lines: 0, bestCombo: 0, biggestClear: 0, gardensCleared: 0 };
  private snapshot: Snapshot | null = null;
  private readonly rng: Rng;

  constructor(options: GameOptions = {}) {
    this.rng = options.rng ?? Math.random;
    this.best = options.best ?? 0;
    this.reset();
  }

  reset(): void {
    this.board = createBoard();
    this.score = 0;
    this.streak = 0;
    this.movesSinceClear = 0;
    this.moves = 0;
    // Time + counter + random: unique across players too, since the leaderboard rejects repeated ids.
    this.id = `${Date.now().toString(36)}-${nextGameId++}-${Math.random().toString(36).slice(2, 8)}`;
    this.counters = { lines: 0, bestCombo: 0, biggestClear: 0, gardensCleared: 0 };
    this.undosLeft = UNDOS_PER_GAME;
    this.snapshot = null;
    this.dealTray();
  }

  dealTray(): void {
    // One piece always fits, and about half the time one can clear a line (see logic/dealer.ts).
    this.tray = dealPieces(this.board, this.rng, ALL_SHAPES, TRAY_SIZE);
    this.over = !this.hasAnyMove();
  }

  canPlace(trayIndex: number, row: number, col: number): boolean {
    const piece = this.tray[trayIndex];
    return !this.over && !!piece && canPlace(this.board, piece.shape, row, col);
  }

  /** Lines that would be completed if the piece were dropped here (used for highlight previews). */
  previewLines(trayIndex: number, row: number, col: number): Lines {
    if (!this.canPlace(trayIndex, row, col)) return { rows: [], cols: [] };
    const piece = this.tray[trayIndex]!;
    return findFullLines(placeShape(this.board, piece.shape, row, col, piece.color));
  }

  /** Whether a tray piece fits anywhere on the board right now. */
  pieceFits(trayIndex: number): boolean {
    const piece = this.tray[trayIndex];
    return !!piece && canPlaceAnywhere(this.board, piece.shape);
  }

  hasAnyMove(): boolean {
    return this.tray.some((_, i) => this.pieceFits(i));
  }

  /** Attempts a move. Returns null and changes nothing if it is not legal. */
  place(trayIndex: number, row: number, col: number): PlaceResult | null {
    if (!this.canPlace(trayIndex, row, col)) return null;
    const piece = this.tray[trayIndex]!;
    this.snapshot = {
      board: cloneBoard(this.board),
      tray: this.tray.slice(),
      score: this.score,
      best: this.best,
      streak: this.streak,
      movesSinceClear: this.movesSinceClear,
      moves: this.moves,
      counters: { ...this.counters },
    };

    const placed = placeShape(this.board, piece.shape, row, col, piece.color);
    const lines = findFullLines(placed);
    const lineCount = lines.rows.length + lines.cols.length;
    const clearedCells = cellsInLines(lines, placed.length);
    this.board = lineCount > 0 ? clearLines(placed, lines) : placed;

    if (lineCount > 0) {
      this.streak++;
      this.movesSinceClear = 0;
    } else if (++this.movesSinceClear >= COMBO_WINDOW) {
      this.streak = 0;
    }
    const boardCleared = lineCount > 0 && isEmpty(this.board);
    const score = scoreMove(piece.shape.cells.length, lineCount, this.streak, boardCleared);
    if (boardCleared) this.counters.gardensCleared++;
    this.score += score.total;
    this.moves++;
    this.counters.lines += lineCount;
    this.counters.bestCombo = Math.max(this.counters.bestCombo, this.streak);
    this.counters.biggestClear = Math.max(this.counters.biggestClear, lineCount);

    const newBest = this.score > this.best;
    if (newBest) this.best = this.score;

    this.tray[trayIndex] = null;
    const refilled = this.tray.every((p) => p === null);
    if (refilled) this.dealTray();
    this.over = !this.hasAnyMove();

    return {
      placedCells: piece.shape.cells.map(([dr, dc]) => [row + dr, col + dc] as const),
      lines,
      clearedCells,
      score,
      streak: this.streak,
      comboMovesLeft: this.comboMovesLeft(),
      boardCleared,
      refilled,
      gameOver: this.over,
      newBest,
    };
  }

  /** Placements left to clear a line before the combo breaks (0 when there is no combo). */
  comboMovesLeft(): number {
    return this.streak > 0 ? COMBO_WINDOW - this.movesSinceClear : 0;
  }

  /** True when an undo is left and there is a move to take back (works after game over too). */
  canUndo(): boolean {
    return this.undosLeft > 0 && this.snapshot !== null;
  }

  /** Restores the board, tray, score and streak from before the last placement. */
  undo(): boolean {
    if (!this.canUndo()) return false;
    const snap = this.snapshot!;
    this.board = cloneBoard(snap.board);
    this.tray = snap.tray.slice();
    this.score = snap.score;
    this.best = snap.best;
    this.streak = snap.streak;
    this.movesSinceClear = snap.movesSinceClear;
    this.moves = snap.moves;
    this.counters = { ...snap.counters };
    this.undosLeft--;
    this.snapshot = null;
    this.over = !this.hasAnyMove();
    return true;
  }

  /** Everything needed to rebuild this game later (see logic/save.ts). */
  toState(): GameState {
    return {
      id: this.id,
      board: cloneBoard(this.board),
      tray: this.tray.slice(),
      score: this.score,
      streak: this.streak,
      movesSinceClear: this.movesSinceClear,
      moves: this.moves,
      over: this.over,
      undosLeft: this.undosLeft,
      counters: { ...this.counters },
      snapshot: this.snapshot
        ? { ...this.snapshot, board: cloneBoard(this.snapshot.board), tray: this.snapshot.tray.slice(), counters: { ...this.snapshot.counters } }
        : null,
    };
  }

  /** Rebuilds a game from `toState()` output. The best score comes from options, not the save. */
  static fromState(state: GameState, options: GameOptions = {}): Game {
    const game = new Game(options);
    game.id = state.id;
    game.board = cloneBoard(state.board);
    game.tray = state.tray.slice();
    game.score = state.score;
    game.best = Math.max(game.best, state.score);
    game.streak = state.streak;
    game.movesSinceClear = state.movesSinceClear;
    game.moves = state.moves;
    game.undosLeft = state.undosLeft;
    game.counters = { ...state.counters };
    game.snapshot = state.snapshot;
    game.over = !game.hasAnyMove();
    return game;
  }

  /** Totals for this game so far, for the stats screen. */
  summary(): GameSummary {
    return {
      id: this.id,
      score: this.score,
      lines: this.counters.lines,
      pieces: this.moves,
      bestCombo: this.counters.bestCombo,
      biggestClear: this.counters.biggestClear,
      gardensCleared: this.counters.gardensCleared,
    };
  }

  /**
   * Suggests a legal move: the one that clears the most lines, preferring spots
   * nearer the edges and corners so the middle of the board stays open.
   */
  findHint(): Hint | null {
    if (this.over) return null;
    const size = this.board.length;
    let best: (Hint & { rank: number }) | null = null;
    for (let trayIndex = 0; trayIndex < this.tray.length; trayIndex++) {
      const piece = this.tray[trayIndex];
      if (!piece) continue;
      for (let row = 0; row <= size - piece.shape.height; row++) {
        for (let col = 0; col <= size - piece.shape.width; col++) {
          if (!canPlace(this.board, piece.shape, row, col)) continue;
          const l = this.previewLines(trayIndex, row, col);
          const lines = l.rows.length + l.cols.length;
          const centerR = row + piece.shape.height / 2;
          const centerC = col + piece.shape.width / 2;
          const edgeness = Math.abs(centerR - size / 2) + Math.abs(centerC - size / 2);
          const rank = lines * 100 + piece.shape.cells.length * 2 + edgeness;
          if (!best || rank > best.rank) best = { trayIndex, row, col, lines, rank };
        }
      }
    }
    if (!best) return null;
    const { trayIndex, row, col, lines } = best;
    return { trayIndex, row, col, lines };
  }
}
