import { describe, expect, it } from 'vitest';
import { ALL_SHAPES, COLOR_COUNT, FAMILIES, mirror, normalize, randomPiece, rotate, variants } from './pieces';
import { seededRng } from './rng';

describe('shape helpers', () => {
  it('normalizes cells to the top-left and sorts them', () => {
    expect(normalize([[3, 4], [2, 5]])).toEqual([[0, 1], [1, 0]]);
  });

  it('rotates four times back to the original', () => {
    const L = normalize([[0, 0], [1, 0], [2, 0], [2, 1]]);
    expect(rotate(rotate(rotate(rotate(L))))).toEqual(L);
  });

  it('mirrors horizontally', () => {
    expect(mirror([[0, 0], [1, 0], [1, 1]])).toEqual([[0, 1], [1, 0], [1, 1]]);
  });

  it('dedupes symmetric rotations', () => {
    expect(variants([[0, 0], [0, 1], [1, 0], [1, 1]])).toHaveLength(1);
    expect(variants([[0, 0], [0, 1], [0, 2]])).toHaveLength(2);
    expect(variants([[0, 0], [1, 0], [2, 0], [2, 1]], true)).toHaveLength(8);
  });
});

describe('shape catalogue', () => {
  it('has around 20+ distinct shapes with unique ids', () => {
    expect(ALL_SHAPES.length).toBeGreaterThanOrEqual(20);
    expect(new Set(ALL_SHAPES.map((s) => s.id)).size).toBe(ALL_SHAPES.length);
  });

  it('has no duplicate shapes across families', () => {
    const keys = ALL_SHAPES.map((s) => JSON.stringify(s.cells));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('records correct width and height and fits on the board', () => {
    for (const s of ALL_SHAPES) {
      expect(s.width).toBe(Math.max(...s.cells.map(([, c]) => c)) + 1);
      expect(s.height).toBe(Math.max(...s.cells.map(([r]) => r)) + 1);
      expect(s.width).toBeLessThanOrEqual(5);
      expect(s.height).toBeLessThanOrEqual(5);
    }
  });

  it('gives every family a positive weight', () => {
    for (const f of FAMILIES) expect(f.weight).toBeGreaterThan(0);
  });
});

describe('randomPiece', () => {
  it('is deterministic for a seed and stays within the palette', () => {
    const a = seededRng(42);
    const b = seededRng(42);
    for (let i = 0; i < 50; i++) {
      const pa = randomPiece(a);
      const pb = randomPiece(b);
      expect(pa).toEqual(pb);
      expect(pa.color).toBeGreaterThanOrEqual(0);
      expect(pa.color).toBeLessThan(COLOR_COUNT);
    }
  });

  it('deals every family eventually', () => {
    const rng = seededRng(7);
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) seen.add(randomPiece(rng).shape.id.split('-')[0]);
    expect(seen.size).toBe(FAMILIES.length);
  });
});
