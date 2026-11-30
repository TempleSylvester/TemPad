import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import type webPushTypes from 'web-push';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof webPushTypes;

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Allowed browser Web Push service hosts (SSRF protection)
const ALLOWED_PUSH_HOST_SUFFIXES = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'web.push.apple.com',
  'notify.windows.com',
  'wns.windows.com',
  'push.samsungosp.com',
  'push.api.opera.com',
];

function isAllowedPushEndpoint(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string' || rawUrl.length < 10 || rawUrl.length > 2048) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || net.isIP(host) !== 0) return false;
    return ALLOWED_PUSH_HOST_SUFFIXES.some(
      (suffix) => host === suffix || host.endsWith(`.${suffix}`)
    );
  } catch {
    return false;
  }
}

function clampText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function safeTokenEquals(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

function extractBearerToken(req: Request): string {
  const auth = req.headers.authorization;
  if (!auth || typeof auth !== 'string') return '';
  const match = auth.match(/^Bearer\s+([A-Za-z0-9_\-\.]+)$/i);
  return match ? match[1] : '';
}

// Configure VAPID credentials from environment, falling back to ephemeral in-memory keys
function resolveVapidKeys(): { publicKey: string; privateKey: string; subject: string } {
  const envPublic = clampText(process.env.VAPID_PUBLIC_KEY, 256);
  const envPrivate = clampText(process.env.VAPID_PRIVATE_KEY, 256);
  const subject =
    clampText(process.env.VAPID_SUBJECT, 200) || 'mailto:notifications@tempad.app';

  if (envPublic && envPrivate) {
    return { publicKey: envPublic, privateKey: envPrivate, subject };
  }
  const generated = webpush.generateVAPIDKeys();
  return {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject,
  };
}

const vapid = resolveVapidKeys();
webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

interface PushSubscriptionPayload {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

interface ScheduledReminderItem {
  id: string;
  title: string;
  body: string;
  type: string;
  jobId: string;
  jobName: string;
  triggerAt: string;
  snoozedUntil: string;
  repeatEnabled: boolean;
  repeatIntervalMinutes: number;
}

interface DevicePushRecord {
  subscriptionId: string;
  pushToken: string;
  deviceId: string;
  subscription: PushSubscriptionPayload;
  reminders: ScheduledReminderItem[];
  firedTargets: Map<string, { target: string; firedAt: number }>;
  notificationsEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  tzOffsetMinutes: number;
  updatedAt: number;
}

const devicePushRegistry = new Map<string, DevicePushRecord>();

function isDayBasedRecurrence(mins: number): boolean {
  return Number.isFinite(mins) && mins >= 1440 && mins % 1440 === 0;
}

function computeNextRecurrenceServer(
  baseIso: string,
  intervalMinutes: number,
  tzOffsetMinutes: number,
  nowMs: number
): string {
  const baseMs = Date.parse(baseIso);
  if (Number.isNaN(baseMs)) {
    return new Date(nowMs + Math.max(1, intervalMinutes) * 60 * 1000).toISOString();
  }
  if (isDayBasedRecurrence(intervalMinutes)) {
    const days = Math.max(1, Math.min(30, Math.round(intervalMinutes / 1440)));
    // Preserve local clock time using device tzOffsetMinutes (minutes = UTC - local)
    const offsetMs = tzOffsetMinutes * 60 * 1000;
    const localBase = new Date(baseMs - offsetMs);
    const h = localBase.getUTCHours();
    const m = localBase.getUTCMinutes();
    const s = localBase.getUTCSeconds();
    const nextLocal = new Date(localBase.getTime());
    let guard = 0;
    while (
      (nextLocal.getTime() + offsetMs <= nowMs || nextLocal.getTime() <= localBase.getTime()) &&
      guard < 2000
    ) {
      nextLocal.setUTCDate(nextLocal.getUTCDate() + days);
      nextLocal.setUTCHours(h, m, s, 0);
      guard++;
    }
    return new Date(nextLocal.getTime() + offsetMs).toISOString();
  }
  const stepMs = Math.max(1, intervalMinutes) * 60 * 1000;
  let nextMs = baseMs + stepMs;
  let guard = 0;
  while (nextMs <= nowMs && guard < 2000) {
    nextMs += stepMs;
    guard++;
  }
  return new Date(nextMs).toISOString();
}

function isWithinQuietHoursServer(rec: DevicePushRecord, nowMs: number): boolean {
  if (!rec.quietHoursEnabled) return false;
  const localNow = new Date(nowMs - rec.tzOffsetMinutes * 60 * 1000);
  const curMins = localNow.getUTCHours() * 60 + localNow.getUTCMinutes();
  const [sh, sm] = (rec.quietHoursStart || '22:00').split(':').map(Number);
  const [eh, em] = (rec.quietHoursEnd || '07:00').split(':').map(Number);
  if (Number.isNaN(sh) || Number.isNaN(eh)) return false;
  const start = sh * 60 + (sm || 0);
  const end = eh * 60 + (em || 0);
  return start <= end ? curMins >= start && curMins < end : curMins >= start || curMins < end;
}

async function dispatchWebPush(
  rec: DevicePushRecord,
  payload: Record<string, unknown>
): Promise<boolean> {
  try {
    await webpush.sendNotification(
      rec.subscription,
      JSON.stringify(payload),
      {
        TTL: 86400,
        urgency: 'high',
      }
    );
    return true;
  } catch (err) {
    const statusCode =
      typeof err === 'object' && err !== null && 'statusCode' in err
        ? Number((err as { statusCode?: unknown }).statusCode)
        : 0;
    if (statusCode === 404 || statusCode === 410) {
      devicePushRegistry.delete(rec.subscriptionId);
    }
    return false;
  }
}

async function runBackgroundPushTick() {
  if (devicePushRegistry.size === 0) return;
  const nowMs = Date.now();

  for (const rec of Array.from(devicePushRegistry.values())) {
    if (!rec.notificationsEnabled || rec.reminders.length === 0) continue;
    if (isWithinQuietHoursServer(rec, nowMs)) continue;

    for (let i = 0; i < rec.reminders.length; i++) {
      const rem = rec.reminders[i];
      const targetStr = rem.snoozedUntil || rem.triggerAt;
      const targetMs = Date.parse(targetStr);
      if (Number.isNaN(targetMs) || targetMs > nowMs) continue;

      const prevFired = rec.firedTargets.get(rem.id);
      const dayRecurring = rem.repeatEnabled && isDayBasedRecurrence(rem.repeatIntervalMinutes);

      if (dayRecurring) {
        if (prevFired && prevFired.target === targetStr) continue;
      } else {
        const repeatMs =
          rem.repeatEnabled && rem.repeatIntervalMinutes > 0
            ? rem.repeatIntervalMinutes * 60 * 1000
            : 0;
        const alreadyFiredTarget = Boolean(prevFired && prevFired.target === targetStr);
        const shouldRepeat = repeatMs > 0 && prevFired && nowMs - prevFired.firedAt >= repeatMs;
        if (alreadyFiredTarget && !shouldRepeat) continue;
      }

      rec.firedTargets.set(rem.id, { target: targetStr, firedAt: nowMs });

      const sent = await dispatchWebPush(rec, {
        reminderId: rem.id,
        title: rem.title,
        body: rem.body,
        type: rem.type,
        jobId: rem.jobId,
        jobName: rem.jobName,
        triggerAt: rem.triggerAt,
        targetStr,
        repeatEnabled: rem.repeatEnabled,
        repeatIntervalMinutes: rem.repeatIntervalMinutes,
        tag: `tempad-rem-${rem.id}`,
      });

      if (sent && dayRecurring) {
        if (rem.snoozedUntil) {
          rec.reminders[i] = { ...rem, snoozedUntil: '' };
        } else {
          rec.reminders[i] = {
            ...rem,
            snoozedUntil: '',
            triggerAt: computeNextRecurrenceServer(
              rem.triggerAt,
              rem.repeatIntervalMinutes,
              rec.tzOffsetMinutes,
              nowMs + 1000
            ),
          };
        }
      }
    }
  }
}

function authorizeDevice(req: Request, res: Response): DevicePushRecord | null {
  const body = (req.body || {}) as Record<string, unknown>;
  const subscriptionId = clampText(body.subscriptionId, 128);
  const token = extractBearerToken(req);
  if (!subscriptionId || !token) {
    res.status(401).json({ error: 'Missing push subscription authorization' });
    return null;
  }
  const rec = devicePushRegistry.get(subscriptionId);
  if (!rec || !safeTokenEquals(rec.pushToken, token)) {
    res.status(401).json({ error: 'Invalid or expired push subscription token' });
    return null;
  }
  return rec;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      webPushReady: true,
      activeSubscriptions: devicePushRegistry.size,
    });
  });

  app.get('/api/push/vapid-public-key', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ publicKey: vapid.publicKey });
  });

  app.post('/api/push/register', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const rawSub = body.subscription as Partial<PushSubscriptionPayload> | undefined;
    const deviceId = clampText(body.deviceId, 128) || 'dev_unknown';

    if (
      !rawSub ||
      typeof rawSub !== 'object' ||
      !isAllowedPushEndpoint(rawSub.endpoint) ||
      !rawSub.keys ||
      typeof rawSub.keys.p256dh !== 'string' ||
      typeof rawSub.keys.auth !== 'string' ||
      rawSub.keys.p256dh.length < 16 ||
      rawSub.keys.p256dh.length > 512 ||
      rawSub.keys.auth.length < 8 ||
      rawSub.keys.auth.length > 256
    ) {
      res.status(400).json({ error: 'Invalid Web Push subscription payload' });
      return;
    }

    const subscriptionId = crypto
      .createHash('sha256')
      .update(rawSub.endpoint)
      .digest('hex')
      .slice(0, 32);

    const existing = devicePushRegistry.get(subscriptionId);
    const providedToken = extractBearerToken(req);

    // Preserve existing token if caller proves ownership, otherwise issue a fresh secret pushToken
    const pushToken =
      existing && providedToken && safeTokenEquals(existing.pushToken, providedToken)
        ? existing.pushToken
        : crypto.randomBytes(32).toString('hex');

    const record: DevicePushRecord = {
      subscriptionId,
      pushToken,
      deviceId,
      subscription: {
        endpoint: rawSub.endpoint,
        expirationTime:
          typeof rawSub.expirationTime === 'number' ? rawSub.expirationTime : null,
        keys: {
          p256dh: rawSub.keys.p256dh,
          auth: rawSub.keys.auth,
        },
      },
      reminders: existing?.reminders || [],
      firedTargets: existing?.firedTargets || new Map(),
      notificationsEnabled: existing?.notificationsEnabled ?? true,
      quietHoursEnabled: existing?.quietHoursEnabled ?? false,
      quietHoursStart: existing?.quietHoursStart ?? '22:00',
      quietHoursEnd: existing?.quietHoursEnd ?? '07:00',
      tzOffsetMinutes: existing?.tzOffsetMinutes ?? 0,
      updatedAt: Date.now(),
    };

    devicePushRegistry.set(subscriptionId, record);

    res.json({
      ok: true,
      subscriptionId,
      pushToken,
      vapidPublicKey: vapid.publicKey,
    });
  });

  app.post('/api/push/sync-reminders', (req, res) => {
    const rec = authorizeDevice(req, res);
    if (!rec) return;

    const body = (req.body || {}) as Record<string, unknown>;
    const rawReminders = Array.isArray(body.reminders) ? body.reminders.slice(0, 500) : [];

    const sanitized: ScheduledReminderItem[] = [];
    for (const item of rawReminders) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const id = clampText(r.id, 128);
      const title = clampText(r.title, 200);
      const triggerAt = clampText(r.triggerAt, 50);
      if (!id || !title || !triggerAt || Number.isNaN(Date.parse(triggerAt))) continue;

      const minsRaw = Number(r.repeatIntervalMinutes);
      const repeatIntervalMinutes = Number.isFinite(minsRaw)
        ? Math.min(43200, Math.max(0, Math.round(minsRaw)))
        : 0;

      sanitized.push({
        id,
        title,
        body: clampText(r.body, 400),
        type: clampText(r.type, 60) || 'Reminder',
        jobId: clampText(r.jobId, 128),
        jobName: clampText(r.jobName, 160),
        triggerAt,
        snoozedUntil: clampText(r.snoozedUntil, 50),
        repeatEnabled: Boolean(r.repeatEnabled && repeatIntervalMinutes > 0),
        repeatIntervalMinutes,
      });
    }

    rec.reminders = sanitized;
    if (typeof body.notificationsEnabled === 'boolean') {
      rec.notificationsEnabled = body.notificationsEnabled;
    }
    if (typeof body.quietHoursEnabled === 'boolean') {
      rec.quietHoursEnabled = body.quietHoursEnabled;
    }
    if (typeof body.quietHoursStart === 'string') {
      rec.quietHoursStart = clampText(body.quietHoursStart, 10) || '22:00';
    }
    if (typeof body.quietHoursEnd === 'string') {
      rec.quietHoursEnd = clampText(body.quietHoursEnd, 10) || '07:00';
    }
    const tz = Number(body.tzOffsetMinutes);
    if (Number.isFinite(tz) && tz >= -840 && tz <= 840) {
      rec.tzOffsetMinutes = Math.round(tz);
    }
    rec.updatedAt = Date.now();

    res.json({ ok: true, scheduledCount: sanitized.length });
  });

  app.post('/api/push/test', async (req, res) => {
    const rec = authorizeDevice(req, res);
    if (!rec) return;

    const ok = await dispatchWebPush(rec, {
      reminderId: 'test',
      title: 'Background Push Active',
      body: 'TemPad can deliver real-time alerts even when the app is closed or locked.',
      tag: 'tempad-push-test',
      isTest: true,
    });

    if (!ok) {
      res.status(502).json({ error: 'Push service rejected or expired this subscription.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/push/unregister', (req, res) => {
    const rec = authorizeDevice(req, res);
    if (!rec) return;
    devicePushRegistry.delete(rec.subscriptionId);
    res.json({ ok: true });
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
          if (
            filePath.endsWith(`${path.sep}sw.js`) ||
            filePath.endsWith(`${path.sep}manifest.webmanifest`) ||
            filePath.endsWith(`${path.sep}index.html`)
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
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
