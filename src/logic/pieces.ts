import { randInt, type Rng } from './rng';

/** A cell offset as [row, col], relative to the piece's top-left corner. */
export type Cell = readonly [number, number];

export interface Shape {
  /** Stable identifier, e.g. "L-1". */
  id: string;
  cells: readonly Cell[];
  width: number;
  height: number;
}

export interface Piece {
  shape: Shape;
  /** Index into the colour palette. */
  color: number;
}

export const COLOR_COUNT = 6;

/** Shift cells so the minimum row and column are both 0, sorted for stable comparison. */
export function normalize(cells: readonly Cell[]): Cell[] {
  const minR = Math.min(...cells.map(([r]) => r));
  const minC = Math.min(...cells.map(([, c]) => c));
  return cells
    .map(([r, c]) => [r - minR, c - minC] as const)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** Rotate 90 degrees clockwise. */
export function rotate(cells: readonly Cell[]): Cell[] {
  return normalize(cells.map(([r, c]) => [c, -r] as const));
}

export function mirror(cells: readonly Cell[]): Cell[] {
  return normalize(cells.map(([r, c]) => [r, -c] as const));
}

function makeShape(id: string, cells: readonly Cell[]): Shape {
  const n = normalize(cells);
  return {
    id,
    cells: n,
    width: Math.max(...n.map(([, c]) => c)) + 1,
    height: Math.max(...n.map(([r]) => r)) + 1,
  };
}

const keyOf = (cells: readonly Cell[]) => cells.map(([r, c]) => `${r},${c}`).join(';');

/** All unique rotations (and optionally mirror images) of a set of cells. */
export function variants(cells: readonly Cell[], withMirror = false): Cell[][] {
  const seen = new Map<string, Cell[]>();
  const bases = withMirror ? [normalize(cells), mirror(cells)] : [normalize(cells)];
  for (const base of bases) {
    let cur = base;
    for (let i = 0; i < 4; i++) {
      seen.set(keyOf(cur), cur);
      cur = rotate(cur);
    }
  }
  return [...seen.values()];
}

export interface ShapeFamily {
  name: string;
  /** Relative chance of this family being dealt. Big pieces are rarer. */
  weight: number;
  shapes: Shape[];
}

function family(name: string, weight: number, cells: Cell[], withMirror = false): ShapeFamily {
  return {
    name,
    weight,
    shapes: variants(cells, withMirror).map((v, i) => makeShape(`${name}-${i}`, v)),
  };
}

export const FAMILIES: readonly ShapeFamily[] = [
  family('dot', 2, [[0, 0]]),
  family('line2', 3, [[0, 0], [0, 1]]),
  family('line3', 3, [[0, 0], [0, 1], [0, 2]]),
  family('line4', 2, [[0, 0], [0, 1], [0, 2], [0, 3]]),
  family('line5', 1, [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]]),
  family('square2', 3, [[0, 0], [0, 1], [1, 0], [1, 1]]),
  family('square3', 1, [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]]),
  family('corner', 3, [[0, 0], [1, 0], [1, 1]]),
  family('bigCorner', 1, [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]]),
  family('L', 2, [[0, 0], [1, 0], [2, 0], [2, 1]], true),
  family('T', 2, [[0, 0], [0, 1], [0, 2], [1, 1]]),
  family('Z', 2, [[0, 0], [0, 1], [1, 1], [1, 2]], true),
  family('rect2x3', 1, [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]]),
];

export const ALL_SHAPES: readonly Shape[] = FAMILIES.flatMap((f) => f.shapes);

const TOTAL_WEIGHT = FAMILIES.reduce((sum, f) => sum + f.weight, 0);

export function randomShape(rng: Rng): Shape {
  let roll = rng() * TOTAL_WEIGHT;
  for (const f of FAMILIES) {
    roll -= f.weight;
    if (roll < 0) return f.shapes[randInt(rng, f.shapes.length)];
  }
  const last = FAMILIES[FAMILIES.length - 1];
  return last.shapes[randInt(rng, last.shapes.length)];
}

export function randomPiece(rng: Rng): Piece {
  return { shape: randomShape(rng), color: randInt(rng, COLOR_COUNT) };
}
