import { useCallback, useEffect, useRef, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, query, where } from 'firebase/firestore';
import { auth, db } from '../firebase/config';
import {
  DEFAULT_NAV_ORDER,
  computeNextRecurrenceIso,
  isDayBasedRecurrence,
  type AppView,
  type Reminder,
  type RingtonePattern,
  type UserPreferences,
} from '../types/tempad';
import {
  LOCAL_OFFLINE_UID,
  clearCustomRingtoneAudio,
  clearPushCredential,
  loadCustomRingtoneAudio,
  loadPushCredential,
  loadSWSharedConfig,
  saveCustomRingtoneAudio,
  savePushCredential,
  saveSWSharedConfig,
} from '../utils/offlineStore';
import { getDeviceInfo } from '../utils/formatters';

export interface PushSubscriptionDoc {
  id: string;
  deviceId: string;
  deviceName: string;
  platform: string;
  enabled: boolean;
  updatedAtMs: number;
}

export interface LocalNotificationSettings {
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  ringtoneLoop: boolean;
  ringtonePattern: RingtonePattern;
  customRingtoneName: string;
  fullScreenAlarm: boolean;
  vibrationEnabled: boolean;
  audioUnlocked: boolean;
}

export type BackgroundPushStatus = 'unsupported' | 'unsubscribed' | 'subscribed' | 'blocked';

const LOCAL_NOTIF_KEY = 'tempad_local_notif_settings';
const FIRED_MAP_KEY = 'tempad_fired_reminders_v1';
const ALLOWED_PATTERNS = new Set<RingtonePattern>([
  'classic-ring',
  'alarm-bell',
  'digital-alarm',
  'gentle-chime',
  'custom',
]);

function loadLocalSettings(): LocalNotificationSettings {
  try {
    const raw = localStorage.getItem(LOCAL_NOTIF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        const pattern =
          typeof parsed.ringtonePattern === 'string' &&
          ALLOWED_PATTERNS.has(parsed.ringtonePattern as RingtonePattern)
            ? (parsed.ringtonePattern as RingtonePattern)
            : 'classic-ring';
        return {
          notificationsEnabled:
            typeof parsed.notificationsEnabled === 'boolean' ? parsed.notificationsEnabled : true,
          soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
          ringtoneLoop: typeof parsed.ringtoneLoop === 'boolean' ? parsed.ringtoneLoop : true,
          ringtonePattern: pattern,
          customRingtoneName:
            typeof parsed.customRingtoneName === 'string' ? parsed.customRingtoneName : '',
          fullScreenAlarm:
            typeof parsed.fullScreenAlarm === 'boolean' ? parsed.fullScreenAlarm : true,
          vibrationEnabled:
            typeof parsed.vibrationEnabled === 'boolean' ? parsed.vibrationEnabled : true,
          audioUnlocked: Boolean(parsed.audioUnlocked),
        };
      }
    }
  } catch {
    // ignore
  }
  return {
    notificationsEnabled: true,
    soundEnabled: true,
    ringtoneLoop: true,
    ringtonePattern: 'classic-ring',
    customRingtoneName: '',
    fullScreenAlarm: true,
    vibrationEnabled: true,
    audioUnlocked: false,
  };
}

function loadFiredMap(): Map<string, { target: string; firedAt: number }> {
  const map = new Map<string, { target: string; firedAt: number }>();
  try {
    const raw = localStorage.getItem(FIRED_MAP_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, { target?: string; firedAt?: number }>;
      if (parsed && typeof parsed === 'object') {
        const cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
        for (const [id, entry] of Object.entries(parsed)) {
          if (
            entry &&
            typeof entry.target === 'string' &&
            typeof entry.firedAt === 'number' &&
            entry.firedAt > cutoff
          ) {
            map.set(id, { target: entry.target, firedAt: entry.firedAt });
          }
        }
      }
    }
  } catch {
    // ignore
  }
  return map;
}

function saveFiredMap(map: Map<string, { target: string; firedAt: number }>) {
  try {
    const obj: Record<string, { target: string; firedAt: number }> = {};
    map.forEach((v, k) => {
      obj[k] = v;
    });
    localStorage.setItem(FIRED_MAP_KEY, JSON.stringify(obj));
  } catch {
    // ignore
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function uint8ArraysEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function isIOSNonStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent.toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return isIOS && !isStandalone;
}

async function getFirebaseIdTokenSafe(): Promise<string> {
  try {
    const current = auth.currentUser;
    if (!current || !current.emailVerified) return '';
    return await current.getIdToken();
  } catch {
    return '';
  }
}

const VALID_NAV_VIEWS = new Set<string>([...DEFAULT_NAV_ORDER, 'settings', 'devices', 'help']);
function toValidNavView(raw: unknown): AppView | null {
  if (typeof raw !== 'string') return null;
  return VALID_NAV_VIEWS.has(raw) ? (raw as AppView) : null;
}

function isWithinQuietHours(prefs: UserPreferences): boolean {
  if (!prefs.quietHoursEnabled) return false;
  const now = new Date();
  const currentMins = now.getHours() * 60 + now.getMinutes();

  const [sh, sm] = (prefs.quietHoursStart || '22:00').split(':').map(Number);
  const [eh, em] = (prefs.quietHoursEnd || '07:00').split(':').map(Number);
  if (Number.isNaN(sh) || Number.isNaN(eh)) return false;

  const startMins = sh * 60 + (sm || 0);
  const endMins = eh * 60 + (em || 0);

  if (startMins <= endMins) {
    return currentMins >= startMins && currentMins < endMins;
  }
  return currentMins >= startMins || currentMins < endMins;
}

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

function playSynthBurst(ctx: AudioContext, pattern: RingtonePattern) {
  const now = ctx.currentTime;

  if (pattern === 'classic-ring') {
    const ringWindow = (offset: number) => {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(440, now + offset);
      osc2.frequency.setValueAtTime(480, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(0.18, now + offset + 0.03);
      gain.gain.setValueAtTime(0.18, now + offset + 0.42);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.46);
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);
      osc1.start(now + offset);
      osc2.start(now + offset);
      osc1.stop(now + offset + 0.47);
      osc2.stop(now + offset + 0.47);
    };
    ringWindow(0);
    ringWindow(0.65);
    return 2400;
  }

  if (pattern === 'alarm-bell') {
    const chime = (offset: number, freqA: number, freqB: number) => {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.type = 'triangle';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(freqA, now + offset);
      osc2.frequency.setValueAtTime(freqB, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(0.22, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.35);
      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);
      osc1.start(now + offset);
      osc2.start(now + offset);
      osc1.stop(now + offset + 0.36);
      osc2.stop(now + offset + 0.36);
    };
    chime(0, 880, 1320);
    chime(0.25, 1046.5, 1567.98);
    chime(0.5, 880, 1320);
    return 1800;
  }

  if (pattern === 'digital-alarm') {
    for (let i = 0; i < 4; i++) {
      const offset = i * 0.16;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1046.5, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(0.11, now + offset + 0.01);
      gain.gain.setValueAtTime(0.11, now + offset + 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.12);
    }
    return 1400;
  }

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(587.33, now);
  osc.frequency.setValueAtTime(880, now + 0.16);
  gain.gain.setValueAtTime(0.12, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.66);
  return 2200;
}

