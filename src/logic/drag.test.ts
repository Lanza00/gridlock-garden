import { describe, expect, it } from 'vitest';
import { clampToScreen, dragMultiplier, dragPosition, TOUCH_DRAG_MULTIPLIER, type DragOrigin } from './drag';

const screen = { width: 540, height: 960 };
const size = { width: 112, height: 54 };

function origin(multiplier: number): DragOrigin {
  return { pointer: { x: 270, y: 835 }, piece: { x: 214, y: 691 }, multiplier };
}

describe('drag acceleration', () => {
  it('speeds up touch drags only', () => {
    expect(TOUCH_DRAG_MULTIPLIER).toBe(1.5);
    expect(dragMultiplier(true)).toBe(1.5);
    expect(dragMultiplier(false)).toBe(1);
  });

  it('keeps the piece in place when the pointer has not moved', () => {
    expect(dragPosition(origin(1.5), { x: 270, y: 835 }, size, screen)).toEqual({ x: 214, y: 691 });
  });

  it('moves the piece 1:1 with a mouse', () => {
    expect(dragPosition(origin(1), { x: 250, y: 735 }, size, screen)).toEqual({ x: 194, y: 591 });
  });

  it('moves the piece 1.5x as far as the finger on touch', () => {
    // Finger moves 20 left and 100 up; piece moves 30 left and 150 up.
    expect(dragPosition(origin(1.5), { x: 250, y: 735 }, size, screen)).toEqual({ x: 184, y: 541 });
  });

  it('works in every direction', () => {
    expect(dragPosition(origin(1.5), { x: 290, y: 845 }, size, screen)).toEqual({ x: 244, y: 706 });
  });

  it('never lets the piece leave the screen', () => {
    expect(dragPosition(origin(1.5), { x: -500, y: -500 }, size, screen)).toEqual({ x: 0, y: 0 });
    expect(dragPosition(origin(1.5), { x: 2000, y: 2000 }, size, screen)).toEqual({
      x: screen.width - size.width,
      y: screen.height - size.height,
    });
  });

  it('clamps a piece wider than the screen to the left edge', () => {
    expect(clampToScreen({ x: 50, y: 10 }, { width: 600, height: 20 }, screen)).toEqual({ x: 0, y: 10 });
  });
});
