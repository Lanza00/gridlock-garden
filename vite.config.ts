import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so the build works on GitHub Pages under any repo name.
  base: './',
  build: {
    chunkSizeWarningLimit: 1600,
  },
  plugins: [
    // Makes the game an installable app that also works offline.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Gridlock Garden',
        short_name: 'Gridlock',
        description: 'A cosy block-placement puzzle. Fill rows and columns to make the garden bloom.',
        theme_color: '#fbf6ec',
        background_color: '#fbf6ec',
        display: 'standalone',
        orientation: 'portrait',
        // Relative, so it resolves to /gridlock-garden/ on GitHub Pages and / locally.
        start_url: './',
        scope: './',
        categories: ['games', 'puzzle'],
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Cache everything the game needs so it plays with no connection.
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
