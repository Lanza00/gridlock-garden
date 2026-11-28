import { describe, expect, it } from 'vitest';
import { clearPattern, gameOverPattern, placePattern } from './haptics';

const total = (p: number[]) => p.reduce((a, b) => a + b, 0);

describe('haptic patterns', () => {
  it('uses a short tap for placement', () => {
    expect(placePattern()).toEqual([12]);
  });

  it('buzzes harder for clears than for placement', () => {
    expect(total(clearPattern(1, 1))).toBeGreaterThan(total(placePattern()));
  });

  it('adds a pulse per line, capped at four', () => {
    expect(clearPattern(1, 1)).toEqual([35]);
    expect(clearPattern(2, 1)).toEqual([35, 30, 35]);
    expect(clearPattern(9, 1).filter((_, i) => i % 2 === 0)).toHaveLength(4);
  });

  it('uses longer pulses during combos', () => {
    expect(clearPattern(1, 3)).toEqual([45]);
  });

  it('has a game over pattern', () => {
    expect(gameOverPattern().length).toBeGreaterThan(0);
  });
});
