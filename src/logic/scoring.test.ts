import { describe, expect, it } from 'vitest';
import { BOARD_CLEAR_BONUS, COMBO_WINDOW, comboMultiplier, lineBonus, MAX_COMBO_MULTIPLIER, scoreMove } from './scoring';

describe('scoring', () => {
  it('rewards multi-line clears more than single ones', () => {
    expect(lineBonus(1)).toBe(10);
    expect(lineBonus(2)).toBe(30);
    expect(lineBonus(3)).toBe(60);
  });

  it('grows the combo multiplier with the streak', () => {
    expect(comboMultiplier(0)).toBe(1);
    expect(comboMultiplier(1)).toBe(1);
    expect(comboMultiplier(2)).toBe(1.25);
    expect(comboMultiplier(5)).toBe(2);
    expect(comboMultiplier(9)).toBe(3);
  });

  it('caps the combo multiplier at x10, reached at combo 37', () => {
    expect(MAX_COMBO_MULTIPLIER).toBe(10);
    expect(comboMultiplier(36)).toBe(9.75);
    expect(comboMultiplier(37)).toBe(10);
    expect(comboMultiplier(100)).toBe(10);
  });

  it('gives combos a 6-move window', () => {
    expect(COMBO_WINDOW).toBe(6);
  });

  it('scores a plain placement as one point per cell', () => {
    expect(scoreMove(4, 0, 0)).toEqual({ placement: 4, lines: 0, total: 4 });
  });

  it('adds line bonus with combo multiplier', () => {
    // 2 lines = 30 points, combo 3 = x1.5 -> 45
    expect(scoreMove(3, 2, 3)).toEqual({ placement: 3, lines: 45, total: 48 });
  });

  it('gives +300 for clearing the whole garden', () => {
    expect(BOARD_CLEAR_BONUS).toBe(300);
  });

  it('adds the board-clear bonus only when lines were cleared', () => {
    expect(scoreMove(1, 1, 1, true).total).toBe(1 + 10 + BOARD_CLEAR_BONUS);
    expect(scoreMove(1, 0, 0, true).total).toBe(1);
  });
});
