import type { Cell, Shape } from './pieces';

export const BOARD_SIZE = 8;

/** 0 = empty, otherwise (colour index + 1). Rows first: board[row][col]. */
export type Board = number[][];

export interface Lines {
  rows: number[];
  cols: number[];
}

export function createBoard(size = BOARD_SIZE): Board {
  return Array.from({ length: size }, () => new Array<number>(size).fill(0));
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.slice());
}

export function canPlace(board: Board, shape: Shape, row: number, col: number): boolean {
  const size = board.length;
  return shape.cells.every(([dr, dc]) => {
    const r = row + dr;
    const c = col + dc;
    return r >= 0 && r < size && c >= 0 && c < size && board[r][c] === 0;
  });
}

/** Returns a new board with the shape placed. Throws if it does not fit. */
export function placeShape(board: Board, shape: Shape, row: number, col: number, color: number): Board {
  if (!canPlace(board, shape, row, col)) {
    throw new Error(`Shape ${shape.id} does not fit at (${row}, ${col})`);
  }
  const next = cloneBoard(board);
  for (const [dr, dc] of shape.cells) next[row + dr][col + dc] = color + 1;
  return next;
}

export function findFullLines(board: Board): Lines {
  const size = board.length;
  const rows: number[] = [];
  const cols: number[] = [];
  for (let i = 0; i < size; i++) {
    if (board[i].every((v) => v !== 0)) rows.push(i);
    if (board.every((row) => row[i] !== 0)) cols.push(i);
  }
  return { rows, cols };
}

/** All distinct cells covered by the given rows and columns. */
export function cellsInLines(lines: Lines, size = BOARD_SIZE): Cell[] {
  const set = new Set<number>();
  for (const r of lines.rows) for (let c = 0; c < size; c++) set.add(r * size + c);
  for (const c of lines.cols) for (let r = 0; r < size; r++) set.add(r * size + c);
  return [...set].sort((a, b) => a - b).map((i) => [Math.floor(i / size), i % size] as const);
}

/** Clears rows and columns at the same time, so a cell on a full row and a full column is cleared once. */
export function clearLines(board: Board, lines: Lines): Board {
  const next = cloneBoard(board);
  for (const [r, c] of cellsInLines(lines, board.length)) next[r][c] = 0;
  return next;
}

export function canPlaceAnywhere(board: Board, shape: Shape): boolean {
  const size = board.length;
  for (let r = 0; r <= size - shape.height; r++) {
    for (let c = 0; c <= size - shape.width; c++) {
      if (canPlace(board, shape, r, c)) return true;
    }
  }
  return false;
}

export function isEmpty(board: Board): boolean {
  return board.every((row) => row.every((v) => v === 0));
}
