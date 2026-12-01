import {
  type ApiRequest,
  type ApiResponse,
  type DevicePushRecord,
  type PushSubscriptionPayload,
  type ScheduledReminderItem,
  clampText,
  computeSubscriptionId,
  deletePushSubscriptionInFirestore,
  devicePushRegistry,
  dispatchWebPush,
  extractBearerToken,
  extractFirebaseTokenHeader,
  fetchPushSubscriptionFromFirestore,
  parseAndValidateSubscription,
  readJsonBody,
  resolveVapidConfig,
  sealPushToken,
  sendJson,
  unsealPushToken,
  upsertPushSubscriptionInFirestore,
  verifyFirebaseIdToken,
} from './push.ts';

function allowMethod(req: ApiRequest, res: ApiResponse, method: 'GET' | 'POST'): boolean {
  if ((req.method || 'GET').toUpperCase() !== method) {
    res.setHeader('Allow', method);
    sendJson(res, 405, { error: `Method ${req.method} not allowed` });
    return false;
  }
  return true;
}

async function authorizePushCaller(
  req: ApiRequest,
  body: Record<string, unknown>
): Promise<{
  subscriptionId: string;
  subscription: PushSubscriptionPayload;
  uid: string;
  deviceId: string;
  record: DevicePushRecord | null;
  firebaseToken: string;
} | null> {
  const vapid = resolveVapidConfig();
  const subscriptionId = clampText(body.subscriptionId, 128);
  const bearer = extractBearerToken(req);
  const firebaseToken = extractFirebaseTokenHeader(req);

  if (bearer) {
    const unsealed = unsealPushToken(bearer, vapid, subscriptionId || undefined);
    if (unsealed) {
      const existing = devicePushRegistry.get(unsealed.subscriptionId) || null;
      return {
        subscriptionId: unsealed.subscriptionId,
        subscription: existing?.subscription || unsealed.subscription,
        uid: unsealed.uid,
        deviceId: unsealed.deviceId,
        record: existing,
        firebaseToken,
      };
    }

    if (subscriptionId) {
      const existing = devicePushRegistry.get(subscriptionId);
      if (existing && existing.pushToken === bearer) {
        return {
          subscriptionId,
          subscription: existing.subscription,
          uid: existing.uid,
          deviceId: existing.deviceId,
          record: existing,
          firebaseToken,
        };
      }
    }
  }

  // Fallback authorization: verified Firebase ID token + Firestore subscription lookup
  if (firebaseToken && subscriptionId) {
    const verified = await verifyFirebaseIdToken(firebaseToken);
    if (verified) {
      const existing = devicePushRegistry.get(subscriptionId);
      if (existing && existing.uid === verified.uid) {
        return {
          subscriptionId,
          subscription: existing.subscription,
          uid: verified.uid,
          deviceId: existing.deviceId,
          record: existing,
          firebaseToken,
        };
      }
      const fsSub = await fetchPushSubscriptionFromFirestore(
        verified.uid,
        firebaseToken,
        subscriptionId
      );
      if (fsSub) {
        return {
          subscriptionId,
          subscription: fsSub,
          uid: verified.uid,
          deviceId: 'dev_firestore',
          record: null,
          firebaseToken,
        };
      }
    }
  }

  return null;
}

export async function handleHealth(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!allowMethod(req, res, 'GET')) return;
  const vapid = resolveVapidConfig();
  sendJson(res, 200, {
    ok: true,
    webPushReady: vapid.configured,
    vapidConfigured: vapid.configuredFromEnv,
    vapidPublicKeyConfigured: Boolean(process.env.VAPID_PUBLIC_KEY?.trim()),
    vapidPrivateKeyConfigured: Boolean(process.env.VAPID_PRIVATE_KEY?.trim()),
    vapidSubjectConfigured: vapid.subjectConfigured,
    runtime: process.env.VERCEL === '1' ? 'vercel-serverless' : 'node-server',
    activeSubscriptions: devicePushRegistry.size,
  });
}

export async function handleVapidPublicKey(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!allowMethod(req, res, 'GET')) return;
  const vapid = resolveVapidConfig();
  if (!vapid.configured) {
    sendJson(res, 503, {
      error: vapid.error || 'VAPID environment variables are not configured.',
      missingVars: vapid.missingVars,
    });
    return;
  }
  sendJson(res, 200, {
    publicKey: vapid.publicKey,
    configuredFromEnv: vapid.configuredFromEnv,
    subjectConfigured: vapid.subjectConfigured,
  });
}