async function fireSystemNotification(
  title: string,
  body: string,
  tag: string,
  reminderMeta?: {
    reminderId: string;
    jobId?: string;
    triggerAt?: string;
    repeatEnabled?: boolean;
    repeatIntervalMinutes?: number;
  },
  vibratePattern?: number[]
) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

  const isRecurringDay = Boolean(
    reminderMeta?.repeatEnabled &&
      isDayBasedRecurrence(Number(reminderMeta?.repeatIntervalMinutes) || 0)
  );

  const basePath = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
  const withBase = (rel: string) => `${basePath}${rel.replace(/^\/+/, '')}`;

  const options: NotificationOptions & {
    renotify?: boolean;
    vibrate?: number[];
    actions?: { action: string; title: string }[];
  } = {
    body,
    icon: withBase('pwa-192x192.png'),
    badge: withBase('pwa-192x192.png'),
    tag,
    renotify: true,
    requireInteraction: true,
    silent: false,
    data: {
      reminderId: reminderMeta?.reminderId || '',
      jobId: reminderMeta?.jobId || '',
      view: reminderMeta?.jobId ? 'jobs' : 'reminders',
      triggerAt: reminderMeta?.triggerAt || '',
      repeatEnabled: Boolean(reminderMeta?.repeatEnabled),
      repeatIntervalMinutes: Number(reminderMeta?.repeatIntervalMinutes) || 0,
      url: reminderMeta?.reminderId
        ? withBase(`?view=reminders&reminder=${encodeURIComponent(reminderMeta.reminderId)}${
            reminderMeta.jobId ? `&jobId=${encodeURIComponent(reminderMeta.jobId)}` : ''
          }`)
        : basePath,
    },
    ...(reminderMeta?.reminderId
      ? {
          actions: [
            { action: 'snooze-15', title: 'Snooze 15m' },
            { action: 'done', title: isRecurringDay ? 'Next / Dismiss' : 'Mark Done' },
            { action: 'open', title: 'Open Alarm' },
          ],
        }
      : {}),
    ...(vibratePattern ? { vibrate: vibratePattern } : {}),
  };

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 600)),
      ]);
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return;
      }
    }
  } catch {
    // Fall back to window Notification constructor
  }

  try {
    const notif = new Notification(title, options);
    notif.onclick = () => {
      window.focus();
      notif.close();
    };
  } catch {
    // Notification blocked by platform
  }
}

