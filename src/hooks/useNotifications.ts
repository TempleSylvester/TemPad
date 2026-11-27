import { useCallback, useEffect, useRef, useState } from 'react';
import type { Reminder, UserPreferences } from '../types/tempad';

export interface LocalNotificationSettings {
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
}

const LOCAL_NOTIF_KEY = 'tempad_local_notif_settings';

function loadLocalSettings(): LocalNotificationSettings {
  try {
    const raw = localStorage.getItem(LOCAL_NOTIF_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        return {
          notificationsEnabled:
            typeof parsed.notificationsEnabled === 'boolean' ? parsed.notificationsEnabled : true,
          soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
          vibrationEnabled:
            typeof parsed.vibrationEnabled === 'boolean' ? parsed.vibrationEnabled : true,
        };
      }
    }
  } catch {
    // ignore
  }
  return {
    notificationsEnabled: true,
    soundEnabled: true,
    vibrationEnabled: true,
  };
}

function playGentleChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12); // A5
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
  } catch {
    // audio context blocked or unsupported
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

export function useReminderNotifications(
  reminders: Reminder[],
  preferences: UserPreferences,
  isAuthenticated: boolean
) {
  const [localSettings, setLocalSettings] = useState<LocalNotificationSettings>(loadLocalSettings);
  const [permission, setPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );
  const [activeAlerts, setActiveAlerts] = useState<Reminder[]>([]);
  const firedKeysRef = useRef<Map<string, number>>(new Map());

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

  const requestPermission = useCallback(async () => {
    if (typeof Notification === 'undefined') return 'denied' as NotificationPermission;
    const res = await Notification.requestPermission();
    setPermission(res);
    return res;
  }, []);

  const dismissAlert = useCallback((id: string) => {
    setActiveAlerts((prev) => prev.filter((r) => r.id !== id));
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setActiveAlerts([]);
      return;
    }

    const checkReminders = () => {
      const nowMs = Date.now();
      const quiet = isWithinQuietHours(preferences);

      reminders.forEach((rem) => {
        if (rem.completed) return;

        const targetStr = rem.snoozedUntil || rem.triggerAt;
        const targetMs = Date.parse(targetStr);
        if (Number.isNaN(targetMs) || targetMs > nowMs) return;

        const lastFiredAt = firedKeysRef.current.get(rem.id) || 0;
        const repeatMs =
          rem.repeatEnabled && rem.repeatIntervalMinutes > 0
            ? rem.repeatIntervalMinutes * 60 * 1000
            : 0;

        const shouldFireInitial = lastFiredAt === 0;
        const shouldRepeat = repeatMs > 0 && lastFiredAt > 0 && nowMs - lastFiredAt >= repeatMs;

        if (!shouldFireInitial && !shouldRepeat) return;

        // Avoid firing stale reminders older than 7 days repeatedly on boot unless initial
        firedKeysRef.current.set(rem.id, nowMs);

        setActiveAlerts((prev) => {
          if (prev.some((p) => p.id === rem.id)) return prev;
          return [rem, ...prev].slice(0, 3);
        });

        if (!localSettings.notificationsEnabled || quiet) return;

        if (localSettings.soundEnabled) {
          playGentleChime();
        }
        if (localSettings.vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate([120, 60, 120]);
        }

        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            const notif = new Notification(`TemPad Reminder: ${rem.title}`, {
              body: rem.jobName ? `${rem.jobName} — ${rem.type}` : rem.description || rem.type,
              icon: '/pwa-192x192.png',
              tag: `tempad-rem-${rem.id}`,
            });
            notif.onclick = () => {
              window.focus();
              notif.close();
            };
          } catch {
            // SW or Notification API restriction
          }
        }
      });
    };

    checkReminders();
    const interval = window.setInterval(checkReminders, 15000);
    return () => window.clearInterval(interval);
  }, [reminders, preferences, localSettings, isAuthenticated]);

  // Remove completed reminders from activeAlerts
  useEffect(() => {
    setActiveAlerts((prev) =>
      prev.filter((alert) => {
        const latest = reminders.find((r) => r.id === alert.id);
        return latest && !latest.completed;
      })
    );
  }, [reminders]);

  return {
    localSettings,
    updateLocalSettings,
    permission,
    requestPermission,
    activeAlerts,
    dismissAlert,
    isSupported: typeof Notification !== 'undefined',
  };
}