export async function handleRegister(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!allowMethod(req, res, 'POST')) return;
  const vapid = resolveVapidConfig();
  if (!vapid.configured) {
    sendJson(res, 503, {
      error: vapid.error || 'Web Push VAPID environment variables are not configured.',
      missingVars: vapid.missingVars,
    });
    return;
  }

  const body = await readJsonBody(req);
  const validSub = parseAndValidateSubscription(body.subscription);
  if (!validSub) {
    sendJson(res, 400, { error: 'Invalid Web Push subscription payload' });
    return;
  }

  const deviceId = clampText(body.deviceId, 128) || 'dev_unknown';
  const deviceName = clampText(body.deviceName, 120) || 'Browser Device';
  const platform = clampText(body.platform, 60) || 'Web';
  const subscriptionId = computeSubscriptionId(validSub.endpoint);

  const firebaseToken = extractFirebaseTokenHeader(req);
  const verifiedUser = firebaseToken ? await verifyFirebaseIdToken(firebaseToken) : null;
  const uid = verifiedUser?.uid || '';

  const pushToken = sealPushToken(
    {
      subscriptionId,
      uid,
      deviceId,
      subscription: validSub,
    },
    vapid
  );

  const existing = devicePushRegistry.get(subscriptionId);
  const record: DevicePushRecord = {
    subscriptionId,
    pushToken,
    uid: uid || existing?.uid || '',
    deviceId,
    deviceName,
    platform,
    subscription: validSub,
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

  let persistedToFirestore = false;
  if (verifiedUser && firebaseToken) {
    persistedToFirestore = await upsertPushSubscriptionInFirestore({
      uid: verifiedUser.uid,
      idToken: firebaseToken,
      subscriptionId,
      deviceId,
      deviceName,
      platform,
      subscription: validSub,
      vapidPublicKey: vapid.publicKey,
      enabled: true,
    });
  }

  sendJson(res, 200, {
    ok: true,
    subscriptionId,
    pushToken,
    vapidPublicKey: vapid.publicKey,
    persistedToFirestore,
  });
}

export async function handleSyncReminders(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!allowMethod(req, res, 'POST')) return;
  const vapid = resolveVapidConfig();
  if (!vapid.configured) {
    sendJson(res, 503, {
      error: vapid.error || 'VAPID keys are not configured.',
      missingVars: vapid.missingVars,
    });
    return;
  }
  const body = await readJsonBody(req);
  const auth = await authorizePushCaller(req, body);
  if (!auth) {
    sendJson(res, 401, { error: 'Invalid or expired push subscription authorization' });
    return;
  }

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

  const rec: DevicePushRecord = auth.record || {
    subscriptionId: auth.subscriptionId,
    pushToken: extractBearerToken(req),
    uid: auth.uid,
    deviceId: auth.deviceId,
    deviceName: 'Browser Device',
    platform: 'Web',
    subscription: auth.subscription,
    reminders: [],
    firedTargets: new Map(),
    notificationsEnabled: true,
    quietHoursEnabled: false,
    quietHoursStart: '22:00',
    quietHoursEnd: '07:00',
    tzOffsetMinutes: 0,
    updatedAt: Date.now(),
  };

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
  devicePushRegistry.set(auth.subscriptionId, rec);

  sendJson(res, 200, { ok: true, scheduledCount: sanitized.length });
}

export async function handleTestPush(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!allowMethod(req, res, 'POST')) return;
  const vapid = resolveVapidConfig();
  if (!vapid.configured) {
    sendJson(res, 503, {
      error: vapid.error || 'VAPID keys are not configured.',
      missingVars: vapid.missingVars,
    });
    return;
  }

  const body = await readJsonBody(req);
  const auth = await authorizePushCaller(req, body);
  if (!auth) {
    sendJson(res, 401, { error: 'Invalid or expired push subscription authorization' });
    return;
  }

  const result = await dispatchWebPush(
    auth.subscription,
    {
      reminderId: 'test',
      title: 'Background Push Active',
      body: 'TemPad can deliver real-time alerts even when the app is closed or locked.',
      view: 'settings',
      url: '/?view=settings',
      tag: 'tempad-push-test',
      isTest: true,
    },
    vapid
  );

  if (!result.ok) {
    if (result.expired) {
      devicePushRegistry.delete(auth.subscriptionId);
      if (auth.uid && auth.firebaseToken) {
        const verified = await verifyFirebaseIdToken(auth.firebaseToken);
        if (verified && verified.uid === auth.uid) {
          await deletePushSubscriptionInFirestore(
            verified.uid,
            auth.firebaseToken,
            auth.subscriptionId
          );
        }
      }
    }
    sendJson(res, 502, {
      error: result.error || 'Push service rejected or expired this subscription.',
      expired: result.expired,
    });
    return;
  }

  sendJson(res, 200, { ok: true });
}

