import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { runBackgroundPushTick } from './api/_lib/push.ts';
import {
  handleHealth,
  handleRegister,
  handleSendPush,
  handleSyncReminders,
  handleTestPush,
  handleUnregister,
  handleVapidPublicKey,
} from './api/_lib/handlers.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (req, res) => {
    void handleHealth(req, res);
  });
  app.get('/api/push/vapid-public-key', (req, res) => {
    void handleVapidPublicKey(req, res);
  });
  app.post('/api/push/register', (req, res) => {
    void handleRegister(req, res);
  });
  app.post('/api/push/sync-reminders', (req, res) => {
    void handleSyncReminders(req, res);
  });
  app.post('/api/push/test', (req, res) => {
    void handleTestPush(req, res);
  });
  app.post('/api/push/send', (req, res) => {
    void handleSendPush(req, res);
  });
  app.post('/api/push/unregister', (req, res) => {
    void handleUnregister(req, res);
  });

  const httpServer = http.createServer(app);

  // Serve Vite dev middleware in development or static dist/ in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (filePath.endsWith(`${path.sep}sw.js`)) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (
            filePath.endsWith(`${path.sep}manifest.webmanifest`) ||
            filePath.endsWith(`${path.sep}index.html`)
          ) {
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  setInterval(() => {
    void runBackgroundPushTick();
  }, 10000);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`TemPad server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
