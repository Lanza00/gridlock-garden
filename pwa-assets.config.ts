import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

// Generates the PNG app icons from public/app-icon.svg. Run with: npm run icons
export default defineConfig({
  headLinkOptions: { preset: '2023' },
  preset: {
    ...minimal2023Preset,
    // The source SVG already has its own cream background, so no extra padding.
    transparent: { ...minimal2023Preset.transparent, padding: 0 },
    // Fill the padding around the icon with the board's cream instead of transparent/white.
    maskable: { ...minimal2023Preset.maskable, resizeOptions: { background: '#fbf6ec' } },
    apple: { ...minimal2023Preset.apple, resizeOptions: { background: '#fbf6ec' } },
  },
  images: ['public/app-icon.svg'],
});
