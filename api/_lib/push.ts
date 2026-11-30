import crypto from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import net from 'node:net';
import path from 'node:path';
import * as webpush from 'web-push';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseAppletConfig(): FirebaseAppletConfig {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    new URL('../../firebase-applet-config.json', import.meta.url),
  ];
  for (const candidate of candidates) {
    try {
      const raw = fs.readFileSync(candidate, 'utf8');
      const parsed = JSON.parse(raw) as Partial<FirebaseAppletConfig>;
      if (parsed && typeof parsed.projectId === 'string' && parsed.projectId) {
        return {
          projectId: parsed.projectId,
          firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)',
        };
      }
    } catch {
      // Try next candidate
    }
  }
  return {
    projectId: process.env.FIREBASE_PROJECT_ID?.trim() || 'gen-lang-client-0326714410',
    firestoreDatabaseId:
      process.env.FIRESTORE_DATABASE_ID?.trim() ||
      'ai-studio-edd089a1-5fb6-4a8b-9f57-48e796efbff5',
  };
}

const firebaseConfig = loadFirebaseAppletConfig();

export interface ApiRequest extends IncomingMessage {
  body?: unknown;
  query?: Record<string, unknown>;
}

export interface ApiResponse extends ServerResponse {
  status?: (code: number) => ApiResponse;
  json?: (data: unknown) => void;
  send?: (body: unknown) => void;
}

export interface PushSubscriptionPayload {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface ScheduledReminderItem {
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

export interface DevicePushRecord {
  subscriptionId: string;
  pushToken: string;
  uid: string;
  deviceId: string;
  deviceName: string;
  platform: string;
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

interface SealedPushTokenPayload {
  v: 1;
  subscriptionId: string;
  uid: string;
  deviceId: string;
  subscription: PushSubscriptionPayload;
  iat: number;
}

export interface VapidResolution {
  configured: boolean;
  configuredFromEnv: boolean;
  publicKey: string;
  privateKey: string;
  subject: string;
  subjectConfigured: boolean;
  missingVars: string[];
  error?: string;
}

const ALLOWED_PUSH_HOST_SUFFIXES = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'push.services.mozilla.com',
  'web.push.apple.com',
  'notify.windows.com',
  'wns.windows.com',
  'push.samsungosp.com',
  'push.api.opera.com',
];

const DEV_EPHEMERAL_KEYS = webpush.generateVAPIDKeys();
const DEV_EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

export const devicePushRegistry = new Map<string, DevicePushRecord>();

export function clampText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function isValidFirebaseId(id: string): boolean {
  return id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_\-]+$/.test(id);
}

export function isAllowedPushEndpoint(rawUrl: unknown): rawUrl is string {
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

export function parseAndValidateSubscription(rawSub: unknown): PushSubscriptionPayload | null {
  if (!rawSub || typeof rawSub !== 'object') return null;
  const sub = rawSub as Partial<PushSubscriptionPayload>;
  if (!isAllowedPushEndpoint(sub.endpoint)) return null;
  if (!sub.keys || typeof sub.keys !== 'object') return null;
  const { p256dh, auth } = sub.keys as { p256dh?: unknown; auth?: unknown };
  if (
    typeof p256dh !== 'string' ||
    typeof auth !== 'string' ||
    p256dh.length < 16 ||
    p256dh.length > 512 ||
    auth.length < 8 ||
    auth.length > 256
  ) {
    return null;
  }
  return {
    endpoint: sub.endpoint,
    expirationTime: typeof sub.expirationTime === 'number' ? sub.expirationTime : null,
    keys: { p256dh, auth },
  };
}

export function computeSubscriptionId(endpoint: string): string {
  return crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 32);
}

function normalizeVapidSubject(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(trimmed)) return trimmed;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return `mailto:${trimmed}`;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return trimmed;
  } catch {
    // invalid URL
  }
  return '';
}

function isValidUrlSafeBase64(val: string, minLen: number): boolean {
  return val.length >= minLen && val.length <= 256 && /^[A-Za-z0-9\-_]+={0,2}$/.test(val);
}

