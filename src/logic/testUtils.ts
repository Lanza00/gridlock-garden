import { createBoard, type Board } from './board';
import { FAMILIES, type Piece, type Shape } from './pieces';

/** First shape of a family, e.g. shape('line3') is a horizontal 1x3. */
export function shape(family: string, variant = 0): Shape {
  const f = FAMILIES.find((x) => x.name === family);
  if (!f) throw new Error(`Unknown family ${family}`);
  return f.shapes[variant];
}

export function piece(family: string, variant = 0, color = 0): Piece {
  return { shape: shape(family, variant), color };
}

/** Builds a board from strings like "XX......" where any non-dot is filled. */
export function boardFrom(rows: string[]): Board {
  const b = createBoard(rows.length);
  rows.forEach((line, r) => [...line].forEach((ch, c) => (b[r][c] = ch === '.' ? 0 : 1)));
  return b;
}
