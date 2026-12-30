import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        manifestFilename: 'manifest.json',
        includeAssets: [
          'icon.svg',
          'status-saver-logo.png',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'assets/aistudio/Vidsaver_logo_c04caae7.JPG',
          'screenshots/mobile-home.jpg',
          'screenshots/mobile-viewer.jpg',
          'screenshots/desktop-home.jpg',
        ],
        manifest: {
          id: '/',
          name: 'Status Saver - WA Video Download',
          short_name: 'Status Saver',
          description:
            'Save WhatsApp status images, videos, and stickers straight to your phone gallery.',
          dir: 'ltr',
          lang: 'en',
          theme_color: '#EA580C',
          background_color: '#EA580C',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'portrait',
          start_url: '/',
          scope: '/',
          categories: ['utilities', 'social', 'photo'],
          prefer_related_applications: false,
          related_applications: [],
          launch_handler: {
            client_mode: 'navigate-existing',
          },
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          screenshots: [
            {
              src: '/screenshots/mobile-home.jpg',
              sizes: '540x960',
              type: 'image/jpeg',
              form_factor: 'narrow',
              label: 'Browse WhatsApp status images, videos, and stickers',
            },
            {
              src: '/screenshots/mobile-viewer.jpg',
              sizes: '540x960',
              type: 'image/jpeg',
              form_factor: 'narrow',
              label: 'Full-screen preview with one-tap Save, Share, and Reshare',
            },
            {
              src: '/screenshots/desktop-home.jpg',
              sizes: '1280x720',
              type: 'image/jpeg',
              form_factor: 'wide',
              label: 'Status Saver gallery grid on desktop and tablet',
            },
          ],
          shortcuts: [
            {
              name: 'Images',
              short_name: 'Images',
              description: 'View and save WhatsApp status images',
              url: '/?tab=images',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Videos',
              short_name: 'Videos',
              description: 'View and save WhatsApp status videos',
              url: '/?tab=videos',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Stickers',
              short_name: 'Stickers',
              description: 'View and save WhatsApp stickers',
              url: '/?tab=stickers',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,JPG,jpeg,JPEG,webp,WEBP,PNG,woff,woff2}'],
          globIgnores: [
            'playstore/**',
            'playstore-feature-banner.png',
            'playstore-kit.html',
            'assets/aistudio/Capture_*',
            'assets/aistudio/ds_*',
            'assets/aistudio/dss_*',
            'assets/aistudio/*.mp4',
          ],
          navigateFallbackDenylist: [/^\/(?:privacy-policy|terms|playstore-kit)\.html$/i, /^\/playstore\//i, /\.(?:txt|xml|json)$/i],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