export function resolveVapidConfig(): VapidResolution {
  const rawPublic = clampText(process.env.VAPID_PUBLIC_KEY, 256);
  const rawPrivate = clampText(process.env.VAPID_PRIVATE_KEY, 256);
  const rawSubject = clampText(process.env.VAPID_SUBJECT, 200);
  const normalizedSubject = normalizeVapidSubject(rawSubject);

  const missingVars: string[] = [];
  if (!rawPublic) missingVars.push('VAPID_PUBLIC_KEY');
  if (!rawPrivate) missingVars.push('VAPID_PRIVATE_KEY');
  if (!rawSubject) missingVars.push('VAPID_SUBJECT');

  const isServerlessOrProd =
    process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';

  if (rawPublic && rawPrivate) {
    if (!isValidUrlSafeBase64(rawPublic, 64) || !isValidUrlSafeBase64(rawPrivate, 32)) {
      return {
        configured: false,
        configuredFromEnv: false,
        publicKey: '',
        privateKey: '',
        subject: '',
        subjectConfigured: Boolean(normalizedSubject),
        missingVars,
        error: 'Configured VAPID keys have an invalid base64url format.',
      };
    }

    const effectiveSubject = normalizedSubject || 'mailto:notifications@tempad.app';
    return {
      configured: true,
      configuredFromEnv: true,
      publicKey: rawPublic,
      privateKey: rawPrivate,
      subject: effectiveSubject,
      subjectConfigured: Boolean(normalizedSubject),
      missingVars,
    };
  }

  if (isServerlessOrProd) {
    return {
      configured: false,
      configuredFromEnv: false,
      publicKey: '',
      privateKey: '',
      subject: '',
      subjectConfigured: Boolean(normalizedSubject),
      missingVars,
      error: `Missing required VAPID environment variable(s): ${missingVars.join(', ')}`,
    };
  }

  // Local development fallback so AI Studio preview remains functional without env secrets
  return {
    configured: true,
    configuredFromEnv: false,
    publicKey: DEV_EPHEMERAL_KEYS.publicKey,
    privateKey: DEV_EPHEMERAL_KEYS.privateKey,
    subject: normalizedSubject || 'mailto:notifications@tempad.app',
    subjectConfigured: Boolean(normalizedSubject),
    missingVars,
  };
}

function getTokenEncryptionKey(vapid: VapidResolution): Buffer {
  const ikm = vapid.configuredFromEnv
    ? `${vapid.privateKey}:${vapid.publicKey}`
    : DEV_EPHEMERAL_SECRET;
  const derived = crypto.hkdfSync(
    'sha256',
    Buffer.from(ikm, 'utf8'),
    Buffer.from('tempad-push-token-salt-v1', 'utf8'),
    Buffer.from('tempad-push-token-aes256gcm', 'utf8'),
    32
  );
  return Buffer.from(derived);
}

export function sealPushToken(
  payload: Omit<SealedPushTokenPayload, 'v' | 'iat'>,
  vapid: VapidResolution
): string {
  const key = getTokenEncryptionKey(vapid);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const fullPayload: SealedPushTokenPayload = {
    v: 1,
    ...payload,
    iat: Date.now(),
  };
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(fullPayload), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    'v1',
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
}

export function unsealPushToken(
  token: string,
  vapid: VapidResolution,
  expectedSubscriptionId?: string
): SealedPushTokenPayload | null {
  if (!token || typeof token !== 'string' || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;

  try {
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const ciphertext = Buffer.from(parts[3], 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) return null;

    const key = getTokenEncryptionKey(vapid);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(plain) as Partial<SealedPushTokenPayload>;

    if (
      parsed.v !== 1 ||
      typeof parsed.subscriptionId !== 'string' ||
      !parsed.subscriptionId ||
      (expectedSubscriptionId && parsed.subscriptionId !== expectedSubscriptionId)
    ) {
      return null;
    }

    const validSub = parseAndValidateSubscription(parsed.subscription);
    if (!validSub) return null;

    return {
      v: 1,
      subscriptionId: parsed.subscriptionId,
      uid: typeof parsed.uid === 'string' ? parsed.uid : '',
      deviceId: typeof parsed.deviceId === 'string' ? parsed.deviceId : 'dev_unknown',
      subscription: validSub,
      iat: typeof parsed.iat === 'number' ? parsed.iat : Date.now(),
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(req: ApiRequest): string {
  const auth = req.headers.authorization;
  if (!auth || typeof auth !== 'string') return '';
  const match = auth.match(/^Bearer\s+([A-Za-z0-9_\-\.]+)$/i);
  return match ? match[1] : '';
}

export function extractFirebaseTokenHeader(req: ApiRequest): string {
  const raw = req.headers['x-firebase-token'];
  if (typeof raw !== 'string') return '';
  return raw.trim();
}

// ── Firebase ID Token Verification (No IAM required) ──────────────────────────
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && now < cachedCerts.expiresAt) {
    return cachedCerts.certs;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('Failed to load Firebase verification certificates');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(86400, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  const certs = (await resp.json()) as Record<string, string>;
  cachedCerts = { certs, expiresAt: now + maxAgeSec * 1000 };
  return certs;
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
}

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<VerifiedFirebaseUser | null> {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 8192) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      return null;
    }

    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };

    const projectId = firebaseConfig.projectId;
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      !projectId ||
      payload.aud !== projectId ||
      payload.iss !== `https://securetoken.google.com/${projectId}` ||
      typeof payload.sub !== 'string' ||
      !isValidFirebaseId(payload.sub) ||
      payload.email_verified !== true ||
      typeof payload.exp !== 'number' ||
      payload.exp <= nowSec ||
      typeof payload.iat !== 'number' ||
      payload.iat > nowSec + 300
    ) {
      return null;
    }

    const certs = await getGooglePublicCerts();
    const pem = certs[header.kid];
    if (!pem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const sigOk = verifier.verify(pem, Buffer.from(parts[2], 'base64url'));
    if (!sigOk) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
    };
  } catch {
    return null;
  }
}

