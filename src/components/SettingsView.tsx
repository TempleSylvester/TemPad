import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  HardDriveDownload,
  HardDriveUpload,
  Laptop,
  LogOut,
  Monitor,
  Moon,
  Radio,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import {
  CURRENCIES,
  DEFAULT_NAV_ORDER,
  NAV_LABELS,
  RINGTONE_PATTERNS,
  type CurrencyCode,
  type DateFormatOption,
  type JobSortOption,
  type NavSectionId,
  type RingtonePattern,
  type ThemeMode,
  type TimeFormatOption,
} from '../types/tempad';
import { formatDateTimeValue, getDeviceInfo, safeParseJson, sanitizeHttpUrl } from '../utils/formatters';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ConfirmDialog } from './ConfirmDialog';

export const SettingsView: React.FC<{ onResetInstallDismissal: () => void }> = ({
  onResetInstallDismissal,
}) => {
  const {
    user,
    isLocalOfflineSession,
    needsCloudSignIn,
    isOnline,
    signInWithGoogle,
    switchGoogleAccount,
    profile,
    preferences,
    updateProfile,
    updatePreferences,
    signOut,
    notifications,
    exportBackupJSON,
    importBackupJSON,
    clearLocalCache,
    deleteAccountAndData,
    showToast,
  } = useTemPad();

  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const currentDevice = getDeviceInfo();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const ringtoneInputRef = useRef<HTMLInputElement>(null);

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [photoURL, setPhotoURL] = useState(profile?.photoURL || '');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (!savingProfile && profile) {
      setDisplayName(profile.displayName || '');
      setPhotoURL(profile.photoURL || '');
    }
  }, [profile, savingProfile]);

  const [pendingImportText, setPendingImportText] = useState<string | null>(null);
  const [confirmClearCache, setConfirmClearCache] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);

  const navOrder = preferences.navOrder?.length ? preferences.navOrder : DEFAULT_NAV_ORDER;
  const hiddenNav = preferences.hiddenNavItems || [];

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    const rawPhoto = photoURL.trim();
    const safePhoto = rawPhoto ? sanitizeHttpUrl(rawPhoto) : '';
    if (rawPhoto && !safePhoto) {
      showToast({
        type: 'error',
        title: 'Invalid image URL',
        description: 'Profile picture URL must be a valid https:// or http:// address.',
      });
      return;
    }
    setSavingProfile(true);
    try {
      await updateProfile({
        displayName: displayName.trim(),
        photoURL: safePhoto,
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleMoveNav = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= navOrder.length) return;
    const updated = [...navOrder];
    const [moved] = updated.splice(idx, 1);
    updated.splice(nextIdx, 0, moved);
    updatePreferences({ navOrder: updated });
  };

  const handleToggleNavVisibility = (id: NavSectionId) => {
    if (id === 'jobs') {
      showToast({
        type: 'warning',
        title: 'My Jobs stays visible',
        description: 'Your primary workspace section cannot be hidden.',
      });
      return;
    }
    const nextHidden = hiddenNav.includes(id)
      ? hiddenNav.filter((item) => item !== id)
      : [...hiddenNav, id];
    updatePreferences({ hiddenNavItems: nextHidden });
  };

  const handleFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast({
        type: 'error',
        title: 'Backup file too large',
        description: 'Backup files must be under 5 MB.',
      });
      e.target.value = '';
      return;
    }
    try {
      const text = await file.text();
      const parsed = safeParseJson<Record<string, unknown>>(text);
      if (!parsed || typeof parsed !== 'object' || parsed.app !== 'TemPad' || !Array.isArray(parsed.jobs)) {
        showToast({
          type: 'error',
          title: 'Invalid backup file',
          description: 'Please choose a valid TemPad backup file.',
        });
        return;
      }
      setPendingImportText(text);
    } catch {
      showToast({
        type: 'error',
        title: 'Could not read this backup file',
      });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6 pb-10">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#18211B] dark:text-[#F2F5F2]">
          Settings
        </h1>
        <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
          Manage your profile, theme, notifications, workspace preferences, installation, and backups.
        </p>
      </div>

      {/* 1. Profile */}
      <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2] flex items-center gap-2">
            <User className="h-4 w-4 text-[#299E49] dark:text-[#62E66B]" />
            Profile &amp; Google Account
          </h2>
          <div className="flex items-center gap-2">
            {isOnline && !isLocalOfflineSession && !needsCloudSignIn && (
              <button
                type="button"
                onClick={() => void switchGoogleAccount()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] transition cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Switch Account
              </button>
            )}
            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Display Name
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Profile Picture URL
              </label>
              <input
                type="url"
                maxLength={1000}
                value={photoURL}
                onChange={(e) => setPhotoURL(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="text-xs text-[#65716A] dark:text-[#A5ADA7]">
              {isLocalOfflineSession || needsCloudSignIn ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    Mode:{' '}
                    <span className="font-medium text-[#18211B] dark:text-[#F2F5F2]">
                      {isLocalOfflineSession
                        ? 'Local Offline Workspace'
                        : `${user?.email || 'Offline Session'} (Waiting for cloud sign-in)`}
                    </span>
                  </span>
                  {isOnline && (
                    <button
                      type="button"
                      onClick={() => signInWithGoogle()}
                      className="font-semibold text-[#299E49] dark:text-[#62E66B] hover:underline cursor-pointer"
                    >
                      Sign in with Google to sync
                    </button>
                  )}
                </div>
              ) : (
                <>
                  Google Account: <span className="font-medium text-[#18211B] dark:text-[#F2F5F2]">{user?.email || 'Synced session'}</span>
                </>
              )}
            </div>
            <button
              type="submit"
              disabled={savingProfile}
              className="rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-4 py-2 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
            >
              {savingProfile ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </section>

      {/* 2. Appearance */}
      <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-3">
        <h2 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2]">
          Appearance
        </h2>
        <p className="text-xs text-[#65716A] dark:text-[#A5ADA7]">
          Theme preference synchronizes across all devices signed into your Google account.
        </p>
        <div className="grid grid-cols-3 gap-2.5 max-w-md">
          {(
            [
              { id: 'dark', label: 'Dark', icon: Moon },
              { id: 'light', label: 'Light', icon: Sun },
              { id: 'system', label: 'System Default', icon: Monitor },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = preferences.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => updatePreferences({ theme: t.id as ThemeMode })}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition cursor-pointer ${
                  active
                    ? 'border-[#299E49] dark:border-[#62E66B] bg-[#299E49]/10 dark:bg-[#62E66B]/12 text-[#299E49] dark:text-[#62E66B]'
                    : 'border-[#DCE3DE] dark:border-[#343B36] bg-[#F6F8F6] dark:bg-[#1B201D] text-[#65716A] dark:text-[#A5ADA7]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Notifications */}
      <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2] flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#299E49] dark:text-[#62E66B]" />
            Notifications, Ringtone &amp; Pop-Ups
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {notifications.isSupported && (
              <button
                type="button"
                onClick={() => notifications.requestPermission()}
                className="rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                Notification Access: {notifications.permission}
              </button>
            )}
            <button
              type="button"
              onClick={() => notifications.testDeviceNotification()}
              className="rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs font-medium hover:border-[#299E49] dark:hover:border-[#62E66B] cursor-pointer"
            >
              Test Alert
            </button>
            <button
              type="button"
              onClick={() => notifications.previewRingtone()}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                notifications.isRinging
                  ? 'bg-amber-500 text-white'
                  : 'bg-[#299E49] dark:bg-[#62E66B] text-white dark:text-[#080B09]'
              }`}
            >
              {notifications.isRinging ? (
                <>
                  <VolumeX className="h-3.5 w-3.5" />
                  Stop Ring
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  Test Ringtone
                </>
              )}
            </button>
          </div>
        </div>

        <p className="text-xs text-[#65716A] dark:text-[#A5ADA7]">
          On PC (Windows / macOS), allowed notifications appear in the bottom-right corner with your OS alert tone. On Android/mobile, allow browser notifications and Pop-ups / Display over other apps in your device settings for lock-screen visibility.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="flex items-center justify-between rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] px-3.5 py-2.5 cursor-pointer">
            <span>Enable notifications on this device</span>
            <input
              type="checkbox"
              checked={notifications.localSettings.notificationsEnabled}
              onChange={(e) =>
                notifications.updateLocalSettings({ notificationsEnabled: e.target.checked })
              }
              className="accent-[#299E49] dark:accent-[#62E66B]"
            />
          </label>

          <label className="flex items-center justify-between rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] px-3.5 py-2.5 cursor-pointer">
            <span>Full-screen alarm pop-up (Display over app)</span>
            <input
              type="checkbox"
              checked={notifications.localSettings.fullScreenAlarm}
              onChange={(e) =>
                notifications.updateLocalSettings({ fullScreenAlarm: e.target.checked })
              }
              className="accent-[#299E49] dark:accent-[#62E66B]"
            />
          </label>

          <label className="flex items-center justify-between rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] px-3.5 py-2.5 cursor-pointer">
            <span>Ringtone alarm sound</span>
            <input
              type="checkbox"
              checked={notifications.localSettings.soundEnabled}
              onChange={(e) =>
                notifications.updateLocalSettings({ soundEnabled: e.target.checked })
              }
              className="accent-[#299E49] dark:accent-[#62E66B]"
            />
          </label>

          <label className="flex items-center justify-between rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] px-3.5 py-2.5 cursor-pointer">
            <span>Continuous ringing until dismissed</span>
            <input
              type="checkbox"
              checked={notifications.localSettings.ringtoneLoop}
              onChange={(e) =>
                notifications.updateLocalSettings({ ringtoneLoop: e.target.checked })
              }
              className="accent-[#299E49] dark:accent-[#62E66B]"
            />
          </label>

          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] px-3.5 py-2">
            <span>Ringtone style</span>
            <select
              value={notifications.localSettings.ringtonePattern}
              onChange={(e) =>
                notifications.updateLocalSettings({
                  ringtonePattern: e.target.value as RingtonePattern,
                })
              }
              className="rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2 py-1 text-xs max-w-[180px]"
            >
              {RINGTONE_PATTERNS.map((p) => (
                <option
                  key={p.id}
                  value={p.id}
                  disabled={p.id === 'custom' && !notifications.hasCustomRingtone}
                >
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] px-3.5 py-2">
            <span className="truncate">
              {notifications.localSettings.customRingtoneName || 'Device audio ringtone'}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => ringtoneInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-1 text-xs font-medium cursor-pointer"
              >
                <Upload className="h-3 w-3" />
                Choose Audio
              </button>
              {notifications.hasCustomRingtone && (
                <button
                  type="button"
                  onClick={() => notifications.clearCustomRingtone()}
                  className="text-xs text-[#65716A] hover:text-red-500 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
            <input
              ref={ringtoneInputRef}
              type="file"
              accept="audio/*"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                const res = await notifications.uploadCustomRingtone(file);
                showToast(
                  res.ok
                    ? { type: 'success', title: 'Custom ringtone saved', description: file.name }
                    : { type: 'error', title: 'Invalid audio file', description: res.error }
                );
              }}
              className="hidden"
            />
          </div>

          <label className="flex items-center justify-between rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] px-3.5 py-2.5 cursor-pointer">
            <span>Vibration on mobile</span>
            <input
              type="checkbox"
              checked={notifications.localSettings.vibrationEnabled}
              onChange={(e) =>
                notifications.updateLocalSettings({ vibrationEnabled: e.target.checked })
              }
              className="accent-[#299E49] dark:accent-[#62E66B]"
            />
          </label>

          <div className="flex items-center justify-between rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] px-3.5 py-2">
            <span>Default snooze (minutes)</span>
            <select
              value={preferences.defaultSnoozeMinutes}
              onChange={(e) =>
                updatePreferences({ defaultSnoozeMinutes: Number(e.target.value) })
              }
              className="rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2 py-1 text-xs font-mono-num"
            >
              {[10, 15, 30, 60, 180].map((m) => (
                <option key={m} value={m}>
                  {m} min
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] p-3.5 space-y-3 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="font-semibold text-[#18211B] dark:text-[#F2F5F2] flex items-center gap-1.5">
                <Radio
                  className={`h-3.5 w-3.5 ${
                    notifications.backgroundPushStatus === 'subscribed'
                      ? 'text-[#299E49] dark:text-[#62E66B]'
                      : notifications.backgroundPushStatus === 'blocked'
                        ? 'text-red-500'
                        : 'text-[#65716A]'
                  }`}
                />
                Background Push Service (
                {notifications.backgroundPushStatus === 'subscribed'
                  ? 'Active'
                  : notifications.backgroundPushStatus === 'blocked'
                    ? 'Blocked'
                    : notifications.backgroundPushStatus === 'unsupported'
                      ? 'Unsupported'
                      : 'Off'}
                )
              </p>
              <p className="text-[11px] text-[#65716A] dark:text-[#A5ADA7]">
                Delivers real-time Web Push notifications when the app is closed, idle, or screen-locked (requires internet &amp; notification permission).
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {notifications.backgroundPushStatus === 'subscribed' ? (
                <>
                  <button
                    type="button"
                    disabled={notifications.isRegisteringPush}
                    onClick={async () => {
                      const res = await notifications.testBackgroundPush();
                      showToast(
                        res.ok
                          ? { type: 'success', title: 'Background push sent' }
                          : { type: 'error', title: 'Background push failed', description: res.error }
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3DE] dark:border-[#343B36] bg-white dark:bg-[#141715] px-3 py-1.5 text-xs font-medium disabled:opacity-50 cursor-pointer"
                  >
                    {notifications.isRegisteringPush && (
                      <RefreshCw className="h-3 w-3 animate-spin" />
                    )}
                    Test Push
                  </button>
                  <button
                    type="button"
                    disabled={notifications.isRegisteringPush}
                    onClick={() => notifications.disableBackgroundPush()}
                    className="rounded-lg border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs text-[#65716A] hover:text-red-500 disabled:opacity-50 cursor-pointer"
                  >
                    Disable
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={
                    notifications.backgroundPushStatus === 'unsupported' ||
                    notifications.isRegisteringPush
                  }
                  onClick={async () => {
                    const res = await notifications.enableBackgroundPush();
                    showToast(
                      res.ok
                        ? { type: 'success', title: 'Background Push enabled' }
                        : { type: 'warning', title: 'Could not enable push', description: res.error }
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-3 py-1.5 text-xs font-semibold text-white dark:text-[#080B09] disabled:opacity-50 cursor-pointer"
                >
                  {notifications.isRegisteringPush && (
                    <RefreshCw className="h-3 w-3 animate-spin" />
                  )}
                  {notifications.isRegisteringPush
                    ? 'Enabling...'
                    : notifications.backgroundPushStatus === 'blocked'
                      ? 'Retry Permission'
                      : 'Enable Background Push'}
                </button>
              )}
            </div>
          </div>

          {notifications.isIOSInstallRequired && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300 flex items-start gap-2">
              <Smartphone className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              <span>
                On iPhone or iPad, tap <strong>Share → Add to Home Screen</strong> first, then launch TemPad from your Home Screen to enable Web Push alerts.
              </span>
            </div>
          )}

          {notifications.backgroundPushStatus === 'blocked' && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] text-red-600 dark:text-red-300 flex items-start gap-2">
              <ShieldAlert className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              <span>
                Notifications are currently blocked for this site. Open your browser&apos;s site permissions (lock/tune icon in the address bar) and allow Notifications, then click Retry Permission.
              </span>
            </div>
          )}

          {notifications.pushError && notifications.backgroundPushStatus !== 'blocked' && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-300">
              {notifications.pushError}
            </div>
          )}

          {notifications.registeredSubscriptions.length > 0 && (
            <div className="pt-2 border-t border-[#DCE3DE] dark:border-[#343B36] space-y-1.5">
              <p className="text-[11px] font-semibold text-[#65716A] dark:text-[#A5ADA7]">
                Registered Push Devices ({notifications.registeredSubscriptions.length})
              </p>
              <div className="space-y-1.5">
                {notifications.registeredSubscriptions.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-1.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Laptop className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B] shrink-0" />
                      <div className="min-w-0">
                        <p className="font-medium text-[11px] text-[#18211B] dark:text-[#F2F5F2] truncate">
                          {sub.deviceName}
                        </p>
                        <p className="text-[10px] text-[#65716A] dark:text-[#A5ADA7]">
                          {sub.platform} · Updated {new Date(sub.updatedAtMs).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => notifications.removeRegisteredSubscription(sub.id)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-[#65716A] hover:text-red-500 cursor-pointer shrink-0"
                      title="Remove push subscription"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] p-3.5 space-y-2.5 text-xs">
          <label className="flex items-center justify-between cursor-pointer">
            <span className="font-medium">Quiet Hours (mute chimes &amp; popups)</span>
            <input
              type="checkbox"
              checked={preferences.quietHoursEnabled}
              onChange={(e) => updatePreferences({ quietHoursEnabled: e.target.checked })}
              className="accent-[#299E49] dark:accent-[#62E66B]"
            />
          </label>
          {preferences.quietHoursEnabled && (
            <div className="flex items-center gap-3">
              <div>
                <span className="text-[11px] text-[#65716A] block mb-1">From</span>
                <input
                  type="time"
                  value={preferences.quietHoursStart}
                  onChange={(e) => updatePreferences({ quietHoursStart: e.target.value })}
                  className="rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-1 font-mono-num"
                />
              </div>
              <div>
                <span className="text-[11px] text-[#65716A] block mb-1">To</span>
                <input
                  type="time"
                  value={preferences.quietHoursEnd}
                  onChange={(e) => updatePreferences({ quietHoursEnd: e.target.value })}
                  className="rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-1 font-mono-num"
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 4. Workspace & Navigation Customization */}
      <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-4">
        <h2 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2]">
          Workspace Preferences
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block text-[#65716A] dark:text-[#A5ADA7] mb-1">Currency</label>
            <select
              value={preferences.currency}
              onChange={(e) => updatePreferences({ currency: e.target.value as CurrencyCode })}
              className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2"
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.symbol} {c.code} — {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[#65716A] dark:text-[#A5ADA7] mb-1">Date Format</label>
            <select
              value={preferences.dateFormat}
              onChange={(e) =>
                updatePreferences({ dateFormat: e.target.value as DateFormatOption })
              }
              className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 font-mono-num"
            >
              <option value="DD/MM/YYYY">DD/MM/YYYY</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
            </select>
          </div>

          <div>
            <label className="block text-[#65716A] dark:text-[#A5ADA7] mb-1">Time Format</label>
            <select
              value={preferences.timeFormat}
              onChange={(e) =>
                updatePreferences({ timeFormat: e.target.value as TimeFormatOption })
              }
              className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2"
            >
              <option value="12h">12-hour (AM/PM)</option>
              <option value="24h">24-hour</option>
            </select>
          </div>

          <div>
            <label className="block text-[#65716A] dark:text-[#A5ADA7] mb-1">Default Job View</label>
            <select
              value={preferences.defaultJobView}
              onChange={(e) =>
                updatePreferences({ defaultJobView: e.target.value as 'list' | 'grid' })
              }
              className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2"
            >
              <option value="list">List View</option>
              <option value="grid">Grid View</option>
            </select>
          </div>

          <div>
            <label className="block text-[#65716A] dark:text-[#A5ADA7] mb-1">Default Sort</label>
            <select
              value={preferences.defaultSort}
              onChange={(e) =>
                updatePreferences({ defaultSort: e.target.value as JobSortOption })
              }
              className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2"
            >
              <option value="recent">Recently Added</option>
              <option value="deadline">Deadline</option>
              <option value="priority">Priority</option>
              <option value="client">Client Name</option>
              <option value="updated">Last Updated</option>
            </select>
          </div>
        </div>

        {/* Navigation Customization */}
        <div className="pt-3 border-t border-[#DCE3DE] dark:border-[#343B36] space-y-2.5">
          <p className="text-xs font-semibold text-[#18211B] dark:text-[#F2F5F2]">
            Sidebar Navigation Order &amp; Visibility
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {navOrder.map((id, idx) => {
              const hidden = hiddenNav.includes(id);
              return (
                <div
                  key={id}
                  className="flex items-center justify-between rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] px-3 py-2 text-xs"
                >
                  <span className={hidden ? 'line-through text-[#929D95]' : ''}>
                    {NAV_LABELS[id]}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleMoveNav(idx, -1)}
                      disabled={idx === 0}
                      className="p-1 text-[#65716A] disabled:opacity-30"
                      title="Move up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveNav(idx, 1)}
                      disabled={idx === navOrder.length - 1}
                      className="p-1 text-[#65716A] disabled:opacity-30"
                      title="Move down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleNavVisibility(id)}
                      className="p-1 text-[#65716A] hover:text-[#18211B] dark:hover:text-[#F2F5F2]"
                      title={hidden ? 'Show' : 'Hide'}
                    >
                      {hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. App Installation (PWA) */}
      <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2] flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-[#299E49] dark:text-[#62E66B]" />
              App Installation (Windows &amp; Android)
            </h2>
            <p className="text-xs text-[#65716A] dark:text-[#A5ADA7] mt-0.5">
              Current device ({currentDevice.os} · {currentDevice.browser}):{' '}
              <span className="font-semibold text-[#18211B] dark:text-[#F2F5F2]">
                {isInstalled ? 'Installed (Standalone App)' : 'Running in Browser'}
              </span>
            </p>
          </div>

          {isInstalled ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#299E49] dark:text-[#62E66B]">
              <CheckCircle2 className="h-4 w-4" />
              Installed on this device
            </span>
          ) : isInstallable ? (
            <button
              type="button"
              onClick={async () => {
                const res = await install();
                if (res === 'accepted') {
                  showToast({ type: 'success', title: 'TemPad installed!' });
                }
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-4 py-2 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Install TemPad
            </button>
          ) : null}
        </div>

        <div className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] p-3.5 text-xs text-[#65716A] dark:text-[#A5ADA7] space-y-1.5">
          <p className="font-semibold text-[#18211B] dark:text-[#F2F5F2]">
            Browser Installation Guide
          </p>
          <p>
            • <strong className="text-[#18211B] dark:text-[#F2F5F2]">Windows (Chrome / Edge):</strong>{' '}
            Click &ldquo;Install TemPad&rdquo; above or use the install icon in your browser&apos;s address bar to pin TemPad to your Start Menu and taskbar.
          </p>
          <p>
            • <strong className="text-[#18211B] dark:text-[#F2F5F2]">Android (Chrome / Edge):</strong>{' '}
            Tap &ldquo;Install TemPad&rdquo; or open the browser menu and tap &ldquo;Install app&rdquo; / &ldquo;Add to Home screen&rdquo;.
          </p>
          {isIOS && (
            <p>
              • <strong className="text-[#18211B] dark:text-[#F2F5F2]">iPhone / iPad (Safari):</strong>{' '}
              Tap the Share icon and choose &ldquo;Add to Home Screen&rdquo;.
            </p>
          )}
        </div>

        {(preferences.installPromptDismissed || preferences.installPromptDisabled) && !isInstalled && (
          <button
            type="button"
            onClick={async () => {
              await updatePreferences({
                installPromptDismissed: false,
                installPromptDisabled: false,
              });
              onResetInstallDismissal();
              showToast({ type: 'info', title: 'Installation prompt re-enabled' });
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#299E49] dark:text-[#62E66B] hover:underline cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-enable automatic installation reminder popup
          </button>
        )}
      </section>

      {/* 6. Backup & Restore */}
      <section className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2] flex items-center gap-2">
            <Laptop className="h-4 w-4 text-[#299E49] dark:text-[#62E66B]" />
            Backup &amp; Restore
          </h2>
          <p className="text-xs text-[#65716A] dark:text-[#A5ADA7]">
            Save a backup copy of your jobs, tasks, notes, and reminders to your device so you can keep it safe or restore your work anytime.
          </p>
        </div>

        {preferences.lastBackupAt && (
          <p className="text-xs text-[#65716A] dark:text-[#A5ADA7]">
            Last backup saved:{' '}
            <span className="font-mono-num">
              {formatDateTimeValue(
                preferences.lastBackupAt,
                preferences.dateFormat,
                preferences.timeFormat
              )}
            </span>
          </p>
        )}

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={exportBackupJSON}
            className="inline-flex items-center gap-2 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-4 py-2 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
          >
            <HardDriveDownload className="h-4 w-4" />
            Save Backup Copy
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-4 py-2 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] cursor-pointer"
          >
            <HardDriveUpload className="h-4 w-4" />
            Restore from Backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileChosen}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => setConfirmClearCache(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-4 py-2 text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] hover:text-[#18211B] dark:hover:text-[#F2F5F2] cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            Clear Device Cache
          </button>
        </div>

        <div className="pt-4 border-t border-[#DCE3DE] dark:border-[#343B36] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs">
            <p className="font-semibold text-red-500 flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4" />
              Delete Account
            </p>
            <p className="text-[#65716A] dark:text-[#A5ADA7] mt-0.5">
              Permanently remove all your jobs, tasks, notes, reminders, and profile details from TemPad.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmDeleteAccount(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 px-4 py-2 text-xs font-semibold text-red-500 hover:bg-red-500/10 shrink-0 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete Account Data
          </button>
        </div>
      </section>

      {/* Import Merge vs Replace Confirmation */}
      {pendingImportText && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-6 shadow-xl space-y-4">
            <h3 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2]">
              How Would You Like to Restore?
            </h3>
            <p className="text-xs text-[#65716A] dark:text-[#A5ADA7] leading-relaxed">
              Do you want to add this backup to what you already have, or replace all your current work?
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={async () => {
                  const text = pendingImportText;
                  setPendingImportText(null);
                  try {
                    await importBackupJSON(text, 'merge');
                  } catch (err) {
                    showToast({
                      type: 'error',
                      title: 'Could not restore backup',
                      description: err instanceof Error ? err.message : undefined,
                    });
                  }
                }}
                className="flex-1 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-4 py-2.5 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
              >
                Add to Current Work
              </button>
              <button
                type="button"
                onClick={async () => {
                  const text = pendingImportText;
                  setPendingImportText(null);
                  try {
                    await importBackupJSON(text, 'replace');
                  } catch (err) {
                    showToast({
                      type: 'error',
                      title: 'Could not restore backup',
                      description: err instanceof Error ? err.message : undefined,
                    });
                  }
                }}
                className="flex-1 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-semibold text-white cursor-pointer"
              >
                Replace Everything
              </button>
              <button
                type="button"
                onClick={() => setPendingImportText(null)}
                className="rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-4 py-2.5 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmClearCache}
        title="Clear Device Cache?"
        description="This removes temporary offline files on this device. Your saved account work stays safe online."
        confirmLabel="Clear Cache"
        onCancel={() => setConfirmClearCache(false)}
        onConfirm={() => {
          setConfirmClearCache(false);
          clearLocalCache();
        }}
      />

      <ConfirmDialog
        open={confirmDeleteAccount}
        title="Delete All TemPad Data?"
        description="This will permanently delete your profile, jobs, checklists, notes, tasks, reminders, and activity. Save a backup copy first if you want to keep a copy."
        confirmLabel="Delete Everything"
        destructive
        onCancel={() => setConfirmDeleteAccount(false)}
        onConfirm={() => {
          setConfirmDeleteAccount(false);
          deleteAccountAndData();
        }}
      />
    </div>
  );
};
