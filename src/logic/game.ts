import {
  canPlace,
  canPlaceAnywhere,
  cellsInLines,
  clearLines,
  createBoard,
  findFullLines,
  isEmpty,
  placeShape,
  type Board,
  type Lines,
} from './board';
import { randomPiece, type Cell, type Piece } from './pieces';
import type { Rng } from './rng';
import { scoreMove, type MoveScore } from './scoring';

export const TRAY_SIZE = 3;

export interface PlaceResult {
  /** Board cells the piece now occupies (before any clear). */
  placedCells: Cell[];
  /** Rows and columns that were completed and cleared. */
  lines: Lines;
  /** Cells removed by the clear (row/column overlaps counted once). */
  clearedCells: Cell[];
  score: MoveScore;
  /** Combo streak after this move (0 when nothing was cleared). */
  streak: number;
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
  streak = 0;
  over = false;
  moves = 0;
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
    this.moves = 0;
    this.dealTray();
  }

  dealTray(): void {
    this.tray = Array.from({ length: TRAY_SIZE }, () => randomPiece(this.rng));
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

    const placed = placeShape(this.board, piece.shape, row, col, piece.color);
    const lines = findFullLines(placed);
    const lineCount = lines.rows.length + lines.cols.length;
    const clearedCells = cellsInLines(lines, placed.length);
    this.board = lineCount > 0 ? clearLines(placed, lines) : placed;

    this.streak = lineCount > 0 ? this.streak + 1 : 0;
    const boardCleared = lineCount > 0 && isEmpty(this.board);
    const score = scoreMove(piece.shape.cells.length, lineCount, this.streak, boardCleared);
    this.score += score.total;
    this.moves++;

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
      boardCleared,
      refilled,
      gameOver: this.over,
      newBest,
    };
  }
}