// ── Firestore REST Persistence (uses verified caller ID token) ───────────────
function firestoreDocPath(uid: string, subscriptionId: string): string {
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  return `projects/${firebaseConfig.projectId}/databases/${databaseId}/documents/users/${encodeURIComponent(
    uid
  )}/pushSubscriptions/${encodeURIComponent(subscriptionId)}`;
}

export async function upsertPushSubscriptionInFirestore(params: {
  uid: string;
  idToken: string;
  subscriptionId: string;
  deviceId: string;
  deviceName: string;
  platform: string;
  subscription: PushSubscriptionPayload;
  vapidPublicKey: string;
  enabled: boolean;
}): Promise<boolean> {
  if (!firebaseConfig.projectId || !isValidFirebaseId(params.uid) || !isValidFirebaseId(params.subscriptionId)) {
    return false;
  }
  const docName = firestoreDocPath(params.uid, params.subscriptionId);
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  const docUrl = `https://firestore.googleapis.com/v1/${docName}`;
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${databaseId}/documents:commit`;

  try {
    const existingResp = await fetch(docUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${params.idToken}` },
    });
    const exists = existingResp.ok;

    const fields: Record<string, unknown> = {
      id: { stringValue: params.subscriptionId },
      uid: { stringValue: params.uid },
      deviceId: { stringValue: clampText(params.deviceId, 128) || 'dev_unknown' },
      deviceName: { stringValue: clampText(params.deviceName, 120) || 'Browser Device' },
      platform: { stringValue: clampText(params.platform, 60) || 'Web' },
      endpoint: { stringValue: params.subscription.endpoint },
      keys: {
        mapValue: {
          fields: {
            p256dh: { stringValue: params.subscription.keys.p256dh },
            auth: { stringValue: params.subscription.keys.auth },
          },
        },
      },
      vapidPublicKey: { stringValue: clampText(params.vapidPublicKey, 256) },
      enabled: { booleanValue: params.enabled },
    };

    const fieldTransforms = [
      { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
      ...(exists ? [] : [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }]),
    ];

    const write: Record<string, unknown> = {
      update: {
        name: docName,
        fields,
      },
      updateTransforms: fieldTransforms,
      currentDocument: { exists },
    };

    if (exists) {
      write.updateMask = {
        fieldPaths: [
          'deviceId',
          'deviceName',
          'platform',
          'endpoint',
          'keys',
          'vapidPublicKey',
          'enabled',
        ],
      };
    }

    const commitResp = await fetch(commitUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.idToken}`,
      },
      body: JSON.stringify({ writes: [write] }),
    });
    return commitResp.ok;
  } catch {
    return false;
  }
}

export async function fetchPushSubscriptionFromFirestore(
  uid: string,
  idToken: string,
  subscriptionId: string
): Promise<PushSubscriptionPayload | null> {
  if (!firebaseConfig.projectId || !isValidFirebaseId(uid) || !isValidFirebaseId(subscriptionId)) {
    return null;
  }
  const docUrl = `https://firestore.googleapis.com/v1/${firestoreDocPath(uid, subscriptionId)}`;
  try {
    const resp = await fetch(docUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      fields?: {
        endpoint?: { stringValue?: string };
        keys?: {
          mapValue?: {
            fields?: {
              p256dh?: { stringValue?: string };
              auth?: { stringValue?: string };
            };
          };
        };
      };
    };
    const endpoint = json.fields?.endpoint?.stringValue;
    const p256dh = json.fields?.keys?.mapValue?.fields?.p256dh?.stringValue;
    const auth = json.fields?.keys?.mapValue?.fields?.auth?.stringValue;
    return parseAndValidateSubscription({ endpoint, keys: { p256dh, auth } });
  } catch {
    return null;
  }
}