export function useReminderNotifications(
  reminders: Reminder[],
  preferences: UserPreferences,
  isAuthenticated: boolean,
  activeUid: string,
  onAdvanceRecurring?: (reminder: Reminder, nextTriggerAt: string, clearSnoozeOnly: boolean) => void,
  onSWReminderAction?: (action: 'snooze-15' | 'done', reminderId: string) => void,
  onNavigateFromNotification?: (view: AppView, jobId?: string | null) => void
) {
  const [localSettings, setLocalSettings] = useState<LocalNotificationSettings>(loadLocalSettings);
  const [permission, setPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );
  const [activeAlerts, setActiveAlerts] = useState<Reminder[]>([]);
  const [isRinging, setIsRinging] = useState(false);
  const [isOverlayMinimized, setIsOverlayMinimized] = useState(false);
  const [customAudioUrl, setCustomAudioUrl] = useState<string | null>(null);
  const [serviceWorkerReady, setServiceWorkerReady] = useState(false);
  const [periodicSyncActive, setPeriodicSyncActive] = useState(false);
  const [isRegisteringPush, setIsRegisteringPush] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const [registeredSubscriptions, setRegisteredSubscriptions] = useState<PushSubscriptionDoc[]>([]);
  const [backgroundPushStatus, setBackgroundPushStatus] = useState<BackgroundPushStatus>(() => {
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      return 'unsupported';
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
      return 'blocked';
    }
    return loadPushCredential() ? 'subscribed' : 'unsubscribed';
  });

  const firedKeysRef = useRef<Map<string, { target: string; firedAt: number }>>(loadFiredMap());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const ringTimerRef = useRef<number | null>(null);
  const autoStopTimerRef = useRef<number | null>(null);
  const customAudioElRef = useRef<HTMLAudioElement | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const ringEpochRef = useRef(0);
  const ringingReminderIdRef = useRef<string | null>(null);
  const dismissedAtRef = useRef<Map<string, number>>(new Map());
  const activeAlertsRef = useRef<Reminder[]>(activeAlerts);
  activeAlertsRef.current = activeAlerts;
  const onAdvanceRef = useRef(onAdvanceRecurring);
  onAdvanceRef.current = onAdvanceRecurring;
  const onSWActionRef = useRef(onSWReminderAction);
  onSWActionRef.current = onSWReminderAction;
  const onNavigateRef = useRef(onNavigateFromNotification);
  onNavigateRef.current = onNavigateFromNotification;
  const remindersRef = useRef(reminders);
  remindersRef.current = reminders;

  const updateLocalSettings = useCallback((patch: Partial<LocalNotificationSettings>) => {
    setLocalSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(LOCAL_NOTIF_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // Load custom ringtone from IndexedDB
  useEffect(() => {
    let mounted = true;
    loadCustomRingtoneAudio()
      .then((data) => {
        if (!mounted || !data) return;
        setCustomAudioUrl(data.dataUrl);
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, []);

  const ensureAudioContext = useCallback(async () => {
    const AudioCtx = getAudioContextClass();
    if (!AudioCtx) return null;
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume().catch(() => undefined);
    }
    return audioCtxRef.current;
  }, []);

  const unlockAudio = useCallback(async () => {
    const ctx = await ensureAudioContext();
    const ok = Boolean(ctx && ctx.state === 'running');
    if (ok && !localSettings.audioUnlocked) {
      updateLocalSettings({ audioUnlocked: true });
    }
    return ok;
  }, [ensureAudioContext, localSettings.audioUnlocked, updateLocalSettings]);

  useEffect(() => {
    const handleGesture = () => {
      void ensureAudioContext().then((ctx) => {
        if (ctx && ctx.state === 'running') {
          setLocalSettings((prev) => {
            if (prev.audioUnlocked) return prev;
            const next = { ...prev, audioUnlocked: true };
            try {
              localStorage.setItem(LOCAL_NOTIF_KEY, JSON.stringify(next));
            } catch {
              // ignore
            }
            return next;
          });
        }
      });
    };
    window.addEventListener('pointerdown', handleGesture, { passive: true });
    window.addEventListener('keydown', handleGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('keydown', handleGesture);
    };
  }, [ensureAudioContext]);

  const releaseWakeLock = useCallback(() => {
    if (wakeLockRef.current) {
      void wakeLockRef.current.release().catch(() => undefined);
      wakeLockRef.current = null;
    }
  }, []);

  const acquireWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock) {
        wakeLockRef.current = await nav.wakeLock.request('screen');
      }
    } catch {
      // Wake lock optional
    }
  }, []);

  const clearOSNotification = useCallback((reminderId: string, targetStr?: string) => {
    if (!reminderId || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: 'CLEAR_REMINDER_NOTIFICATION',
        reminderId,
        targetStr: targetStr || '',
      });
    }
    void navigator.serviceWorker.ready
      .then((reg) => {
        if (typeof reg.getNotifications !== 'function') return;
        const tags = [`tempad-rem-${reminderId}`, `tempad-push-${reminderId}`];
        for (const tag of tags) {
          void reg.getNotifications({ tag }).then((list) => {
            list.forEach((n) => n.close());
          });
        }
      })
      .catch(() => undefined);
  }, []);

  const stopRinging = useCallback(() => {
    ringEpochRef.current += 1;
    ringingReminderIdRef.current = null;
    if (ringTimerRef.current !== null) {
      window.clearInterval(ringTimerRef.current);
      ringTimerRef.current = null;
    }
    if (autoStopTimerRef.current !== null) {
      window.clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    if (customAudioElRef.current) {
      try {
        customAudioElRef.current.pause();
        customAudioElRef.current.currentTime = 0;
      } catch {
        // ignore
      }
      customAudioElRef.current = null;
    }
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(0);
      } catch {
        // ignore
      }
    }
    releaseWakeLock();
    setIsRinging(false);
  }, [releaseWakeLock]);

  const startRinging = useCallback(
    async (
      loopOverride?: boolean,
      patternOverride?: RingtonePattern,
      vibrateOverride?: boolean,
      reminderId?: string
    ) => {
      stopRinging();
      const myEpoch = ringEpochRef.current;
      ringingReminderIdRef.current = reminderId || null;

      const shouldLoop = loopOverride ?? localSettings.ringtoneLoop;
      const pattern = patternOverride ?? localSettings.ringtonePattern;
      const shouldVibrate = vibrateOverride ?? localSettings.vibrationEnabled;

      setIsRinging(true);
      void acquireWakeLock();

      if (shouldVibrate && typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(shouldLoop ? [500, 250, 500, 250, 500] : [200, 100, 200]);
        } catch {
          // ignore
        }
      }

      if (pattern === 'custom' && customAudioUrl) {
        try {
          const audio = new Audio(customAudioUrl);
          audio.loop = shouldLoop;
          audio.volume = 0.95;
          customAudioElRef.current = audio;
          await audio.play();
          if (ringEpochRef.current !== myEpoch) {
            audio.pause();
            audio.currentTime = 0;
            return;
          }
          if (shouldLoop) {
            autoStopTimerRef.current = window.setTimeout(() => {
              if (ringEpochRef.current === myEpoch) stopRinging();
            }, 60000);
          } else {
            audio.onended = () => {
              if (ringEpochRef.current === myEpoch) {
                ringingReminderIdRef.current = null;
                setIsRinging(false);
              }
            };
          }
          return;
        } catch {
          if (ringEpochRef.current !== myEpoch) return;
          // Fallback to synthesized classic ring if custom playback fails
        }
      }

      const synthPattern: RingtonePattern = pattern === 'custom' ? 'classic-ring' : pattern;
      const ctx = await ensureAudioContext();
      if (ringEpochRef.current !== myEpoch) {
        return;
      }
      if (!ctx || ctx.state !== 'running') {
        ringingReminderIdRef.current = null;
        setIsRinging(false);
        return;
      }

      const cycleMs = playSynthBurst(ctx, synthPattern);
      if (shouldLoop) {
        ringTimerRef.current = window.setInterval(() => {
          if (ringEpochRef.current !== myEpoch) return;
          if (audioCtxRef.current && audioCtxRef.current.state === 'running') {
            playSynthBurst(audioCtxRef.current, synthPattern);
          }
          if (shouldVibrate && typeof navigator !== 'undefined' && navigator.vibrate) {
            try {
              navigator.vibrate([450, 250, 450]);
            } catch {
              // ignore
            }
          }
        }, cycleMs);

        autoStopTimerRef.current = window.setTimeout(() => {
          if (ringEpochRef.current === myEpoch) stopRinging();
        }, 60000);
      } else {
        autoStopTimerRef.current = window.setTimeout(() => {
          if (ringEpochRef.current === myEpoch) {
            ringingReminderIdRef.current = null;
            setIsRinging(false);
          }
        }, Math.min(cycleMs, 1500));
      }
    },
    [
      acquireWakeLock,
      customAudioUrl,
      ensureAudioContext,
      localSettings.ringtoneLoop,
      localSettings.ringtonePattern,
      localSettings.vibrationEnabled,
      stopRinging,
    ]
  );

  const previewRingtone = useCallback(
    async (patternOverride?: RingtonePattern) => {
      if (isRinging) {
        stopRinging();
        return false;
      }
      await unlockAudio();
      await startRinging(true, patternOverride);
      return true;
    },
    [isRinging, startRinging, stopRinging, unlockAudio]
  );

  const uploadCustomRingtone = useCallback(
    async (file: File): Promise<{ ok: boolean; error?: string }> => {
      if (!file.type.startsWith('audio/')) {
        return { ok: false, error: 'Please select an audio file (.mp3, .wav, .ogg, or .m4a).' };
      }
      if (file.size > 2 * 1024 * 1024) {
        return { ok: false, error: 'Ringtone audio file must be under 2 MB.' };
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      if (!dataUrl) {
        return { ok: false, error: 'Could not read audio file.' };
      }
      await saveCustomRingtoneAudio({
        name: file.name,
        dataUrl,
        updatedAt: Date.now(),
      });
      setCustomAudioUrl(dataUrl);
      updateLocalSettings({
        ringtonePattern: 'custom',
        customRingtoneName: file.name,
      });
      return { ok: true };
    },
    [updateLocalSettings]
  );

  const clearCustomRingtone = useCallback(async () => {
    await clearCustomRingtoneAudio();
    setCustomAudioUrl(null);
    updateLocalSettings({
      ringtonePattern: 'classic-ring',
      customRingtoneName: '',
    });
  }, [updateLocalSettings]);

  const requestPermission = useCallback(async () => {
    await unlockAudio();
    if (typeof Notification === 'undefined') return 'denied' as NotificationPermission;
    const res = await Notification.requestPermission();
    setPermission(res);
    if (res === 'denied') {
      setBackgroundPushStatus('blocked');
    }
    return res;
  }, [unlockAudio]);

  // Register Periodic Background Sync if browser supports it
  const registerPeriodicSyncIfSupported = useCallback(async (reg: ServiceWorkerRegistration) => {
    try {
      const regWithPeriodic = reg as ServiceWorkerRegistration & {
        periodicSync?: {
          register: (tag: string, options?: { minInterval?: number }) => Promise<void>;
        };
      };
      if (regWithPeriodic.periodicSync) {
        await regWithPeriodic.periodicSync.register('tempad-reminder-check', {
          minInterval: 15 * 60 * 1000,
        });
        setPeriodicSyncActive(true);
      }
    } catch {
      // Browser does not grant periodic-background-sync until installed as PWA
    }
  }, []);

  // Sync active reminders to backend Web Push server
  const syncRemindersToPushServer = useCallback(
    async (credOverride?: { subscriptionId: string; pushToken: string } | null) => {
      const cred = credOverride ?? loadPushCredential();
      if (!cred || !navigator.onLine) return;

      const payloadReminders = remindersRef.current
        .filter((r) => !r.completed)
        .slice(0, 500)
        .map((r) => ({
          id: r.id,
          title: r.title,
          body: r.jobName
            ? `${r.jobName} — ${r.description || r.type}`
            : r.description || r.type,
          type: r.type,
          jobId: r.jobId,
          jobName: r.jobName,
          triggerAt: r.triggerAt,
          snoozedUntil: r.snoozedUntil,
          repeatEnabled: r.repeatEnabled,
          repeatIntervalMinutes: r.repeatIntervalMinutes,
        }));

      try {
        const res = await fetch('/api/push/sync-reminders', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cred.pushToken}`,
          },
          body: JSON.stringify({
            subscriptionId: cred.subscriptionId,
            reminders: payloadReminders,
            notificationsEnabled: localSettings.notificationsEnabled,
            quietHoursEnabled: preferences.quietHoursEnabled,
            quietHoursStart: preferences.quietHoursStart,
            quietHoursEnd: preferences.quietHoursEnd,
            tzOffsetMinutes: new Date().getTimezoneOffset(),
          }),
        });

        if (res.status === 401) {
          // Ephemeral server VAPID keys rotated or server restarted; re-register silently
          clearPushCredential();
          setBackgroundPushStatus('unsubscribed');
        }
      } catch {
        // Offline or network transient; will sync on reconnect
      }
    },
    [
      localSettings.notificationsEnabled,
      preferences.quietHoursEnabled,
      preferences.quietHoursStart,
      preferences.quietHoursEnd,
    ]
  );

  const enableBackgroundPush = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    setPushError(null);
    if (isIOSNonStandalone() && (typeof window === 'undefined' || !('PushManager' in window))) {
      const msg =
        'On iPhone/iPad, tap Share -> Add to Home Screen first, then open TemPad from your Home Screen to enable background push notifications.';
      setBackgroundPushStatus('unsupported');
      setPushError(msg);
      return { ok: false, error: msg };
    }
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    ) {
      const msg = 'Background Push is not supported in this browser.';
      setBackgroundPushStatus('unsupported');
      setPushError(msg);
      return { ok: false, error: msg };
    }

    const perm =
      permission === 'granted' ? 'granted' : await requestPermission();
    if (perm !== 'granted') {
      const msg =
        perm === 'denied'
          ? 'Notifications are blocked. Allow notifications in your browser site settings and try again.'
          : 'Notification permission is required to enable background alerts.';
      setPushError(msg);
      return { ok: false, error: msg };
    }

    setIsRegisteringPush(true);
    try {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
      ]);
      if (!reg) {
        const msg =
          'Background worker could not start on this browser session. Reload the page and ensure site storage/service workers are allowed.';
        setPushError(msg);
        return { ok: false, error: msg };
      }
      setServiceWorkerReady(true);
      await registerPeriodicSyncIfSupported(reg);

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const msg = 'You are offline. Connect to the internet to enable Background Push.';
        setPushError(msg);
        return { ok: false, error: msg };
      }

      const keyResp = await fetch('/api/push/vapid-public-key', { cache: 'no-store' });
      const contentType = keyResp.headers.get('content-type') || '';
      if (!keyResp.ok) {
        const errJson = contentType.includes('application/json')
          ? ((await keyResp.json().catch(() => ({}))) as { error?: string })
          : {};
        const msg =
          errJson.error ||
          (keyResp.status === 404
            ? 'Background Push server is not available on static hosting (such as GitHub Pages). On-device local reminder alarms still work offline.'
            : `Background push service returned HTTP ${keyResp.status}. Check that VAPID environment variables and backend endpoints are deployed.`);
        setPushError(msg);
        return { ok: false, error: msg };
      }
      if (!contentType.includes('application/json')) {
        const msg =
          'Background Push server endpoints are unavailable on this host. On-device local reminder alarms still work offline.';
        setPushError(msg);
        return { ok: false, error: msg };
      }
      const { publicKey } = (await keyResp.json()) as { publicKey?: string };
      if (!publicKey) {
        const msg = 'Missing server VAPID public key.';
        setPushError(msg);
        return { ok: false, error: msg };
      }

      const appServerKey = urlBase64ToUint8Array(publicKey);
      let sub = await reg.pushManager.getSubscription();
      if (sub) {
        const stored = loadPushCredential();
        const rawExistingKey = sub.options?.applicationServerKey;
        const keyBytesMatch = rawExistingKey
          ? uint8ArraysEqual(new Uint8Array(rawExistingKey), appServerKey)
          : stored?.vapidPublicKey === publicKey;
        if (!keyBytesMatch) {
          await sub.unsubscribe().catch(() => undefined);
          sub = null;
        }
      }

      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey,
        });
      }

      const stored = loadPushCredential();
      const device = getDeviceInfo();
      const firebaseToken = await getFirebaseIdTokenSafe();
      const regResp = await fetch('/api/push/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(stored?.pushToken ? { Authorization: `Bearer ${stored.pushToken}` } : {}),
          ...(firebaseToken ? { 'X-Firebase-Token': firebaseToken } : {}),
        },
        body: JSON.stringify({
          subscription: sub.toJSON(),
          deviceId: device.deviceId,
          deviceName: `${device.browser} on ${device.os}`,
          platform: device.os,
        }),
      });

      if (!regResp.ok) {
        const errJson = (await regResp.json().catch(() => ({}))) as { error?: string };
        const msg = errJson.error || 'Failed to register device for background push.';
        setPushError(msg);
        return { ok: false, error: msg };
      }

      const regData = (await regResp.json()) as {
        subscriptionId: string;
        pushToken: string;
        vapidPublicKey: string;
      };

      const nextCred = {
        subscriptionId: regData.subscriptionId,
        pushToken: regData.pushToken,
        endpoint: sub.endpoint,
        vapidPublicKey: regData.vapidPublicKey,
        updatedAt: Date.now(),
      };
      savePushCredential(nextCred);
      setBackgroundPushStatus('subscribed');

      await syncRemindersToPushServer(nextCred);
      return { ok: true };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not enable background push on this browser.';
      setPushError(msg);
      return { ok: false, error: msg };
    } finally {
      setIsRegisteringPush(false);
    }
  }, [
    permission,
    registerPeriodicSyncIfSupported,
    requestPermission,
    syncRemindersToPushServer,
  ]);

  const disableBackgroundPush = useCallback(async () => {
    setPushError(null);
    const stored = loadPushCredential();
    const firebaseToken = await getFirebaseIdTokenSafe();
    if (stored) {
      await fetch('/api/push/unregister', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${stored.pushToken}`,
          ...(firebaseToken ? { 'X-Firebase-Token': firebaseToken } : {}),
        },
        body: JSON.stringify({ subscriptionId: stored.subscriptionId }),
      }).catch(() => undefined);
    }
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) await sub.unsubscribe();
      }
    } catch {
      // ignore
    }
    clearPushCredential();
    setBackgroundPushStatus(
      typeof Notification !== 'undefined' && Notification.permission === 'denied'
        ? 'blocked'
        : 'unsubscribed'
    );
  }, []);

  const removeRegisteredSubscription = useCallback(
    async (subId: string): Promise<void> => {
      if (!subId) return;
      const stored = loadPushCredential();
      if (stored && stored.subscriptionId === subId) {
        await disableBackgroundPush();
        return;
      }
      if (!activeUid || activeUid === LOCAL_OFFLINE_UID || !auth.currentUser) return;
      try {
        await deleteDoc(doc(db, 'users', activeUid, 'pushSubscriptions', subId));
      } catch {
        // ignore if offline or already deleted
      }
    },
    [activeUid, disableBackgroundPush]
  );

  const testBackgroundPush = useCallback(async (): Promise<{
    ok: boolean;
    error?: string;
  }> => {
    setPushError(null);
    let cred = loadPushCredential();
    if (!cred) {
      const enabled = await enableBackgroundPush();
      if (!enabled.ok) return enabled;
      cred = loadPushCredential();
    }
    if (!cred) {
      return { ok: false, error: 'No active background push subscription.' };
    }

    const firebaseToken = await getFirebaseIdTokenSafe();
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cred.pushToken}`,
        ...(firebaseToken ? { 'X-Firebase-Token': firebaseToken } : {}),
      },
      body: JSON.stringify({ subscriptionId: cred.subscriptionId }),
    });

    if (res.status === 401 || res.status === 502) {
      // Re-subscribe cleanly and retry once
      clearPushCredential();
      const reEnabled = await enableBackgroundPush();
      if (!reEnabled.ok) return reEnabled;
      const fresh = loadPushCredential();
      if (!fresh) return { ok: false, error: 'Could not refresh push registration.' };
      const freshFbToken = await getFirebaseIdTokenSafe();
      const retry = await fetch('/api/push/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${fresh.pushToken}`,
          ...(freshFbToken ? { 'X-Firebase-Token': freshFbToken } : {}),
        },
        body: JSON.stringify({ subscriptionId: fresh.subscriptionId }),
      });
      if (!retry.ok) {
        const errJson = (await retry.json().catch(() => ({}))) as { error?: string };
        const msg = errJson.error || 'Push service rejected test notification.';
        setPushError(msg);
        return { ok: false, error: msg };
      }
      return { ok: true };
    }

    if (!res.ok) {
      const contentType = res.headers.get('content-type') || '';
      const errJson = contentType.includes('application/json')
        ? ((await res.json().catch(() => ({}))) as { error?: string })
        : {};
      const msg =
        errJson.error ||
        (res.status === 404 || !contentType.includes('application/json')
          ? 'Background Push server is not available on static hosting (such as GitHub Pages). On-device local reminder alarms still work offline.'
          : 'Failed to send test push.');
      setPushError(msg);
      return { ok: false, error: msg };
    }
    return { ok: true };
  }, [enableBackgroundPush]);

  const testDeviceNotification = useCallback(async () => {
    let currentPerm = permission;
    if (typeof Notification !== 'undefined' && currentPerm === 'default') {
      currentPerm = await requestPermission();
    } else {
      await unlockAudio();
    }

    if (localSettings.soundEnabled) {
      void startRinging(false);
    }

    if (currentPerm === 'granted') {
      await fireSystemNotification(
        'TemPad Test Notification',
        'Notifications and ringtone alerts are active on this device.',
        'tempad-test-notification',
        undefined,
        localSettings.vibrationEnabled ? [250, 120, 250] : undefined
      );
    }
    return currentPerm;
  }, [
    localSettings.soundEnabled,
    localSettings.vibrationEnabled,
    permission,
    requestPermission,
    startRinging,
    unlockAudio,
  ]);

  const dismissAlert = useCallback(
    (id: string) => {
      const nowMs = Date.now();
      dismissedAtRef.current.set(id, nowMs);

      const rem =
        remindersRef.current.find((r) => r.id === id) ||
        activeAlertsRef.current.find((r) => r.id === id);
      const targetStr = rem ? rem.snoozedUntil || rem.triggerAt : '';
      const targetMs = targetStr ? Date.parse(targetStr) : NaN;
      // Only mark as fired when the target is due/past; never mark future snoozed or next-day recurring times as already fired
      const dueTargetStr = !Number.isNaN(targetMs) && targetMs <= nowMs ? targetStr : '';

      if (rem && dueTargetStr) {
        firedKeysRef.current.set(id, { target: dueTargetStr, firedAt: nowMs });
        saveFiredMap(firedKeysRef.current);
      }
      clearOSNotification(id, dueTargetStr);

      const remainingNow = activeAlertsRef.current.filter((r) => r.id !== id);
      const shouldStopAudio =
        ringingReminderIdRef.current === id ||
        ringingReminderIdRef.current === null ||
        activeAlertsRef.current[0]?.id === id ||
        remainingNow.length === 0;

      if (shouldStopAudio) {
        stopRinging();
      }
      if (remainingNow.length === 0) {
        setIsOverlayMinimized(false);
      }

      setActiveAlerts((prev) => prev.filter((r) => r.id !== id));
    },
    [clearOSNotification, stopRinging]
  );

  const dismissAllAlerts = useCallback(() => {
    const nowMs = Date.now();
    activeAlertsRef.current.forEach((rem) => {
      dismissedAtRef.current.set(rem.id, nowMs);
      const targetStr = rem.snoozedUntil || rem.triggerAt;
      const targetMs = targetStr ? Date.parse(targetStr) : NaN;
      const dueTargetStr = !Number.isNaN(targetMs) && targetMs <= nowMs ? targetStr : '';
      if (dueTargetStr) {
        firedKeysRef.current.set(rem.id, { target: dueTargetStr, firedAt: nowMs });
      }
      clearOSNotification(rem.id, dueTargetStr);
    });
    saveFiredMap(firedKeysRef.current);
    setActiveAlerts([]);
    setIsOverlayMinimized(false);
    stopRinging();
  }, [clearOSNotification, stopRinging]);

  // Track browser notification permission changes dynamically
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('permissions' in navigator)) return;
    let statusObj: PermissionStatus | null = null;
    let active = true;

    const handleChange = () => {
      if (!active || typeof Notification === 'undefined') return;
      const current = Notification.permission;
      setPermission(current);
      if (current === 'denied') {
        setBackgroundPushStatus('blocked');
      } else if (current === 'granted') {
        setBackgroundPushStatus((prev) =>
          prev === 'blocked' ? (loadPushCredential() ? 'subscribed' : 'unsubscribed') : prev
        );
      }
    };

    navigator.permissions
      .query({ name: 'notifications' as PermissionName })
      .then((status) => {
        if (!active) return;
        statusObj = status;
        status.addEventListener('change', handleChange);
      })
      .catch(() => undefined);

    return () => {
      active = false;
      statusObj?.removeEventListener('change', handleChange);
    };
  }, []);

  // Subscribe to user's Firestore pushSubscriptions for multi-device management
  useEffect(() => {
    if (
      !isAuthenticated ||
      !activeUid ||
      activeUid === LOCAL_OFFLINE_UID ||
      !auth.currentUser ||
      auth.currentUser.uid !== activeUid ||
      !auth.currentUser.emailVerified
    ) {
      setRegisteredSubscriptions([]);
      return;
    }

    const q = query(
      collection(db, 'users', activeUid, 'pushSubscriptions'),
      where('uid', '==', activeUid)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: PushSubscriptionDoc[] = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const ts = data.updatedAt as { toMillis?: () => number } | undefined;
          return {
            id: d.id,
            deviceId: typeof data.deviceId === 'string' ? data.deviceId : '',
            deviceName: typeof data.deviceName === 'string' ? data.deviceName : 'Browser Device',
            platform: typeof data.platform === 'string' ? data.platform : 'Web',
            enabled: Boolean(data.enabled),
            updatedAtMs: typeof ts?.toMillis === 'function' ? ts.toMillis() : Date.now(),
          };
        });
        list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        setRegisteredSubscriptions(list);
      },
      () => {
        // Ignore offline/transient listener failures gracefully
      }
    );

    return () => unsub();
  }, [activeUid, isAuthenticated]);

  // Monitor Service Worker readiness, register periodic sync, and listen for SW background messages
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

    let mounted = true;
    navigator.serviceWorker.ready
      .then((reg) => {
        if (!mounted) return;
        setServiceWorkerReady(true);
        void registerPeriodicSyncIfSupported(reg);

        // If user already granted notifications and isn't subscribed yet, try silently checking existing sub
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && 'PushManager' in window) {
          void reg.pushManager.getSubscription().then((sub) => {
            if (!mounted) return;
            if (sub && loadPushCredential()) {
              setBackgroundPushStatus('subscribed');
            } else if (!sub && loadPushCredential()) {
              clearPushCredential();
              setBackgroundPushStatus('unsubscribed');
            }
          });
        }
      })
      .catch(() => undefined);

    const handleSWMessage = (event: MessageEvent) => {
      const msg = event.data as Record<string, unknown> | null;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'SW_REMINDER_ACTION') {
        const action = msg.action === 'snooze-15' ? 'snooze-15' : 'done';
        const reminderId = typeof msg.reminderId === 'string' ? msg.reminderId : '';
        if (reminderId && onSWActionRef.current) {
          onSWActionRef.current(action, reminderId);
        }
        if (reminderId) {
          dismissAlert(reminderId);
        }
      } else if (msg.type === 'SW_REMINDER_FOCUS') {
        const reminderId = typeof msg.reminderId === 'string' ? msg.reminderId : '';
        const jobId = typeof msg.jobId === 'string' ? msg.jobId : '';
        const view = toValidNavView(msg.view);
        if (view && onNavigateRef.current) {
          onNavigateRef.current(view, view === 'jobs' && jobId ? jobId : null);
        } else if (reminderId && reminderId !== 'test' && reminderId !== 'push' && onNavigateRef.current) {
          onNavigateRef.current('reminders', null);
        }
        if (reminderId) {
          const found = remindersRef.current.find((r) => r.id === reminderId);
          if (found) {
            setIsOverlayMinimized(false);
            setActiveAlerts((prev) =>
              prev.some((p) => p.id === found.id) ? prev : [found, ...prev].slice(0, 5)
            );
          }
        }
      } else if (msg.type === 'SW_SUBSCRIPTION_ROTATED') {
        const cred = msg.credential as {
          subscriptionId?: string;
          pushToken?: string;
          endpoint?: string;
          vapidPublicKey?: string;
          updatedAt?: number;
        } | null;
        if (cred?.subscriptionId && cred?.pushToken && cred?.endpoint) {
          savePushCredential({
            subscriptionId: cred.subscriptionId,
            pushToken: cred.pushToken,
            endpoint: cred.endpoint,
            vapidPublicKey: cred.vapidPublicKey || '',
            updatedAt: cred.updatedAt || Date.now(),
          });
          setBackgroundPushStatus('subscribed');
        }
      } else if (msg.type === 'SW_REMINDER_FIRED' || msg.type === 'SW_PUSH_RECEIVED') {
        const payload = (msg.reminder || msg.payload) as Record<string, unknown> | undefined;
        const remId =
          typeof payload?.id === 'string'
            ? payload.id
            : typeof payload?.reminderId === 'string'
              ? payload.reminderId
              : '';
        if (remId) {
          const found = remindersRef.current.find((r) => r.id === remId);
          if (found && !found.completed) {
            const nowMs = Date.now();
            const recentlyDismissedAt = dismissedAtRef.current.get(found.id);
            if (recentlyDismissedAt && nowMs - recentlyDismissedAt < 30000) {
              return;
            }
            const snoozeMs = found.snoozedUntil ? Date.parse(found.snoozedUntil) : NaN;
            if (!Number.isNaN(snoozeMs) && snoozeMs > nowMs) {
              return;
            }
            const targetStr = found.snoozedUntil || found.triggerAt;
            const targetMs = targetStr ? Date.parse(targetStr) : NaN;
            const prevFired = firedKeysRef.current.get(found.id);
            const alreadyAlerting = activeAlertsRef.current.some((p) => p.id === found.id);
            const alreadyFiredSameTarget = Boolean(
              prevFired && targetStr && prevFired.target === targetStr
            );
            if (alreadyAlerting || alreadyFiredSameTarget) {
              return;
            }
            if (!Number.isNaN(targetMs) && targetMs <= nowMs && targetStr) {
              firedKeysRef.current.set(found.id, { target: targetStr, firedAt: nowMs });
              saveFiredMap(firedKeysRef.current);
            }
            setIsOverlayMinimized(false);
            setActiveAlerts((prev) =>
              prev.some((p) => p.id === found.id) ? prev : [found, ...prev].slice(0, 5)
            );
            if (localSettings.notificationsEnabled && localSettings.soundEnabled) {
              void startRinging(undefined, undefined, undefined, found.id);
            }
          }
        }
      }
    };

    navigator.serviceWorker.addEventListener('message', handleSWMessage);
    return () => {
      mounted = false;
      navigator.serviceWorker.removeEventListener('message', handleSWMessage);
    };
  }, [
    dismissAlert,
    localSettings.notificationsEnabled,
    localSettings.soundEnabled,
    registerPeriodicSyncIfSupported,
    startRinging,
  ]);

  // Keep SW shared IndexedDB config & SW timers & push backend in sync
  useEffect(() => {
    if (!isAuthenticated || !activeUid) return;

    let cancelled = false;
    void (async () => {
      const existing = await loadSWSharedConfig();
      if (cancelled) return;
      const mergedFired: Record<string, string> = { ...(existing?.firedTargets || {}) };
      firedKeysRef.current.forEach((v, k) => {
        mergedFired[k] = v.target;
      });
      await saveSWSharedConfig({
        activeUid,
        notificationsEnabled: localSettings.notificationsEnabled,
        quietHoursEnabled: preferences.quietHoursEnabled,
        quietHoursStart: preferences.quietHoursStart,
        quietHoursEnd: preferences.quietHoursEnd,
        firedTargets: mergedFired,
        updatedAt: Date.now(),
      });

      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'SCHEDULE_SW_TIMERS',
          reminders: reminders.filter((r) => !r.completed),
        });
      }
    })();

    void syncRemindersToPushServer();

    return () => {
      cancelled = true;
    };
  }, [
    activeUid,
    isAuthenticated,
    localSettings.notificationsEnabled,
    preferences.quietHoursEnabled,
    preferences.quietHoursStart,
    preferences.quietHoursEnd,
    reminders,
    syncRemindersToPushServer,
  ]);

  // Re-sync push reminders automatically when browser regains connectivity
  useEffect(() => {
    if (!isAuthenticated) return;
    const onOnline = () => {
      void syncRemindersToPushServer();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [isAuthenticated, syncRemindersToPushServer]);

  // Open deep-linked screen & reminder alert when launched from OS/Push notification click (?view=...&reminder=...&jobId=...)
  useEffect(() => {
    if (!isAuthenticated) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const viewParam = toValidNavView(params.get('view'));
      const jobIdParam = params.get('jobId');
      const remId = params.get('reminder');

      if (!viewParam && !jobIdParam && !remId) return;

      if (viewParam && onNavigateRef.current) {
        onNavigateRef.current(viewParam, viewParam === 'jobs' && jobIdParam ? jobIdParam : null);
      } else if (remId && remId !== 'test' && remId !== 'push' && onNavigateRef.current) {
        onNavigateRef.current('reminders', null);
      }

      if (remId) {
        const target = reminders.find((r) => r.id === remId && !r.completed);
        if (target) {
          setIsOverlayMinimized(false);
          setActiveAlerts((prev) =>
            prev.some((p) => p.id === target.id) ? prev : [target, ...prev].slice(0, 5)
          );
        } else if (reminders.length === 0 && remId !== 'test' && remId !== 'push') {
          // Wait until workspace reminders hydrate before stripping ?reminder=
          return;
        }
      }

      params.delete('view');
      params.delete('jobId');
      params.delete('reminder');
      const nextUrl =
        window.location.pathname +
        (params.toString() ? `?${params.toString()}` : '') +
        window.location.hash;
      window.history.replaceState({}, '', nextUrl);
    } catch {
      // ignore
    }
  }, [isAuthenticated, reminders]);

  // Core reminder checker driven by both Web Worker (unthrottled in background) & fallback interval
  const checkRemindersRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!isAuthenticated) {
      setActiveAlerts([]);
      stopRinging();
      return;
    }

    const checkReminders = () => {
      const nowMs = Date.now();
      const quiet = isWithinQuietHours(preferences);

      reminders.forEach((rem) => {
        if (rem.completed) return;

        const isSnoozedTarget = Boolean(rem.snoozedUntil);
        const targetStr = rem.snoozedUntil || rem.triggerAt;
        const targetMs = Date.parse(targetStr);
        if (Number.isNaN(targetMs) || targetMs > nowMs) return;

        const prevFired = firedKeysRef.current.get(rem.id);
        const isDayRecurring =
          rem.repeatEnabled && isDayBasedRecurrence(rem.repeatIntervalMinutes);

        if (isDayRecurring) {
          if (prevFired && prevFired.target === targetStr) return;

          firedKeysRef.current.set(rem.id, { target: targetStr, firedAt: nowMs });
          saveFiredMap(firedKeysRef.current);
          if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
            navigator.serviceWorker.controller.postMessage({
              type: 'SYNC_FIRED_TARGET',
              reminderId: rem.id,
              targetStr,
            });
          }

          setIsOverlayMinimized(false);
          setActiveAlerts((prev) => {
            if (prev.some((p) => p.id === rem.id)) return prev;
            return [rem, ...prev].slice(0, 5);
          });

          if (onAdvanceRef.current) {
            if (isSnoozedTarget) {
              onAdvanceRef.current(rem, rem.triggerAt, true);
            } else {
              const nextIso = computeNextRecurrenceIso(
                rem.triggerAt,
                rem.repeatIntervalMinutes,
                nowMs + 1000
              );
              onAdvanceRef.current(rem, nextIso, false);
            }
          }
        } else {
          const repeatMs =
            rem.repeatEnabled && rem.repeatIntervalMinutes > 0
              ? rem.repeatIntervalMinutes * 60 * 1000
              : 0;

          const alreadyFiredSameTarget = Boolean(prevFired && prevFired.target === targetStr);
          const shouldFireInitial = !alreadyFiredSameTarget;
          const shouldRepeat =
            repeatMs > 0 && prevFired && nowMs - prevFired.firedAt >= repeatMs;

          if (!shouldFireInitial && !shouldRepeat) return;

          firedKeysRef.current.set(rem.id, { target: targetStr, firedAt: nowMs });
          saveFiredMap(firedKeysRef.current);
          if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
            navigator.serviceWorker.controller.postMessage({
              type: 'SYNC_FIRED_TARGET',
              reminderId: rem.id,
              targetStr,
            });
          }

          setIsOverlayMinimized(false);
          setActiveAlerts((prev) => {
            if (prev.some((p) => p.id === rem.id)) return prev;
            return [rem, ...prev].slice(0, 5);
          });
        }

        if (!localSettings.notificationsEnabled || quiet) return;

        if (localSettings.soundEnabled) {
          void startRinging(undefined, undefined, undefined, rem.id);
        } else if (
          localSettings.vibrationEnabled &&
          typeof navigator !== 'undefined' &&
          navigator.vibrate
        ) {
          try {
            navigator.vibrate([250, 120, 250]);
          } catch {
            // ignore
          }
        }

        const notifBody = rem.jobName
          ? `${rem.jobName} — ${rem.description || rem.type}`
          : rem.description || rem.type;

        void fireSystemNotification(
          `TemPad Reminder: ${rem.title}`,
          notifBody,
          `tempad-rem-${rem.id}`,
          {
            reminderId: rem.id,
            jobId: rem.jobId,
            triggerAt: rem.triggerAt,
            repeatEnabled: rem.repeatEnabled,
            repeatIntervalMinutes: rem.repeatIntervalMinutes,
          },
          localSettings.vibrationEnabled ? [400, 200, 400] : undefined
        );
      });
    };

    checkRemindersRef.current = checkReminders;
    checkReminders();
    const interval = window.setInterval(checkReminders, 10000);
    return () => window.clearInterval(interval);
  }, [reminders, preferences, localSettings, isAuthenticated, startRinging, stopRinging]);

  // Dedicated background Web Worker to beat browser background-tab timer throttling
  useEffect(() => {
    if (!isAuthenticated || typeof Worker === 'undefined') return;

    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('../workers/reminderWorker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event) => {
        if (event.data?.type === 'TICK') {
          checkRemindersRef.current();
          if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
            navigator.serviceWorker.controller.postMessage({ type: 'CHECK_DUE_REMINDERS' });
          }
        }
      };
      worker.postMessage({ type: 'START', intervalMs: 5000 });
    } catch {
      // Fallback interval already active above
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkRemindersRef.current();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (worker) {
        worker.postMessage({ type: 'STOP' });
        worker.terminate();
      }
    };
  }, [isAuthenticated]);

  // Remove completed, snoozed, deleted, or rescheduled reminders from activeAlerts & stop ringing
  useEffect(() => {
    const prev = activeAlertsRef.current;
    if (prev.length === 0) return;

    const nowMs = Date.now();
    const removedIds: string[] = [];
    const filtered = prev.filter((alert) => {
      const latest = reminders.find((r) => r.id === alert.id);
      if (!latest || latest.completed) {
        removedIds.push(alert.id);
        return false;
      }

      const snoozeMs = latest.snoozedUntil ? Date.parse(latest.snoozedUntil) : NaN;
      if (!Number.isNaN(snoozeMs) && snoozeMs > nowMs) {
        removedIds.push(alert.id);
        return false;
      }

      const isDayRecurring =
        latest.repeatEnabled && isDayBasedRecurrence(latest.repeatIntervalMinutes);
      if (!isDayRecurring) {
        const triggerMs = Date.parse(latest.triggerAt);
        if (!Number.isNaN(triggerMs) && triggerMs > nowMs) {
          removedIds.push(alert.id);
          return false;
        }
      }

      return true;
    });

    if (removedIds.length === 0) return;

    removedIds.forEach((id) => {
      dismissedAtRef.current.set(id, nowMs);
      const latest = reminders.find((r) => r.id === id);
      const tStr = latest ? latest.snoozedUntil || latest.triggerAt : '';
      const tMs = tStr ? Date.parse(tStr) : NaN;
      clearOSNotification(id, !Number.isNaN(tMs) && tMs <= nowMs ? tStr : '');
    });

    const ringingRemoved =
      ringingReminderIdRef.current !== null && removedIds.includes(ringingReminderIdRef.current);
    if (filtered.length === 0 || ringingRemoved || removedIds.includes(prev[0]?.id)) {
      stopRinging();
    }
    if (filtered.length === 0) {
      setIsOverlayMinimized(false);
    }
    setActiveAlerts(filtered);
  }, [clearOSNotification, reminders, stopRinging]);

  useEffect(() => {
    return () => {
      stopRinging();
    };
  }, [stopRinging]);

  return {
    localSettings,
    updateLocalSettings,
    permission,
    requestPermission,
    activeAlerts,
    dismissAlert,
    dismissAllAlerts,
    isRinging,
    stopRinging,
    previewRingtone,
    testDeviceNotification,
    uploadCustomRingtone,
    clearCustomRingtone,
    hasCustomRingtone: Boolean(customAudioUrl),
    isOverlayMinimized,
    setIsOverlayMinimized,
    isSupported: typeof Notification !== 'undefined',
    serviceWorkerReady,
    periodicSyncActive,
    backgroundPushStatus,
    isRegisteringPush,
    pushError,
    isIOSInstallRequired: isIOSNonStandalone(),
    registeredSubscriptions,
    enableBackgroundPush,
    disableBackgroundPush,
    testBackgroundPush,
    removeRegisteredSubscription,
  };
}
