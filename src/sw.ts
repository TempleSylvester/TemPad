/// <reference lib="es2022" />
import { clientsClaim } from 'workbox-core';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  matchPrecache,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst, StaleWhileRevalidate } from 'workbox-strategies';

interface PrecacheEntry {
  url: string;
  revision?: string | null;
}

interface SWWindowClient {
  id: string;
  url: string;
  focused?: boolean;
  focus: () => Promise<SWWindowClient>;
  navigate?: (url: string) => Promise<SWWindowClient | null>;
  postMessage: (message: unknown) => void;
}

interface SWClients {
  matchAll: (opts?: { type?: string; includeUncontrolled?: boolean }) => Promise<SWWindowClient[]>;
  openWindow: (url: string) => Promise<SWWindowClient | null>;
}

interface SWRegistration extends ServiceWorkerRegistration {
  showNotification: (
    title: string,
    options?: NotificationOptions & {
      renotify?: boolean;
      vibrate?: number[];
      actions?: { action: string; title: string }[];
    }
  ) => Promise<void>;
}

interface SWGlobalScope {
  __WB_MANIFEST?: Array<PrecacheEntry | string>;
  registration: SWRegistration;
  clients: SWClients;
  skipWaiting: () => Promise<void>;
  addEventListener: (
    type: string,
    listener: (event: unknown) => void
  ) => void;
}

declare global {
  interface Window {
    __WB_MANIFEST?: Array<PrecacheEntry | string>;
  }
}

interface SWStoredConfig {
  activeUid: string;
  notificationsEnabled: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  firedTargets: Record<string, string>;
  updatedAt: number;
}

interface SWReminder {
  id: string;
  uid: string;
  title: string;
  description: string;
  type: string;
  jobId: string;
  jobName: string;
  triggerAt: string;
  repeatIntervalMinutes: number;
  repeatEnabled: boolean;
  snoozedUntil: string;
  completed: boolean;
  updatedAtMs?: number;
}

interface SWWorkspace {
  reminders: SWReminder[];
  [key: string]: unknown;
}

const sw = globalThis as unknown as SWGlobalScope;

const DB_NAME = 'tempad_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'workspaces';
const SW_CONFIG_KEY = '__tempad_sw_config__';

clientsClaim();
void sw.skipWaiting();

const BASE_URL = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
const withBase = (rel: string) => `${BASE_URL}${rel.replace(/^\/+/, '')}`;

