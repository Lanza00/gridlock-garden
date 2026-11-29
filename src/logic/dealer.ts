import { canPlace, canPlaceAnywhere, findFullLines, placeShape, type Board } from './board';
import { COLOR_COUNT, FAMILIES, randomPiece, type Piece, type Shape } from './pieces';
import { randInt, type Rng } from './rng';

/**
 * Chance that a new set of pieces includes a "helper": a piece that can complete
 * at least one line on the current board (only when such a piece exists).
 * 0 = never, 1 = always. Tune this to make the game easier or harder.
 */
export const HELPER_CHANCE = 0.5;

/**
 * Once more than this share of the board is filled, every new set includes a
 * line-clearing piece (when one exists), so a crowded board is never hopeless.
 */
export const CROWDED_FILL = 0.5;

export interface DealOptions {
  helperChance?: number;
  crowdedFill?: number;
}

/** Share of the board's cells that are filled, from 0 to 1. */
export function fillRatio(board: Board): number {
  const cells = board.length * board.length;
  const filled = board.reduce((n, row) => n + row.filter((v) => v !== 0).length, 0);
  return cells === 0 ? 0 : filled / cells;
}

/** Each shape's chance of being dealt, so helper and rescue picks feel like normal deals. */
const SHAPE_WEIGHT = new Map<string, number>(
  FAMILIES.flatMap((f) => f.shapes.map((s) => [s.id, f.weight / f.shapes.length] as const)),
);

/** Whether some placement of this shape completes at least one row or column. */
export function canClearLine(board: Board, shape: Shape): boolean {
  const size = board.length;
  for (let r = 0; r <= size - shape.height; r++) {
    for (let c = 0; c <= size - shape.width; c++) {
      if (!canPlace(board, shape, r, c)) continue;
      const lines = findFullLines(placeShape(board, shape, r, c, 0));
      if (lines.rows.length + lines.cols.length > 0) return true;
    }
  }
  return false;
}

/** Picks one shape from a list using the normal dealing weights. */
export function pickWeighted(shapes: readonly Shape[], rng: Rng): Shape {
  const total = shapes.reduce((sum, s) => sum + (SHAPE_WEIGHT.get(s.id) ?? 1), 0);
  let roll = rng() * total;
  for (const s of shapes) {
    roll -= SHAPE_WEIGHT.get(s.id) ?? 1;
    if (roll < 0) return s;
  }
  return shapes[shapes.length - 1];
}

/**
 * Deals a new set of pieces for the current board:
 * 1. Three random pieces, weighted by shape family (as before).
 * 2. Helper: with `helperChance` (always, once the board is more than `crowdedFill` full), one random
 *    slot is replaced by a piece that can clear a line, if any shape can.
 * 3. Fair deal: if none of the pieces fits anywhere, one slot is replaced by a piece that does (if any shape fits).
 */
export function dealPieces(board: Board, rng: Rng, shapes: readonly Shape[], size: number, options: DealOptions = {}): Piece[] {
  const crowded = fillRatio(board) > (options.crowdedFill ?? CROWDED_FILL);
  const helperChance = crowded ? 1 : (options.helperChance ?? HELPER_CHANCE);
  const tray = Array.from({ length: size }, () => randomPiece(rng));

  if (rng() < helperChance && !tray.some((p) => canClearLine(board, p.shape))) {
    const clearing = shapes.filter((s) => canClearLine(board, s));
    if (clearing.length > 0) {
      tray[randInt(rng, size)] = { shape: pickWeighted(clearing, rng), color: randInt(rng, COLOR_COUNT) };
    }
  }

  if (!tray.some((p) => canPlaceAnywhere(board, p.shape))) {
    const fitting = shapes.filter((s) => canPlaceAnywhere(board, s));
    if (fitting.length > 0) {
      tray[randInt(rng, size)] = { shape: pickWeighted(fitting, rng), color: randInt(rng, COLOR_COUNT) };
    }
  }
  return tray;
}
