/** Points for lines cleared in one move, growing with the count: 1 → 10, 2 → 30, 3 → 60, 4 → 100... */
export function lineBonus(lines: number): number {
  return (10 * lines * (lines + 1)) / 2;
}

/** Streak 1 = x1, 2 = x1.5, 3 = x2, ... for consecutive placements that each clear at least one line. */
export function comboMultiplier(streak: number): number {
  return streak <= 1 ? 1 : 1 + 0.5 * (streak - 1);
}

/** Extra points for wiping the whole board. */
export const BOARD_CLEAR_BONUS = 100;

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