export async function deletePushSubscriptionInFirestore(
  uid: string,
  idToken: string,
  subscriptionId: string
): Promise<boolean> {
  if (!firebaseConfig.projectId || !isValidFirebaseId(uid) || !isValidFirebaseId(subscriptionId)) {
    return false;
  }
  const docUrl = `https://firestore.googleapis.com/v1/${firestoreDocPath(uid, subscriptionId)}`;
  try {
    const resp = await fetch(docUrl, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    return resp.ok || resp.status === 404;
  } catch {
    return false;
  }
}

// ── Web Push Protocol Delivery ───────────────────────────────────────────────
export async function dispatchWebPush(
  subscription: PushSubscriptionPayload,
  payload: Record<string, unknown>,
  vapid: VapidResolution
): Promise<{ ok: boolean; expired: boolean; statusCode: number; error?: string }> {
  if (!vapid.configured) {
    return {
      ok: false,
      expired: false,
      statusCode: 503,
      error: vapid.error || 'VAPID keys are not configured on the server.',
    };
  }
  try {
    await webpush.sendNotification(subscription, JSON.stringify(payload), {
      TTL: 86400,
      urgency: 'high',
      vapidDetails: {
        subject: vapid.subject,
        publicKey: vapid.publicKey,
        privateKey: vapid.privateKey,
      },
    });
    return { ok: true, expired: false, statusCode: 201 };
  } catch (err) {
    const statusCode =
      typeof err === 'object' && err !== null && 'statusCode' in err
        ? Number((err as { statusCode?: unknown }).statusCode)
        : 0;
    const expired = statusCode === 404 || statusCode === 410;
    const message =
      err instanceof Error ? err.message : 'Push service failed to deliver notification.';
    return { ok: false, expired, statusCode, error: message };
  }
}

// ── Node/Express Background Scheduler Helpers ────────────────────────────────
export function isDayBasedRecurrence(mins: number): boolean {
  return Number.isFinite(mins) && mins >= 1440 && mins % 1440 === 0;
}

export function computeNextRecurrenceServer(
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

export function isWithinQuietHoursServer(rec: DevicePushRecord, nowMs: number): boolean {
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

export async function runBackgroundPushTick(): Promise<void> {
  if (devicePushRegistry.size === 0) return;
  const vapid = resolveVapidConfig();
  if (!vapid.configured) return;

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

      const result = await dispatchWebPush(
        rec.subscription,
        {
          reminderId: rem.id,
          title: rem.title,
          body: rem.body,
          type: rem.type,
          jobId: rem.jobId,
          jobName: rem.jobName,
          triggerAt: rem.triggerAt,
          targetStr,
          view: 'reminders',
          repeatEnabled: rem.repeatEnabled,
          repeatIntervalMinutes: rem.repeatIntervalMinutes,
          tag: `tempad-rem-${rem.id}`,
        },
        vapid
      );

      if (result.expired) {
        devicePushRegistry.delete(rec.subscriptionId);
        break;
      }

      if (result.ok && dayRecurring) {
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

// ── HTTP Helper Utilities (Vercel + Express compatible) ───────────────────────
export function sendJson(res: ApiResponse, statusCode: number, data: unknown): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const nextRes = res.status?.(statusCode);
  if (nextRes?.json) {
    nextRes.json(data);
    return;
  }
  res.statusCode = statusCode;
  res.end(JSON.stringify(data));
}

export async function readJsonBody(req: ApiRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }

  return await new Promise<Record<string, unknown>>((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    const MAX_BYTES = 256 * 1024;
    req.on('data', (chunk: Buffer | string) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      total += buf.length;
      if (total <= MAX_BYTES) {
        chunks.push(buf);
      }
    });
    req.on('end', () => {
      if (chunks.length === 0 || total > MAX_BYTES) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(
          parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : {}
        );
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}
