import type { KeyValueStore } from './logic/storage';

/** The little stamp drawn in the middle of every tile. */
export type Motif = 'flower' | 'sparkle' | 'leaf' | 'snowflake';

export interface Theme {
  id: ThemeId;
  name: string;
  dark: boolean;
  motif: Motif;

  background: number;
  board: number;
  slot: number;
  slotShade: number;
  /** Soft panel behind the piece tray. */
  tray: number;
  trayAlpha: number;
  /** Glow over rows/columns a drop would complete. */
  lineGlow: number;
  lineGlowAlpha: number;

  text: number;
  textSoft: number;
  accent: number;
  /** Text on top of an accent-coloured button. */
  onAccent: number;
  button: number;
  /** Background of dialogs (game over, stats, theme picker). */
  panel: number;
  dim: number;
  dimAlpha: number;

  /** Six tile colours and a deeper shade of each (tile edge and petals). */
  tiles: readonly number[];
  shades: readonly number[];
  /** Strength of the white shine and motif on tiles. */
  shine: number;
  /** Draw a light rim on tiles so they look lit from within (night). */
  glow: boolean;
  /** Petals add light instead of covering it (looks like sparks on dark boards). */
  additivePetals: boolean;
}

export type ThemeId = 'spring' | 'night' | 'autumn' | 'winter';

export const THEMES: readonly Theme[] = [
  {
    id: 'spring',
    name: 'Spring Garden',
    dark: false,
    motif: 'flower',
    background: 0xfbf6ec,
    board: 0xeee3cc,
    slot: 0xe6dac2,
    slotShade: 0xd9cbae,
    tray: 0xffffff,
    trayAlpha: 0.45,
    lineGlow: 0xffffff,
    lineGlowAlpha: 0.45,
    text: 0x5b4a3a,
    textSoft: 0x9a8670,
    accent: 0x6aa871,
    onAccent: 0xffffff,
    button: 0xefe4cd,
    panel: 0xfbf6ec,
    dim: 0x5b4a3a,
    dimAlpha: 0.35,
    tiles: [0xf7b7c3, 0xf9cfa5, 0xf6e6a1, 0xbfe3c0, 0xb9d8f0, 0xd3c4ee],
    shades: [0xe4919f, 0xe8ad7c, 0xdcc672, 0x93c897, 0x8dbbe0, 0xb09ad9],
    shine: 0.35,
    glow: false,
    additivePetals: false,
  },
  {
    id: 'night',
    name: 'Night Garden',
    dark: true,
    motif: 'sparkle',
    background: 0x0f1630,
    board: 0x18213f,
    slot: 0x1e2a4c,
    slotShade: 0x141c37,
    tray: 0xffffff,
    trayAlpha: 0.05,
    lineGlow: 0x9ad8ff,
    lineGlowAlpha: 0.28,
    text: 0xe8ecff,
    textSoft: 0x8e9cc8,
    accent: 0x7fe0c4,
    onAccent: 0x0f1630,
    button: 0x24315a,
    panel: 0x1a2446,
    dim: 0x05070f,
    dimAlpha: 0.6,
    tiles: [0xff8fb8, 0xffb36b, 0xfff07a, 0x7cf5b0, 0x6fd3ff, 0xc29bff],
    shades: [0xc95a86, 0xcc7d3a, 0xc9b94a, 0x45c27f, 0x3a9fd0, 0x8f66d6],
    shine: 0.4,
    glow: true,
    additivePetals: true,
  },
  {
    id: 'autumn',
    name: 'Autumn',
    dark: false,
    motif: 'leaf',
    background: 0xf7ebdb,
    board: 0xead3b3,
    slot: 0xe0c7a2,
    slotShade: 0xcfb189,
    tray: 0xfff8ee,
    trayAlpha: 0.55,
    lineGlow: 0xfff3d6,
    lineGlowAlpha: 0.5,
    text: 0x5a3a22,
    textSoft: 0x9a7355,
    accent: 0xc8692c,
    onAccent: 0xffffff,
    button: 0xeedbbf,
    panel: 0xf7ebdb,
    dim: 0x3a2212,
    dimAlpha: 0.4,
    tiles: [0xe8874a, 0xd2614b, 0xedc05e, 0xb8844f, 0xa7ad58, 0xe39a78],
    shades: [0xbd6328, 0xa83f2f, 0xc89a35, 0x8c5f32, 0x7d8237, 0xb97456],
    shine: 0.3,
    glow: false,
    additivePetals: false,
  },
  {
    id: 'winter',
    name: 'Winter',
    dark: false,
    motif: 'snowflake',
    background: 0xeef5fb,
    board: 0xdae7f3,
    slot: 0xcddfee,
    slotShade: 0xb9cfe3,
    tray: 0xffffff,
    trayAlpha: 0.6,
    lineGlow: 0xffffff,
    lineGlowAlpha: 0.6,
    text: 0x2c4560,
    textSoft: 0x7590ad,
    accent: 0x4f8fd0,
    onAccent: 0xffffff,
    button: 0xdce9f6,
    panel: 0xf6fbff,
    dim: 0x1c2d40,
    dimAlpha: 0.35,
    tiles: [0xffffff, 0xc4e6ff, 0x9fc9f2, 0xcbd4f7, 0xb0e8e5, 0xdde6ef],
    shades: [0xc7d6e5, 0x8cc1ea, 0x6a9fd3, 0x98a6df, 0x72c4c0, 0xa8b9ca],
    shine: 0.5,
    glow: false,
    additivePetals: false,
  },
];

export const THEME_KEY = 'gridlock-garden:theme';

export function getTheme(id: string | null | undefined): Theme | undefined {
  return THEMES.find((t) => t.id === id);
}

/** A saved choice wins; on a first visit, follow the device's light/dark preference. */
export function resolveThemeId(saved: string | null | undefined, prefersDark: boolean): ThemeId {
  return getTheme(saved)?.id ?? (prefersDark ? 'night' : 'spring');
}

export function loadTheme(store: KeyValueStore | undefined): Theme {
  let saved: string | null = null;
  try {
    saved = store?.getItem(THEME_KEY) ?? null;
  } catch {
    /* ignore */
  }
  const prefersDark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  return getTheme(resolveThemeId(saved, prefersDark))!;
}

export function saveTheme(store: KeyValueStore | undefined, id: ThemeId): void {
  try {
    store?.setItem(THEME_KEY, id);
  } catch {
    /* ignore */
  }
}

/** 0xrrggbb → "#rrggbb" for Phaser text styles and CSS. */
export function css(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}
