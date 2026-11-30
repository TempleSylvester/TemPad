import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const DEFAULT_APP_URL = 'https://ais-pre-bxyjirbajxmeena4sphqzh-191331884575.europe-west1.run.app';

function normalizeOrigin(raw?: string): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed === 'MY_APP_URL') {
    return null;
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    return null;
  }
  return null;
}

function resolveAppUrl(): string {
  return (
    normalizeOrigin(process.env.APP_URL) ||
    normalizeOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL) ||
    normalizeOrigin(process.env.VERCEL_URL) ||
    DEFAULT_APP_URL
  );
}

export default defineConfig(() => {
  const appUrl = resolveAppUrl();

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'favicon.ico',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'og-image.png',
          'assets/aistudio/TemPad_Neon_Checkmark_Icon_af183147.png',
        ],
        manifest: {
          id: '/',
          name: 'TemPad',
          short_name: 'TemPad',
          description: 'Your work. Your clients. Your space. Personal client management, task tracking, and productivity workspace.',
          theme_color: '#080B09',
          background_color: '#080B09',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          categories: ['productivity', 'business', 'utilities'],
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
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/(?:robots\.txt|sitemap\.xml)$/, /^\/__\/.*/],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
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
      {
        name: 'inject-app-url-seo',
        transformIndexHtml(html: string): string {
          return appUrl === DEFAULT_APP_URL ? html : html.split(DEFAULT_APP_URL).join(appUrl);
        },
        configureServer(server) {
          if (appUrl === DEFAULT_APP_URL) return;
          server.middlewares.use((req, res, next) => {
            if (req.url === '/robots.txt' || req.url === '/sitemap.xml') {
              const filePath = path.resolve(import.meta.dirname, 'public', req.url.slice(1));
              if (fs.existsSync(filePath)) {
                const content = fs.readFileSync(filePath, 'utf-8').split(DEFAULT_APP_URL).join(appUrl);
                res.setHeader(
                  'Content-Type',
                  req.url === '/sitemap.xml' ? 'application/xml; charset=utf-8' : 'text/plain; charset=utf-8'
                );
                res.end(content);
                return;
              }
            }
            next();
          });
        },
        closeBundle(error?: Error): void {
          if (error || appUrl === DEFAULT_APP_URL) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          for (const fileName of ['robots.txt', 'sitemap.xml']) {
            const targetPath = path.resolve(distDir, fileName);
            if (fs.existsSync(targetPath)) {
              const updated = fs.readFileSync(targetPath, 'utf-8').split(DEFAULT_APP_URL).join(appUrl);
              fs.writeFileSync(targetPath, updated, 'utf-8');
            }
          }
        },
      },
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
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react-vendor',
                test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 30,
              },
              {
                name: 'firebase-network',
                test: /[\\/]node_modules[\\/]@firebase[\\/]webchannel-wrapper[\\/]/,
                priority: 28,
              },
              {
                name: 'firebase-firestore',
                test: /[\\/]node_modules[\\/]@firebase[\\/]firestore[\\/]/,
                maxSize: 450000,
                priority: 25,
              },
              {
                name: 'firebase-core',
                test: /[\\/]node_modules[\\/](firebase|@firebase)[\\/]/,
                priority: 20,
              },
              {
                name: 'ui-vendor',
                test: /[\\/]node_modules[\\/](lucide-react|motion|framer-motion)[\\/]/,
                priority: 15,
              },
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
