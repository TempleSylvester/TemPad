import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeNextRecurrenceIso,
  isDayBasedRecurrence,
  type Reminder,
  type RingtonePattern,
  type UserPreferences,
} from '../types/tempad';
import {
  clearCustomRingtoneAudio,
  loadCustomRingtoneAudio,
  saveCustomRingtoneAudio,
} from '../utils/offlineStore';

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
    // Classic dual-tone phone ring cadence: two 0.45s rings separated by 0.25s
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

  // gentle-chime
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
  vibratePattern?: number[]
) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

  const options: NotificationOptions & {
    renotify?: boolean;
    vibrate?: number[];
  } = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag,
    renotify: true,
    requireInteraction: true,
    silent: false,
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
  onAdvanceRecurring?: (reminder: Reminder, nextTriggerAt: string, clearSnoozeOnly: boolean) => void
) {
  const [localSettings, setLocalSettings] = useState<LocalNotificationSettings>(loadLocalSettings);
  const [permission, setPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );
  const [activeAlerts, setActiveAlerts] = useState<Reminder[]>([]);
  const [isRinging, setIsRinging] = useState(false);
  const [isOverlayMinimized, setIsOverlayMinimized] = useState(false);
  const [customAudioUrl, setCustomAudioUrl] = useState<string | null>(null);

  const firedKeysRef = useRef<Map<string, { target: string; firedAt: number }>>(loadFiredMap());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const ringTimerRef = useRef<number | null>(null);
  const autoStopTimerRef = useRef<number | null>(null);
  const customAudioElRef = useRef<HTMLAudioElement | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const onAdvanceRef = useRef(onAdvanceRecurring);
  onAdvanceRef.current = onAdvanceRecurring;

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

  // Load any saved custom ringtone audio from IndexedDB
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

  // Automatically unlock WebAudio after first user interaction in the page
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

  const stopRinging = useCallback(() => {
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
      vibrateOverride?: boolean
    ) => {
      stopRinging();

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
          if (shouldLoop) {
            autoStopTimerRef.current = window.setTimeout(() => {
              stopRinging();
            }, 60000);
          } else {
            audio.onended = () => setIsRinging(false);
          }
          return;
        } catch {
          // Fallback to synthesized classic ring if custom playback fails
        }
      }

      const synthPattern: RingtonePattern = pattern === 'custom' ? 'classic-ring' : pattern;
      const ctx = await ensureAudioContext();
      if (!ctx || ctx.state !== 'running') {
        setIsRinging(false);
        return;
      }

      const cycleMs = playSynthBurst(ctx, synthPattern);
      if (shouldLoop) {
        ringTimerRef.current = window.setInterval(() => {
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
          stopRinging();
        }, 60000);
      } else {
        autoStopTimerRef.current = window.setTimeout(() => {
          setIsRinging(false);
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
    return res;
  }, [unlockAudio]);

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
      setActiveAlerts((prev) => {
        const remaining = prev.filter((r) => r.id !== id);
        if (remaining.length === 0) {
          stopRinging();
          setIsOverlayMinimized(false);
        }
        return remaining;
      });
    },
    [stopRinging]
  );

  const dismissAllAlerts = useCallback(() => {
    setActiveAlerts([]);
    setIsOverlayMinimized(false);
    stopRinging();
  }, [stopRinging]);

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

          setIsOverlayMinimized(false);
          setActiveAlerts((prev) => {
            if (prev.some((p) => p.id === rem.id)) return prev;
            return [rem, ...prev].slice(0, 5);
          });

          // Automatically schedule the next daily / weekly / N-day occurrence at exact same HH:mm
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

          setIsOverlayMinimized(false);
          setActiveAlerts((prev) => {
            if (prev.some((p) => p.id === rem.id)) return prev;
            return [rem, ...prev].slice(0, 5);
          });
        }

        if (!localSettings.notificationsEnabled || quiet) return;

        if (localSettings.soundEnabled) {
          void startRinging();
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
          `tempad-rem-${rem.id}-${targetStr}`,
          localSettings.vibrationEnabled ? [400, 200, 400] : undefined
        );
      });
    };

    checkReminders();
    const interval = window.setInterval(checkReminders, 10000);
    return () => window.clearInterval(interval);
  }, [reminders, preferences, localSettings, isAuthenticated, startRinging, stopRinging]);

  // Remove completed reminders from activeAlerts
  useEffect(() => {
    setActiveAlerts((prev) => {
      const filtered = prev.filter((alert) => {
        const latest = reminders.find((r) => r.id === alert.id);
        return latest && !latest.completed;
      });
      if (prev.length > 0 && filtered.length === 0) {
        stopRinging();
      }
      return filtered;
    });
  }, [reminders, stopRinging]);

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
  };
}
