import { describe, expect, it } from 'vitest';
import { canPlaceAnywhere, createBoard } from './board';
import { canClearLine, CROWDED_FILL, dealPieces, fillRatio, HELPER_CHANCE, pickWeighted } from './dealer';
import { ALL_SHAPES } from './pieces';
import { seededRng } from './rng';
import { boardFrom, shape } from './testUtils';

/** A board with one open gap at the end of the top row. */
const oneGap = boardFrom(['XXXXXXX.', ...Array(7).fill('........')]);

/** The gap at the top right is boxed in, so only a single dot can complete a line. */
const dotOnly = boardFrom(['XXXXXXX.', '.......X', ...Array(6).fill('........')]);

/** A checkerboard: only single dots fit, and nothing can clear a line. */
const checker = boardFrom(Array.from({ length: 8 }, (_, r) => (r % 2 ? 'X.X.X.X.' : '.X.X.X.X')));

describe('canClearLine', () => {
  it('finds shapes that complete a row or column', () => {
    expect(canClearLine(oneGap, shape('dot'))).toBe(true);
    expect(canClearLine(oneGap, shape('line2', 1))).toBe(true); // vertical 2-line fills the gap
    expect(canClearLine(oneGap, shape('square2'))).toBe(false);
    expect(canClearLine(createBoard(), shape('line5'))).toBe(false);
    expect(canClearLine(dotOnly, shape('dot'))).toBe(true);
    expect(canClearLine(dotOnly, shape('line2', 1))).toBe(false);
  });
});

describe('pickWeighted', () => {
  it('only returns shapes from the list', () => {
    const rng = seededRng(3);
    const options = [shape('dot'), shape('line3')];
    for (let i = 0; i < 50; i++) expect(options).toContain(pickWeighted(options, rng));
  });
});

describe('dealPieces', () => {
  it('uses a 50% helper chance by default', () => {
    expect(HELPER_CHANCE).toBe(0.5);
  });

  it('deals three pieces with valid colours', () => {
    const tray = dealPieces(createBoard(), seededRng(1), ALL_SHAPES, 3);
    expect(tray).toHaveLength(3);
    for (const p of tray) expect(p.color).toBeGreaterThanOrEqual(0);
  });

  it('with the helper on, always includes a piece that can clear a line when one exists', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const tray = dealPieces(oneGap, seededRng(seed), ALL_SHAPES, 3, { helperChance: 1 });
      expect(tray.some((p) => canClearLine(oneGap, p.shape))).toBe(true);
    }
  });

  it('gives a helper roughly half the time by default', () => {
    // Random deals include a dot about 21% of the time; the helper adds half of the rest: ~60%.
    let helped = 0;
    const runs = 1000;
    for (let seed = 1; seed <= runs; seed++) {
      const tray = dealPieces(dotOnly, seededRng(seed), ALL_SHAPES, 3);
      if (tray.some((p) => canClearLine(dotOnly, p.shape))) helped++;
    }
    expect(helped / runs).toBeGreaterThan(0.5);
    expect(helped / runs).toBeLessThan(0.72);
  });

  it('with the helper off, deals plain random pieces', () => {
    let helped = 0;
    for (let seed = 1; seed <= 1000; seed++) {
      const tray = dealPieces(dotOnly, seededRng(seed), ALL_SHAPES, 3, { helperChance: 0 });
      if (tray.some((p) => canClearLine(dotOnly, p.shape))) helped++;
    }
    expect(helped / 1000).toBeLessThan(0.32);
  });

  it('measures how full the board is', () => {
    expect(fillRatio(createBoard())).toBe(0);
    expect(fillRatio(checker)).toBe(0.5);
    expect(fillRatio(boardFrom(Array(8).fill('XXXXXXXX')))).toBe(1);
  });

  it('always deals a line-clearing piece once the board is more than half full', () => {
    expect(CROWDED_FILL).toBe(0.5);
    // The game from the screenshot: crowded, and only a few shapes can finish a line.
    const crowded = boardFrom([
      '.....XX.',
      '.....XX.',
      '.XX.XXX.',
      '.XXXXXX.',
      'XXXXX.XX',
      '.XXXX..X',
      '.XXXXX.X',
      '..XXXXXX',
    ]);
    expect(fillRatio(crowded)).toBeGreaterThan(0.5);
    for (let seed = 1; seed <= 300; seed++) {
      // Even with the normal helper switched off, a crowded board still gets one.
      const tray = dealPieces(crowded, seededRng(seed), ALL_SHAPES, 3, { helperChance: 0 });
      expect(tray.some((p) => canClearLine(crowded, p.shape))).toBe(true);
    }
  });

  it('always deals at least one piece that fits, when any shape does', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const tray = dealPieces(checker, seededRng(seed), ALL_SHAPES, 3, { helperChance: 0 });
      expect(tray.some((p) => canPlaceAnywhere(checker, p.shape))).toBe(true);
    }
  });

  it('does not loop or crash when nothing fits at all', () => {
    const full = boardFrom(Array(8).fill('XXXXXXXX'));
    expect(dealPieces(full, seededRng(1), ALL_SHAPES, 3)).toHaveLength(3);
  });
});
