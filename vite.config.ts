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

function normalizeBasePath(raw?: string): string {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed === '/') return '/';
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const cleaned = withLeading.replace(/\/+$/, '');
  return cleaned ? `${cleaned}/` : '/';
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
  const basePath = normalizeBasePath(process.env.VITE_BASE_PATH);
  const withBase = (rel: string) => `${basePath}${rel.replace(/^\/+/, '')}`;

  return {
    base: basePath,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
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
          id: basePath,
          name: 'TemPad',
          short_name: 'TemPad',
          description: 'Your work. Your clients. Your space. Personal client management, task tracking, and productivity workspace.',
          theme_color: '#080B09',
          background_color: '#080B09',
          display: 'standalone',
          orientation: 'any',
          start_url: basePath,
          scope: basePath,
          categories: ['productivity', 'business', 'utilities'],
          icons: [
            {
              src: withBase('pwa-192x192.png'),
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: withBase('pwa-512x512.png'),
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: withBase('pwa-maskable-512x512.png'),
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        injectManifest: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,webmanifest}'],
          globIgnores: ['404.html'],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      {
        name: 'inject-app-url-seo',
        transformIndexHtml(html: string): string {
          let nextHtml = appUrl === DEFAULT_APP_URL ? html : html.split(DEFAULT_APP_URL).join(appUrl);
          if (basePath !== '/') {
            nextHtml = nextHtml
              .replace('href="/sitemap.xml"', `href="${withBase('sitemap.xml')}"`)
              .replace('href="/favicon.ico"', `href="${withBase('favicon.ico')}"`)
              .replace('href="/apple-touch-icon.png"', `href="${withBase('apple-touch-icon.png')}"`);
          }
          return nextHtml;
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
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          if (appUrl !== DEFAULT_APP_URL) {
            for (const fileName of ['robots.txt', 'sitemap.xml']) {
              const targetPath = path.resolve(distDir, fileName);
              if (fs.existsSync(targetPath)) {
                const updated = fs.readFileSync(targetPath, 'utf-8').split(DEFAULT_APP_URL).join(appUrl);
                fs.writeFileSync(targetPath, updated, 'utf-8');
              }
            }
          }
          const indexFile = path.resolve(distDir, 'index.html');
          const fallback404 = path.resolve(distDir, '404.html');
          if (fs.existsSync(indexFile)) {
            fs.copyFileSync(indexFile, fallback404);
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
