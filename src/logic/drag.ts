/**
 * How much further than the finger a dragged piece travels on touch screens.
 * 1.5 means moving your finger 4 cm moves the piece 6 cm. Mouse drags stay 1:1.
 */
export const TOUCH_DRAG_MULTIPLIER = 1.5;

export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  width: number;
  height: number;
}

export interface DragOrigin {
  /** Where the pointer was when the drag started. */
  pointer: Point;
  /** Where the piece's top-left corner was placed at the start of the drag. */
  piece: Point;
  /** 1 for mouse, TOUCH_DRAG_MULTIPLIER for touch. */
  multiplier: number;
}

export function dragMultiplier(isTouch: boolean): number {
  return isTouch ? TOUCH_DRAG_MULTIPLIER : 1;
}

/** Keeps a piece of the given size fully inside the screen. */
export function clampToScreen(pos: Point, size: Bounds, screen: Bounds): Point {
  return {
    x: Math.min(Math.max(pos.x, 0), Math.max(0, screen.width - size.width)),
    y: Math.min(Math.max(pos.y, 0), Math.max(0, screen.height - size.height)),
  };
}

/**
 * Top-left position of a dragged piece. The piece moves `multiplier` times as far
 * as the pointer has moved since the drag began, then is clamped to the screen.
 */
export function dragPosition(origin: DragOrigin, pointer: Point, size: Bounds, screen: Bounds): Point {
  const pos = {
    x: origin.piece.x + (pointer.x - origin.pointer.x) * origin.multiplier,
    y: origin.piece.y + (pointer.y - origin.pointer.y) * origin.multiplier,
  };
  return clampToScreen(pos, size, screen);
}