export async function handleSendPush(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!allowMethod(req, res, 'POST')) return;
  const vapid = resolveVapidConfig();
  if (!vapid.configured) {
    sendJson(res, 503, {
      error: vapid.error || 'VAPID keys are not configured.',
      missingVars: vapid.missingVars,
    });
    return;
  }

  const body = await readJsonBody(req);
  const auth = await authorizePushCaller(req, body);
  if (!auth) {
    sendJson(res, 401, { error: 'Invalid or expired push subscription authorization' });
    return;
  }

  const title = clampText(body.title, 200);
  const messageBody = clampText(body.body, 500);
  if (!title) {
    sendJson(res, 400, { error: 'Notification title is required' });
    return;
  }

  const reminderId = clampText(body.reminderId, 128) || 'push';
  const jobId = clampText(body.jobId, 128);
  const view = clampText(body.view, 40) || (jobId ? 'jobs' : 'reminders');
  const url =
    reminderId !== 'push'
      ? `/?view=${encodeURIComponent(view)}&reminder=${encodeURIComponent(reminderId)}${
          jobId ? `&jobId=${encodeURIComponent(jobId)}` : ''
        }`
      : `/?view=${encodeURIComponent(view)}${jobId ? `&jobId=${encodeURIComponent(jobId)}` : ''}`;

  const result = await dispatchWebPush(
    auth.subscription,
    {
      reminderId,
      title,
      body: messageBody || 'You have a TemPad notification.',
      type: clampText(body.type, 60) || 'Reminder',
      jobId,
      jobName: clampText(body.jobName, 160),
      triggerAt: clampText(body.triggerAt, 50),
      targetStr: clampText(body.targetStr, 50),
      repeatEnabled: Boolean(body.repeatEnabled),
      repeatIntervalMinutes: Number(body.repeatIntervalMinutes) || 0,
      view,
      url,
      tag: clampText(body.tag, 128) || `tempad-push-${reminderId}`,
    },
    vapid
  );

  if (!result.ok) {
    if (result.expired) {
      devicePushRegistry.delete(auth.subscriptionId);
      if (auth.uid && auth.firebaseToken) {
        const verified = await verifyFirebaseIdToken(auth.firebaseToken);
        if (verified && verified.uid === auth.uid) {
          await deletePushSubscriptionInFirestore(
            verified.uid,
            auth.firebaseToken,
            auth.subscriptionId
          );
        }
      }
    }
    sendJson(res, 502, {
      error: result.error || 'Failed to deliver Web Push notification.',
      expired: result.expired,
    });
    return;
  }

  sendJson(res, 200, { ok: true });
}

export async function handleUnregister(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!allowMethod(req, res, 'POST')) return;
  const vapid = resolveVapidConfig();
  if (!vapid.configured) {
    sendJson(res, 503, {
      error: vapid.error || 'VAPID keys are not configured.',
      missingVars: vapid.missingVars,
    });
    return;
  }
  const body = await readJsonBody(req);
  const auth = await authorizePushCaller(req, body);
  if (!auth) {
    sendJson(res, 401, { error: 'Invalid or expired push subscription authorization' });
    return;
  }

  devicePushRegistry.delete(auth.subscriptionId);

  let deletedFromFirestore = false;
  if (auth.uid && auth.firebaseToken) {
    const verified = await verifyFirebaseIdToken(auth.firebaseToken);
    if (verified && verified.uid === auth.uid) {
      deletedFromFirestore = await deletePushSubscriptionInFirestore(
        verified.uid,
        auth.firebaseToken,
        auth.subscriptionId
      );
    }
  }

  sendJson(res, 200, { ok: true, deletedFromFirestore });
}
