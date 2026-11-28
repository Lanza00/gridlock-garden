import { describe, expect, it } from 'vitest';
import { BOARD_CLEAR_BONUS, comboMultiplier, lineBonus, scoreMove } from './scoring';

describe('scoring', () => {
  it('rewards multi-line clears more than single ones', () => {
    expect(lineBonus(1)).toBe(10);
    expect(lineBonus(2)).toBe(30);
    expect(lineBonus(3)).toBe(60);
  });

  it('grows the combo multiplier with the streak', () => {
    expect(comboMultiplier(0)).toBe(1);
    expect(comboMultiplier(1)).toBe(1);
    expect(comboMultiplier(2)).toBe(1.5);
    expect(comboMultiplier(4)).toBe(2.5);
  });

  it('scores a plain placement as one point per cell', () => {
    expect(scoreMove(4, 0, 0)).toEqual({ placement: 4, lines: 0, total: 4 });
  });

  it('adds line bonus with combo multiplier', () => {
    expect(scoreMove(3, 2, 2)).toEqual({ placement: 3, lines: 45, total: 48 });
  });

  it('adds the board-clear bonus only when lines were cleared', () => {
    expect(scoreMove(1, 1, 1, true).total).toBe(1 + 10 + BOARD_CLEAR_BONUS);
    expect(scoreMove(1, 0, 0, true).total).toBe(1);
  });
});
