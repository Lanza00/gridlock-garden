/** Points for lines cleared in one move, growing with the count: 1 → 10, 2 → 30, 3 → 60, 4 → 100... */
export function lineBonus(lines: number): number {
  return (10 * lines * (lines + 1)) / 2;
}

/**
 * How many placements in a row may clear nothing before a combo breaks.
 * Each clear inside the window adds 1 to the combo; the 6th miss in a row resets it.
 */
export const COMBO_WINDOW = 6;

/** The combo multiplier never goes above this (reached at combo 37). */
export const MAX_COMBO_MULTIPLIER = 10;

/** Combo 1 = x1, 2 = x1.25, 3 = x1.5, 5 = x2, 9 = x3 ... up to x10 at combo 37. Applies to line points only. */
export function comboMultiplier(streak: number): number {
  return streak <= 1 ? 1 : Math.min(MAX_COMBO_MULTIPLIER, 1 + 0.25 * (streak - 1));
}

/** Extra points for wiping the whole board ("Garden cleared!"). */
export const BOARD_CLEAR_BONUS = 300;

export interface MoveScore {
  /** One point per cell placed. */
  placement: number;
  /** Line bonus after the combo multiplier, plus any board-clear bonus. */
  lines: number;
  total: number;
}

export function scoreMove(
  cellsPlaced: number,
  linesCleared: number,
  streak: number,
  boardCleared = false,
): MoveScore {
  const lines = linesCleared > 0 ? Math.round(lineBonus(linesCleared) * comboMultiplier(streak)) : 0;
  const bonus = boardCleared && linesCleared > 0 ? BOARD_CLEAR_BONUS : 0;
  return { placement: cellsPlaced, lines: lines + bonus, total: cellsPlaced + lines + bonus };
}
