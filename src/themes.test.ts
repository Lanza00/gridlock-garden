import { describe, expect, it } from 'vitest';
import { COLOR_COUNT } from './logic/pieces';
import { css, getTheme, resolveThemeId, saveTheme, THEME_KEY, THEMES } from './themes';

describe('themes', () => {
  it('has four themes with unique ids', () => {
    expect(THEMES.map((t) => t.id)).toEqual(['spring', 'night', 'autumn', 'winter']);
  });

  it('gives every theme a colour and shade for each piece colour', () => {
    for (const t of THEMES) {
      expect(t.tiles).toHaveLength(COLOR_COUNT);
      expect(t.shades).toHaveLength(COLOR_COUNT);
    }
  });

  it('keeps the night theme dark and the others light', () => {
    expect(getTheme('night')!.dark).toBe(true);
    expect(THEMES.filter((t) => t.dark)).toHaveLength(1);
  });

  it('uses a saved theme, otherwise follows the light/dark preference', () => {
    expect(resolveThemeId('autumn', true)).toBe('autumn');
    expect(resolveThemeId(null, true)).toBe('night');
    expect(resolveThemeId(null, false)).toBe('spring');
    expect(resolveThemeId('bogus', false)).toBe('spring');
  });

  it('saves the chosen theme', () => {
    const data: Record<string, string> = {};
    saveTheme({ getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) }, 'winter');
    expect(data[THEME_KEY]).toBe('winter');
  });

  it('formats colours as CSS hex', () => {
    expect(css(0x0f1630)).toBe('#0f1630');
    expect(css(0xffffff)).toBe('#ffffff');
  });
});