const rawManifest = self.__WB_MANIFEST || [];
const dedupedManifestMap = new Map<string, PrecacheEntry | string>();
for (const entry of rawManifest) {
  const url = (typeof entry === 'string' ? entry : entry.url).replace(/^\.\//, '');
  const existing = dedupedManifestMap.get(url);
  if (!existing) {
    dedupedManifestMap.set(url, entry);
  } else if (
    typeof existing !== 'string' &&
    !existing.revision &&
    typeof entry !== 'string' &&
    entry.revision
  ) {
    dedupedManifestMap.set(url, entry);
  }
}
const wbManifest = Array.from(dedupedManifestMap.values());
precacheAndRoute(wbManifest);
cleanupOutdatedCaches();

const hasPrecachedIndex = wbManifest.some((entry) => {
  const url = typeof entry === 'string' ? entry : entry.url;
  return url === 'index.html' || url === withBase('index.html') || url === '/index.html';
});

const escapedBase = BASE_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const denylist = [
  /^\/api\//,
  new RegExp(`^(?:\\/|${escapedBase})(?:robots\\.txt|sitemap\\.xml)$`),
  /^\/__\/.*/,
];

if (hasPrecachedIndex) {
  const boundIndexHandler = createHandlerBoundToURL(withBase('index.html'));
  registerRoute(
    new NavigationRoute(
      async (options) => {
        try {
          return await boundIndexHandler(options);
        } catch {
          const fallback =
            (await matchPrecache(withBase('index.html'))) ||
            (await matchPrecache('index.html')) ||
            (await caches.match(withBase('index.html'), { ignoreSearch: true })) ||
            (await caches.match('index.html', { ignoreSearch: true }));
          if (fallback) return fallback;
          return fetch(options.request);
        }
      },
      {
        denylist,
      }
    )
  );
} else {
  const devNavStrategy = new NetworkFirst({
    cacheName: 'tempad-pages-cache',
    networkTimeoutSeconds: 3,
    plugins: [new CacheableResponsePlugin({ statuses: [200] })],
  });
  registerRoute(
    new NavigationRoute(
      async (options) => {
        try {
          const response = await devNavStrategy.handle(options);
          if (response) return response;
        } catch {
          // Serve cached root shell when offline
        }
        const cache = await caches.open('tempad-pages-cache');
        return (
          (await cache.match(options.request, { ignoreSearch: true })) ||
          (await cache.match(BASE_URL, { ignoreSearch: true })) ||
          Response.error()
        );
      },
      {
        denylist,
      }
    )
  );
}

const RUNTIME_ASSET_DESTINATIONS = new Set<RequestDestination>([
  'script',
  'style',
  'image',
  'font',
  'manifest',
  'worker',
]);

registerRoute(
  ({ request, url, sameOrigin }) =>
    sameOrigin &&
    request.method === 'GET' &&
    !url.pathname.startsWith('/api/') &&
    !url.pathname.startsWith('/__/') &&
    (RUNTIME_ASSET_DESTINATIONS.has(request.destination) || url.pathname.endsWith('/manifest.webmanifest')),
  hasPrecachedIndex
    ? new StaleWhileRevalidate({
        cacheName: 'tempad-runtime-assets',
        plugins: [
          new CacheableResponsePlugin({ statuses: [0, 200] }),
          new ExpirationPlugin({ maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 30 }),
        ],
      })
    : new NetworkFirst({
        cacheName: 'tempad-dev-assets',
        networkTimeoutSeconds: 3,
        plugins: [
          new CacheableResponsePlugin({ statuses: [0, 200] }),
          new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 7 }),
        ],
      })
);

