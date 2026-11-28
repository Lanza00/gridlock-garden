import { describe, expect, it } from 'vitest';
import {
  canPlace,
  canPlaceAnywhere,
  cellsInLines,
  clearLines,
  createBoard,
  findFullLines,
  isEmpty,
  placeShape,
} from './board';
import { boardFrom, shape } from './testUtils';

describe('canPlace', () => {
  it('accepts a shape on an empty board', () => {
    expect(canPlace(createBoard(), shape('square2'), 0, 0)).toBe(true);
    expect(canPlace(createBoard(), shape('square2'), 6, 6)).toBe(true);
  });

  it('rejects shapes that go off the edge', () => {
    expect(canPlace(createBoard(), shape('square2'), 7, 0)).toBe(false);
    expect(canPlace(createBoard(), shape('line5'), 0, 4)).toBe(false);
    expect(canPlace(createBoard(), shape('dot'), -1, 0)).toBe(false);
  });

  it('rejects overlap with filled cells', () => {
    const b = createBoard();
    b[1][1] = 1;
    expect(canPlace(b, shape('square2'), 0, 0)).toBe(false);
    expect(canPlace(b, shape('square2'), 2, 2)).toBe(true);
  });

  it('lets L shapes wrap around filled cells', () => {
    const b = createBoard();
    b[0][1] = 1;
    // corner-0 is [[0,0],[1,0],[1,1]]: leaves [0,1] free
    expect(canPlace(b, shape('corner', 0), 0, 0)).toBe(true);
  });
});

describe('placeShape', () => {
  it('fills cells with colour + 1 and does not mutate the input', () => {
    const b = createBoard();
    const next = placeShape(b, shape('line3'), 2, 3, 4);
    expect(next[2].slice(3, 6)).toEqual([5, 5, 5]);
    expect(isEmpty(b)).toBe(true);
  });

  it('throws on an illegal placement', () => {
    expect(() => placeShape(createBoard(), shape('line5'), 0, 5, 0)).toThrow();
  });
});

describe('line detection and clearing', () => {
  it('finds full rows and columns', () => {
    const b = boardFrom([
      'XXXXXXXX',
      'X.......',
      'X.......',
      'X.......',
      'X.......',
      'X.......',
      'X.......',
      'X.......',
    ]);
    expect(findFullLines(b)).toEqual({ rows: [0], cols: [0] });
  });

  it('returns nothing when no line is full', () => {
    const b = boardFrom([...Array(7).fill('XXXXXXX.'), '........']);
    expect(findFullLines(b)).toEqual({ rows: [], cols: [] });
  });

  it('counts the shared cell of a row and column only once', () => {
    const cells = cellsInLines({ rows: [0], cols: [0] }, 8);
    expect(cells).toHaveLength(15);
  });

  it('clears rows and columns simultaneously', () => {
    const b = boardFrom([
      'XXXXXXXX',
      'XX......',
      'XX......',
      'XX......',
      'XX......',
      'XX......',
      'XX......',
      'XX......',
    ]);
    const lines = findFullLines(b);
    expect(lines).toEqual({ rows: [0], cols: [0, 1] });
    expect(isEmpty(clearLines(b, lines))).toBe(true);
  });

  it('only clears the full lines, leaving other cells', () => {
    const b = boardFrom([
      'XXXXXXXX',
      'X.X.....',
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
    ]);
    const next = clearLines(b, findFullLines(b));
    expect(next[0].every((v) => v === 0)).toBe(true);
    expect(next[1][0]).toBe(1);
    expect(next[1][2]).toBe(1);
  });
});

describe('canPlaceAnywhere', () => {
  it('detects when a shape cannot fit', () => {
    // Checkerboard: no two adjacent free cells
    const b = boardFrom(Array.from({ length: 8 }, (_, r) => (r % 2 ? 'X.X.X.X.' : '.X.X.X.X')));
    expect(canPlaceAnywhere(b, shape('dot'))).toBe(true);
    expect(canPlaceAnywhere(b, shape('line2'))).toBe(false);
  });

  it('finds the single spot left for a big square', () => {
    const b = boardFrom([
      'XXXXXXXX',
      'XXXXXXXX',
      'XXXXXXXX',
      'XXXXXXXX',
      'XXXXXXXX',
      'XXXXX...',
      'XXXXX...',
      'XXXXX...',
    ]);
    expect(canPlaceAnywhere(b, shape('square3'))).toBe(true);
    b[7][7] = 1;
    expect(canPlaceAnywhere(b, shape('square3'))).toBe(false);
  });
});