registerRoute(
  ({ url }) => /^https:\/\/fonts\.(?:googleapis|gstatic)\.com$/i.test(url.origin),
  new CacheFirst({
    cacheName: 'tempad-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 16, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

function openOfflineDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB failed in SW'));
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openOfflineDB();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbPut(key: string, value: unknown): Promise<void> {
  try {
    const db = await openOfflineDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore IDB write failures in SW
  }
}

function isDayRecurring(mins: number): boolean {
  return Number.isFinite(mins) && mins >= 1440 && mins % 1440 === 0;
}

function computeNextIso(baseIso: string, intervalMins: number, nowMs = Date.now()): string {
  const base = new Date(baseIso);
  if (Number.isNaN(base.getTime())) {
    return new Date(nowMs + Math.max(1, intervalMins) * 60 * 1000).toISOString();
  }
  if (isDayRecurring(intervalMins)) {
    const days = Math.max(1, Math.min(30, Math.round(intervalMins / 1440)));
    const h = base.getHours();
    const m = base.getMinutes();
    const s = base.getSeconds();
    const next = new Date(base.getTime());
    let guard = 0;
    while ((next.getTime() <= nowMs || next.getTime() <= base.getTime()) && guard < 2000) {
      next.setDate(next.getDate() + days);
      next.setHours(h, m, s, 0);
      guard++;
    }
    return next.toISOString();
  }
  const step = Math.max(1, intervalMins) * 60 * 1000;
  let t = base.getTime() + step;
  let guard = 0;
  while (t <= nowMs && guard < 2000) {
    t += step;
    guard++;
  }
  return new Date(t).toISOString();
}

function isWithinQuietHoursSW(cfg: SWStoredConfig): boolean {
  if (!cfg.quietHoursEnabled) return false;
  const now = new Date();
  const cur = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = (cfg.quietHoursStart || '22:00').split(':').map(Number);
  const [eh, em] = (cfg.quietHoursEnd || '07:00').split(':').map(Number);
  if (Number.isNaN(sh) || Number.isNaN(eh)) return false;
  const start = sh * 60 + (sm || 0);
  const end = eh * 60 + (em || 0);
  return start <= end ? cur >= start && cur < end : cur >= start || cur < end;
}

function urlBase64ToUint8ArraySW(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function broadcastToClients(payload: unknown): Promise<SWWindowClient[]> {
  const list = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of list) {
    client.postMessage(payload);
  }
  return list;
}

async function showReminderNotification(rem: {
  id: string;
  title: string;
  body: string;
  jobId?: string;
  triggerAt?: string;
  repeatEnabled?: boolean;
  repeatIntervalMinutes?: number;
  tag?: string;
  view?: string;
  url?: string;
  isTest?: boolean;
}) {
  const isTestOrGeneral = Boolean(rem.isTest || rem.id === 'test' || rem.id === 'push');
  const isRecurringDay = Boolean(
    !isTestOrGeneral &&
      rem.repeatEnabled &&
      isDayRecurring(Number(rem.repeatIntervalMinutes) || 0)
  );

  const view =
    rem.view ||
    (rem.isTest ? 'settings' : rem.jobId ? 'jobs' : 'reminders');

  const fallbackUrl = rem.isTest
    ? withBase('?view=settings')
    : withBase(`?view=${encodeURIComponent(view)}${
        !isTestOrGeneral ? `&reminder=${encodeURIComponent(rem.id)}` : ''
      }${rem.jobId ? `&jobId=${encodeURIComponent(rem.jobId)}` : ''}`);

  const targetUrl =
    typeof rem.url === 'string' && rem.url.startsWith('/')
      ? rem.url.startsWith(BASE_URL)
        ? rem.url
        : withBase(rem.url)
      : fallbackUrl;

  const displayTitle = isTestOrGeneral
    ? rem.title.startsWith('TemPad')
      ? rem.title
      : `TemPad: ${rem.title}`
    : `TemPad Reminder: ${rem.title}`;

  await sw.registration.showNotification(displayTitle, {
    body: rem.body || 'Scheduled TemPad reminder',
    icon: withBase('pwa-192x192.png'),
    badge: withBase('pwa-192x192.png'),
    tag: rem.tag || `tempad-rem-${rem.id}`,
    renotify: true,
    requireInteraction: true,
    silent: false,
    vibrate: [500, 200, 500, 200, 500],
    data: {
      reminderId: rem.id,
      jobId: rem.jobId || '',
      view,
      triggerAt: rem.triggerAt || '',
      repeatEnabled: Boolean(rem.repeatEnabled),
      repeatIntervalMinutes: Number(rem.repeatIntervalMinutes) || 0,
      url: targetUrl,
    },
    actions: isTestOrGeneral
      ? [{ action: 'open', title: 'Open TemPad' }]
      : [
          { action: 'snooze-15', title: 'Snooze 15m' },
          { action: 'done', title: isRecurringDay ? 'Next / Dismiss' : 'Mark Done' },
          { action: 'open', title: 'Open Alarm' },
        ],
  });
}

async function checkAndFireDueRemindersInSW(reason: string): Promise<void> {
  const cfg = await idbGet<SWStoredConfig>(SW_CONFIG_KEY);
  if (!cfg || !cfg.activeUid || !cfg.notificationsEnabled) return;
  if (isWithinQuietHoursSW(cfg)) return;

  const ws = await idbGet<SWWorkspace>(cfg.activeUid);
  if (!ws || !Array.isArray(ws.reminders) || ws.reminders.length === 0) return;

  const nowMs = Date.now();
  const firedTargets = { ...(cfg.firedTargets || {}) };
  let configChanged = false;
  let wsChanged = false;

  const updatedReminders = ws.reminders.map((rem) => {
    if (rem.completed) return rem;

    const targetStr = rem.snoozedUntil || rem.triggerAt;
    const targetMs = Date.parse(targetStr);
    if (Number.isNaN(targetMs) || targetMs > nowMs) return rem;

    if (firedTargets[rem.id] === targetStr) return rem;

    firedTargets[rem.id] = targetStr;
    configChanged = true;

    const body = rem.jobName
      ? `${rem.jobName} — ${rem.description || rem.type}`
      : rem.description || rem.type;

    void showReminderNotification({
      id: rem.id,
      title: rem.title,
      body,
      jobId: rem.jobId,
      triggerAt: rem.triggerAt,
      repeatEnabled: rem.repeatEnabled,
      repeatIntervalMinutes: rem.repeatIntervalMinutes,
      view: 'reminders',
      tag: `tempad-rem-${rem.id}`,
    });

    void broadcastToClients({
      type: 'SW_REMINDER_FIRED',
      reason,
      reminder: rem,
    });

    if (rem.repeatEnabled && isDayRecurring(rem.repeatIntervalMinutes)) {
      wsChanged = true;
      if (rem.snoozedUntil) {
        return { ...rem, snoozedUntil: '', updatedAtMs: nowMs };
      }
      return {
        ...rem,
        snoozedUntil: '',
        triggerAt: computeNextIso(rem.triggerAt, rem.repeatIntervalMinutes, nowMs + 1000),
        updatedAtMs: nowMs,
      };
    }

    return rem;
  });

  if (configChanged) {
    await idbPut(SW_CONFIG_KEY, {
      ...cfg,
      firedTargets,
      updatedAt: nowMs,
    });
  }
  if (wsChanged) {
    await idbPut(cfg.activeUid, {
      ...ws,
      reminders: updatedReminders,
    });
  }
}

// Short-horizon timers kept inside the SW thread while alive (resilient to tab throttling)
const swTimers = new Map<string, number>();

function scheduleSWTimers(reminders: SWReminder[]) {
  for (const timerId of swTimers.values()) {
    clearTimeout(timerId);
  }
  swTimers.clear();

  const nowMs = Date.now();
  const maxHorizonMs = 60 * 60 * 1000; // Next 60 minutes

  for (const rem of reminders) {
    if (rem.completed) continue;
    const targetMs = Date.parse(rem.snoozedUntil || rem.triggerAt);
    if (Number.isNaN(targetMs)) continue;
    const delay = targetMs - nowMs;
    if (delay > 0 && delay <= maxHorizonMs) {
      const id = setTimeout(() => {
        swTimers.delete(rem.id);
        void checkAndFireDueRemindersInSW('sw-timer');
      }, delay + 150) as unknown as number;
      swTimers.set(rem.id, id);
    }
  }
}

sw.addEventListener('push', (rawEvent) => {
  const event = rawEvent as {
    data?: { json?: () => unknown; text?: () => string };
    waitUntil: (p: Promise<unknown>) => void;
  };

  event.waitUntil(
    (async () => {
      let payload: Record<string, unknown> = {};
      try {
        if (event.data?.json) {
          payload = (event.data.json() as Record<string, unknown>) || {};
        } else if (event.data?.text) {
          payload = JSON.parse(event.data.text()) as Record<string, unknown>;
        }
      } catch {
        payload = {};
      }

      const reminderId = typeof payload.reminderId === 'string' ? payload.reminderId : 'push';
      const title =
        typeof payload.title === 'string' && payload.title
          ? payload.title
          : 'TemPad Scheduled Alert';
      const body =
        typeof payload.body === 'string' && payload.body
          ? payload.body
          : 'You have an upcoming reminder in TemPad.';
      const isTest = Boolean(payload.isTest || reminderId === 'test');
      const view =
        typeof payload.view === 'string'
          ? payload.view
          : isTest
            ? 'settings'
            : typeof payload.jobId === 'string' && payload.jobId
              ? 'jobs'
              : 'reminders';
      const url = typeof payload.url === 'string' ? payload.url : undefined;

      // Mark locally as fired so opening the app right away doesn't double-fire OS notifications
      const targetStr = typeof payload.targetStr === 'string' ? payload.targetStr : '';
      if (reminderId !== 'push' && reminderId !== 'test' && targetStr) {
        const cfg = await idbGet<SWStoredConfig>(SW_CONFIG_KEY);
        if (cfg) {
          await idbPut(SW_CONFIG_KEY, {
            ...cfg,
            firedTargets: { ...(cfg.firedTargets || {}), [reminderId]: targetStr },
            updatedAt: Date.now(),
          });
        }
      }

      await showReminderNotification({
        id: reminderId,
        title,
        body,
        jobId: typeof payload.jobId === 'string' ? payload.jobId : '',
        triggerAt: typeof payload.triggerAt === 'string' ? payload.triggerAt : '',
        repeatEnabled: Boolean(payload.repeatEnabled),
        repeatIntervalMinutes: Number(payload.repeatIntervalMinutes) || 0,
        tag: typeof payload.tag === 'string' ? payload.tag : `tempad-push-${reminderId}`,
        view,
        url,
        isTest,
      });

      await broadcastToClients({
        type: 'SW_PUSH_RECEIVED',
        payload,
      });
    })()
  );
});

sw.addEventListener('notificationclick', (rawEvent) => {
  const event = rawEvent as {
    action: string;
    notification: Notification;
    waitUntil: (p: Promise<unknown>) => void;
  };
  const data = (event.notification.data || {}) as Record<string, unknown>;
  const reminderId = typeof data.reminderId === 'string' ? data.reminderId : '';
  const jobId = typeof data.jobId === 'string' ? data.jobId : '';
  const view = typeof data.view === 'string' ? data.view : reminderId === 'test' ? 'settings' : 'reminders';
  const action = event.action || 'open';

  event.notification.close();

  event.waitUntil(
    (async () => {
      if ((action === 'snooze-15' || action === 'done') && reminderId) {
        const cfg = await idbGet<SWStoredConfig>(SW_CONFIG_KEY);
        if (cfg?.activeUid) {
          const ws = await idbGet<SWWorkspace>(cfg.activeUid);
          if (ws && Array.isArray(ws.reminders)) {
            const nowMs = Date.now();
            const updated = ws.reminders.map((rem) => {
              if (rem.id !== reminderId) return rem;
              if (action === 'snooze-15') {
                const snoozedIso = new Date(nowMs + 15 * 60 * 1000).toISOString();
                const dayRec = rem.repeatEnabled && isDayRecurring(rem.repeatIntervalMinutes);
                return {
                  ...rem,
                  snoozedUntil: snoozedIso,
                  ...(dayRec ? {} : { triggerAt: snoozedIso }),
                  updatedAtMs: nowMs,
                };
              }
              if (rem.repeatEnabled && isDayRecurring(rem.repeatIntervalMinutes)) {
                return {
                  ...rem,
                  snoozedUntil: '',
                  triggerAt: computeNextIso(rem.triggerAt, rem.repeatIntervalMinutes, nowMs + 1000),
                  updatedAtMs: nowMs,
                };
              }
              return {
                ...rem,
                completed: true,
                repeatEnabled: false,
                snoozedUntil: '',
                updatedAtMs: nowMs,
              };
            });
            const prevRem = ws.reminders.find((r) => r.id === reminderId);
            const prevTargetStr = prevRem ? prevRem.snoozedUntil || prevRem.triggerAt : '';
            await idbPut(cfg.activeUid, { ...ws, reminders: updated });
            if (prevTargetStr) {
              await idbPut(SW_CONFIG_KEY, {
                ...cfg,
                firedTargets: {
                  ...(cfg.firedTargets || {}),
                  [reminderId]: prevTargetStr,
                },
                updatedAt: nowMs,
              });
            }
          }
        }

        await broadcastToClients({
          type: 'SW_REMINDER_ACTION',
          action,
          reminderId,
        });
        return;
      }

      const targetUrl =
        typeof data.url === 'string' && data.url.startsWith('/')
          ? data.url.startsWith(BASE_URL)
            ? data.url
            : withBase(data.url)
          : BASE_URL;
      const clientsList = await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      if (clientsList.length > 0) {
        const targetClient = clientsList.find((c) => c.focused) || clientsList[0];
        if (targetClient.focus) await targetClient.focus();
        targetClient.postMessage({
          type: 'SW_REMINDER_FOCUS',
          reminderId,
          jobId,
          view,
          url: targetUrl,
        });
        return;
      }

      await sw.clients.openWindow(targetUrl);
    })()
  );
});

// Automatically refresh browser push subscription if the push service rotates keys in background
sw.addEventListener('pushsubscriptionchange', (rawEvent) => {
  const event = rawEvent as {
    oldSubscription?: PushSubscription | null;
    newSubscription?: PushSubscription | null;
    waitUntil: (p: Promise<unknown>) => void;
  };

  event.waitUntil(
    (async () => {
      try {
        let sub = event.newSubscription || null;
        if (!sub) {
          let applicationServerKey: BufferSource | undefined =
            event.oldSubscription?.options?.applicationServerKey || undefined;
          if (!applicationServerKey) {
            const resp = await fetch('/api/push/vapid-public-key');
            if (resp.ok) {
              const json = (await resp.json()) as { publicKey?: string };
              if (json.publicKey) {
                applicationServerKey = urlBase64ToUint8ArraySW(json.publicKey);
              }
            }
          }
          if (!applicationServerKey) return;
          sub = await sw.registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey,
          });
        }

        const regResp = await fetch('/api/push/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: sub.toJSON() }),
        });

        if (regResp.ok) {
          const data = (await regResp.json()) as {
            subscriptionId?: string;
            pushToken?: string;
            vapidPublicKey?: string;
          };
          await broadcastToClients({
            type: 'SW_SUBSCRIPTION_ROTATED',
            credential: {
              subscriptionId: data.subscriptionId || '',
              pushToken: data.pushToken || '',
              endpoint: sub.endpoint,
              vapidPublicKey: data.vapidPublicKey || '',
              updatedAt: Date.now(),
            },
          });
        }
      } catch {
        // Will re-register next time app opens
      }
    })()
  );
});

sw.addEventListener('periodicsync', (rawEvent) => {
  const event = rawEvent as { tag?: string; waitUntil: (p: Promise<unknown>) => void };
  if (event.tag === 'tempad-reminder-check') {
    event.waitUntil(checkAndFireDueRemindersInSW('periodicsync'));
  }
});

sw.addEventListener('sync', (rawEvent) => {
  const event = rawEvent as { tag?: string; waitUntil: (p: Promise<unknown>) => void };
  if (event.tag === 'tempad-reminder-sync') {
    event.waitUntil(checkAndFireDueRemindersInSW('sync'));
  }
});

sw.addEventListener('message', (rawEvent) => {
  const event = rawEvent as { data?: Record<string, unknown>; waitUntil?: (p: Promise<unknown>) => void };
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'SKIP_WAITING') {
    void sw.skipWaiting();
  } else if (msg.type === 'CHECK_DUE_REMINDERS') {
    const p = checkAndFireDueRemindersInSW('client-message');
    if (event.waitUntil) event.waitUntil(p);
  } else if (msg.type === 'SCHEDULE_SW_TIMERS' && Array.isArray(msg.reminders)) {
    scheduleSWTimers(msg.reminders as SWReminder[]);
  } else if (
    msg.type === 'SYNC_FIRED_TARGET' &&
    typeof msg.reminderId === 'string' &&
    typeof msg.targetStr === 'string' &&
    msg.targetStr
  ) {
    const remId = msg.reminderId;
    const targetStr = msg.targetStr;
    const p = (async () => {
      const cfg = await idbGet<SWStoredConfig>(SW_CONFIG_KEY);
      if (cfg) {
        await idbPut(SW_CONFIG_KEY, {
          ...cfg,
          firedTargets: { ...(cfg.firedTargets || {}), [remId]: targetStr },
          updatedAt: Date.now(),
        });
      }
    })();
    if (event.waitUntil) event.waitUntil(p);
  } else if (msg.type === 'CLEAR_REMINDER_NOTIFICATION' && typeof msg.reminderId === 'string') {
    const remId = msg.reminderId;
    const targetStr = typeof msg.targetStr === 'string' ? msg.targetStr : '';
    const p = (async () => {
      const reg = sw.registration as SWRegistration & {
        getNotifications?: (filter?: { tag?: string }) => Promise<Notification[]>;
      };
      if (typeof reg.getNotifications === 'function') {
        const list = await reg.getNotifications();
        list.forEach((n) => {
          const data = (n.data || {}) as { reminderId?: string };
          if (
            data.reminderId === remId ||
            n.tag === `tempad-rem-${remId}` ||
            n.tag === `tempad-push-${remId}`
          ) {
            n.close();
          }
        });
      }
      if (targetStr) {
        const cfg = await idbGet<SWStoredConfig>(SW_CONFIG_KEY);
        if (cfg) {
          await idbPut(SW_CONFIG_KEY, {
            ...cfg,
            firedTargets: { ...(cfg.firedTargets || {}), [remId]: targetStr },
            updatedAt: Date.now(),
          });
        }
      }
    })();
    if (event.waitUntil) event.waitUntil(p);
  }
});
