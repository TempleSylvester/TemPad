import React, { useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Edit3,
  Layers,
  Music,
  Plus,
  Radio,
  Repeat,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import {
  formatRecurrenceLabel,
  getRecurrenceDays,
  isDayBasedRecurrence,
  REMINDER_TYPES,
  REPEAT_INTERVALS,
  RINGTONE_PATTERNS,
  SNOOZE_OPTIONS,
  type Reminder,
  type RingtonePattern,
} from '../types/tempad';
import { formatDateTimeValue, formatTimeValue } from '../utils/formatters';

interface ReminderModalProps {
  open: boolean;
  editingReminder?: Reminder | null;
  prefill?: { jobId?: string; jobName?: string; title?: string; type?: string } | null;
  onClose: () => void;
}

type RecurrenceMode = 'none' | 'daily' | 'weekly' | 'custom_days' | 'intraday' | 'custom_minutes';

function deriveInitialRecurrence(mins: number): {
  mode: RecurrenceMode;
  days: string;
  intradayMins: string;
  customMins: string;
} {
  if (!mins || mins <= 0) {
    return { mode: 'none', days: '3', intradayMins: '60', customMins: '45' };
  }
  if (mins === 1440) {
    return { mode: 'daily', days: '1', intradayMins: '60', customMins: '45' };
  }
  if (mins === 10080) {
    return { mode: 'weekly', days: '7', intradayMins: '60', customMins: '45' };
  }
  if (isDayBasedRecurrence(mins)) {
    return {
      mode: 'custom_days',
      days: String(getRecurrenceDays(mins)),
      intradayMins: '60',
      customMins: '45',
    };
  }
  if ([30, 60, 120, 180, 360].includes(mins)) {
    return { mode: 'intraday', days: '3', intradayMins: String(mins), customMins: String(mins) };
  }
  return { mode: 'custom_minutes', days: '3', intradayMins: '60', customMins: String(mins) };
}

export const ReminderModal: React.FC<ReminderModalProps> = ({
  open,
  editingReminder,
  prefill,
  onClose,
}) => {
  const { jobs, preferences, createReminder, updateReminder, showToast } = useTemPad();

  const defaultDateTime = () => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const toLocalInput = (iso: string) => {
    if (!iso) return defaultDateTime();
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return defaultDateTime();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const initialRec = deriveInitialRecurrence(
    editingReminder?.repeatEnabled ? editingReminder.repeatIntervalMinutes : 0
  );

  const [title, setTitle] = useState(
    editingReminder?.title || prefill?.title || ''
  );
  const [description, setDescription] = useState(editingReminder?.description || '');
  const [type, setType] = useState(
    editingReminder?.type || prefill?.type || REMINDER_TYPES[0]
  );
  const [jobId, setJobId] = useState(editingReminder?.jobId || prefill?.jobId || '');
  const [triggerAt, setTriggerAt] = useState(
    editingReminder?.triggerAt ? toLocalInput(editingReminder.triggerAt) : defaultDateTime()
  );
  const [recurrenceMode, setRecurrenceMode] = useState<RecurrenceMode>(initialRec.mode);
  const [customDays, setCustomDays] = useState(initialRec.days);
  const [intradayMins, setIntradayMins] = useState(initialRec.intradayMins);
  const [customRepeatMins, setCustomRepeatMins] = useState(initialRec.customMins);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const activeJobs = jobs.filter((j) => !j.archived);

  const computeIntervalMinutes = (): number => {
    switch (recurrenceMode) {
      case 'none':
        return 0;
      case 'daily':
        return 1440;
      case 'weekly':
        return 10080;
      case 'custom_days': {
        const d = Math.min(30, Math.max(1, Math.round(Number(customDays) || 2)));
        return d * 1440;
      }
      case 'intraday':
        return Number(intradayMins) || 60;
      case 'custom_minutes':
        return Math.min(1439, Math.max(5, Math.round(Number(customRepeatMins) || 30)));
      default:
        return 0;
    }
  };

  const previewTimeStr = triggerAt
    ? formatTimeValue(new Date(triggerAt), preferences.timeFormat)
    : '';
  const previewMins = computeIntervalMinutes();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !triggerAt) return;
    setSaving(true);
    try {
      const linkedJob = activeJobs.find((j) => j.id === jobId);
      const repeatMins = computeIntervalMinutes();
      const isoTrigger = new Date(triggerAt).toISOString();

      if (editingReminder) {
        await updateReminder(editingReminder.id, {
          title: title.trim(),
          description: description.trim(),
          type,
          jobId: linkedJob?.id || '',
          jobName: linkedJob?.clientName || '',
          triggerAt: isoTrigger,
          snoozedUntil: '',
          repeatIntervalMinutes: repeatMins,
          repeatEnabled: repeatMins > 0,
        });
        showToast({ type: 'success', title: 'Reminder updated' });
      } else {
        await createReminder({
          title: title.trim(),
          description: description.trim(),
          type,
          jobId: linkedJob?.id || prefill?.jobId || '',
          jobName: linkedJob?.clientName || prefill?.jobName || '',
          triggerAt: isoTrigger,
          repeatIntervalMinutes: repeatMins,
          repeatEnabled: repeatMins > 0,
        });
        showToast({ type: 'success', title: 'Reminder scheduled' });
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#DCE3DE] dark:border-[#343B36]">
          <h2 className="font-display text-base font-bold text-[#18211B] dark:text-[#F2F5F2]">
            {editingReminder ? 'Edit Reminder' : 'Schedule Reminder'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#65716A] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
              Reminder Title *
            </label>
            <input
              type="text"
              required
              autoFocus
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Follow up with Kora Studio on logo feedback"
              className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3.5 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Activity Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
              >
                {REMINDER_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Related Client / Job
              </label>
              <select
                value={jobId}
                onChange={(e) => setJobId(e.target.value)}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
              >
                <option value="">Personal / Unlinked</option>
                {activeJobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.clientName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Start Date &amp; Listed Time *
              </label>
              <input
                type="datetime-local"
                required
                value={triggerAt}
                onChange={(e) => setTriggerAt(e.target.value)}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs font-mono-num text-[#18211B] dark:text-[#F2F5F2]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Recurring Schedule
              </label>
              <select
                value={recurrenceMode}
                onChange={(e) => setRecurrenceMode(e.target.value as RecurrenceMode)}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
              >
                <option value="none">One-time (Do not repeat)</option>
                <option value="daily">Daily (same time every day)</option>
                <option value="weekly">Weekly (same day &amp; time)</option>
                <option value="custom_days">Every N days (same time)</option>
                <option value="intraday">Repeat within day (hours/mins)</option>
                <option value="custom_minutes">Custom minutes interval</option>
              </select>
            </div>
          </div>

          {recurrenceMode === 'custom_days' && (
            <div>
              <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Repeat Every (Number of Days, 1–30)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={customDays}
                  onChange={(e) => setCustomDays(e.target.value)}
                  className="w-28 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs font-mono-num text-[#18211B] dark:text-[#F2F5F2]"
                />
                <span className="text-xs text-[#65716A] dark:text-[#A5ADA7]">
                  days at {previewTimeStr || 'the listed time'}
                </span>
              </div>
            </div>
          )}

          {recurrenceMode === 'intraday' && (
            <div>
              <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Intra-Day Alert Interval
              </label>
              <select
                value={intradayMins}
                onChange={(e) => setIntradayMins(e.target.value)}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
              >
                {REPEAT_INTERVALS.filter((r) => r.minutes > 0).map((ri) => (
                  <option key={ri.minutes} value={String(ri.minutes)}>
                    {ri.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {recurrenceMode === 'custom_minutes' && (
            <div>
              <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Custom Repeat Every (Minutes)
              </label>
              <input
                type="number"
                min={5}
                max={1439}
                value={customRepeatMins}
                onChange={(e) => setCustomRepeatMins(e.target.value)}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs font-mono-num text-[#18211B] dark:text-[#F2F5F2]"
              />
            </div>
          )}

          {previewMins > 0 && (
            <div className="rounded-xl bg-[#299E49]/8 dark:bg-[#62E66B]/10 border border-[#299E49]/25 dark:border-[#62E66B]/25 px-3 py-2 text-xs text-[#299E49] dark:text-[#62E66B] flex items-center gap-2">
              <Repeat className="h-3.5 w-3.5 shrink-0" />
              <span>
                {isDayBasedRecurrence(previewMins)
                  ? `Repeats ${formatRecurrenceLabel(previewMins)} (${previewTimeStr || 'listed time'}).`
                  : `Alerts ${formatRecurrenceLabel(previewMins).toLowerCase()} until marked done.`}
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
              Description (optional)
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Extra context for this reminder..."
              className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-4 py-2 text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-5 py-2 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Reminder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface RemindersViewProps {
  onNewReminder: () => void;
  onEditReminder: (rem: Reminder) => void;
}

export const RemindersView: React.FC<RemindersViewProps> = ({
  onNewReminder,
  onEditReminder,
}) => {
  const {
    reminders,
    preferences,
    notifications,
    snoozeReminder,
    completeReminder,
    updateReminder,
    deleteReminder,
    setActiveView,
    setSelectedJobId,
    showToast,
  } = useTemPad();

  const [tab, setTab] = useState<'active' | 'completed'>('active');
  const [customSnoozeId, setCustomSnoozeId] = useState<string | null>(null);
  const [customSnoozeMins, setCustomSnoozeMins] = useState('45');
  const audioInputRef = useRef<HTMLInputElement>(null);

  const activeList = reminders
    .filter((r) => !r.completed)
    .sort((a, b) => Date.parse(a.snoozedUntil || a.triggerAt) - Date.parse(b.snoozedUntil || b.triggerAt));

  const completedList = reminders
    .filter((r) => r.completed)
    .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));

  const list = tab === 'active' ? activeList : completedList;

  const handleUploadRingtone = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await notifications.uploadCustomRingtone(file);
    if (res.ok) {
      showToast({
        type: 'success',
        title: 'Custom ringtone saved',
        description: file.name,
      });
    } else {
      showToast({
        type: 'error',
        title: 'Could not use audio file',
        description: res.error,
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18211B] dark:text-[#F2F5F2]">
            Reminders &amp; Alerts
          </h1>
          <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
            Recurring schedules, device ringtone alarms, full-screen pop-ups, and desktop/mobile notifications.
          </p>
        </div>

        <button
          type="button"
          onClick={onNewReminder}
          className="inline-flex items-center gap-2 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-4 py-2.5 text-xs font-semibold text-white dark:text-[#080B09] hover:opacity-95 transition self-start cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          New Reminder
        </button>
      </div>

      {/* Device Permissions, Ringtone & Overlay Setup */}
      <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-bold text-[#18211B] dark:text-[#F2F5F2]">
              Device Alert, Ringtone &amp; Pop-Up Access
            </h2>
            <p className="text-xs text-[#65716A] dark:text-[#A5ADA7] mt-0.5">
              Allow notifications and alarm sound on this device. On PC (Windows / macOS), notifications appear in the bottom-right corner.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                const res = await notifications.testDeviceNotification();
                if (res === 'denied') {
                  showToast({
                    type: 'warning',
                    title: 'Notifications blocked in browser settings',
                    description: 'Allow notifications for this site in your browser address bar lock icon.',
                  });
                } else {
                  showToast({
                    type: 'info',
                    title: 'Test notification & ringtone triggered',
                  });
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] cursor-pointer"
            >
              <Bell className="h-3.5 w-3.5" />
              Test Notification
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
                  Stop Ringtone
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  Allow &amp; Test Ringtone
                </>
              )}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          {/* 1. Notifications (POST_NOTIFICATIONS) */}
          <div className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#18211B] dark:text-[#F2F5F2] flex items-center gap-1.5">
                {notifications.permission === 'granted' ? (
                  <Bell className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
                ) : (
                  <BellOff className="h-3.5 w-3.5 text-amber-500" />
                )}
                Notifications
              </span>
              <span
                className={`text-[11px] font-semibold capitalize ${
                  notifications.permission === 'granted'
                    ? 'text-[#299E49] dark:text-[#62E66B]'
                    : notifications.permission === 'denied'
                      ? 'text-red-500'
                      : 'text-amber-500'
                }`}
              >
                {notifications.permission === 'granted'
                  ? 'Allowed'
                  : notifications.permission === 'denied'
                    ? 'Blocked'
                    : 'Needs Permission'}
              </span>
            </div>
            <p className="text-[11px] text-[#65716A] dark:text-[#A5ADA7] leading-relaxed">
              Displays system alert banners with sound (bottom-right on Windows/PC, notification shade on phone).
            </p>
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] font-medium">
                <input
                  type="checkbox"
                  checked={notifications.localSettings.notificationsEnabled}
                  onChange={(e) =>
                    notifications.updateLocalSettings({ notificationsEnabled: e.target.checked })
                  }
                  className="accent-[#299E49] dark:accent-[#62E66B]"
                />
                <span>Active on this device</span>
              </label>
              {notifications.isSupported && notifications.permission !== 'granted' && (
                <button
                  type="button"
                  onClick={() => notifications.requestPermission()}
                  className="rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-2.5 py-1 text-[11px] font-semibold text-white dark:text-[#080B09] cursor-pointer"
                >
                  Allow
                </button>
              )}
            </div>
          </div>

          {/* 2. Display Over App / Full-Screen Intent */}
          <div className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#18211B] dark:text-[#F2F5F2] flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
                Display Over App / Pop-Up
              </span>
              <input
                type="checkbox"
                checked={notifications.localSettings.fullScreenAlarm}
                onChange={(e) =>
                  notifications.updateLocalSettings({ fullScreenAlarm: e.target.checked })
                }
                aria-label="Enable full-screen alarm pop-up"
                className="accent-[#299E49] dark:accent-[#62E66B] cursor-pointer"
              />
            </div>
            <p className="text-[11px] text-[#65716A] dark:text-[#A5ADA7] leading-relaxed">
              Pops up a full-screen incoming-call alarm inside TemPad. For Android lock-screen overlay, also allow Pop-ups / Display over other apps for your browser in Android Settings.
            </p>
            <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] font-medium pt-0.5">
              <input
                type="checkbox"
                checked={notifications.localSettings.vibrationEnabled}
                onChange={(e) =>
                  notifications.updateLocalSettings({ vibrationEnabled: e.target.checked })
                }
                className="accent-[#299E49] dark:accent-[#62E66B]"
              />
              <span>Vibrate device on alarm</span>
            </label>
          </div>

          {/* 3. Ringtone Sound & Device Audio */}
          <div className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#18211B] dark:text-[#F2F5F2] flex items-center gap-1.5">
                <Music className="h-3.5 w-3.5 text-[#299E49] dark:text-[#62E66B]" />
                Ringtone Alarm
              </span>
              <input
                type="checkbox"
                checked={notifications.localSettings.soundEnabled}
                onChange={(e) =>
                  notifications.updateLocalSettings({ soundEnabled: e.target.checked })
                }
                aria-label="Enable ringtone sound"
                className="accent-[#299E49] dark:accent-[#62E66B] cursor-pointer"
              />
            </div>

            <select
              value={notifications.localSettings.ringtonePattern}
              onChange={(e) =>
                notifications.updateLocalSettings({
                  ringtonePattern: e.target.value as RingtonePattern,
                })
              }
              className="w-full rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-1.5 text-[11px] text-[#18211B] dark:text-[#F2F5F2]"
            >
              {RINGTONE_PATTERNS.map((p) => (
                <option
                  key={p.id}
                  value={p.id}
                  disabled={p.id === 'custom' && !notifications.hasCustomRingtone}
                >
                  {p.label}
                  {p.id === 'custom' && notifications.localSettings.customRingtoneName
                    ? ` (${notifications.localSettings.customRingtoneName})`
                    : ''}
                </option>
              ))}
            </select>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px]">
                <input
                  type="checkbox"
                  checked={notifications.localSettings.ringtoneLoop}
                  onChange={(e) =>
                    notifications.updateLocalSettings({ ringtoneLoop: e.target.checked })
                  }
                  className="accent-[#299E49] dark:accent-[#62E66B]"
                />
                <span>Continuous ring</span>
              </label>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3DE] dark:border-[#343B36] bg-white dark:bg-[#141715] px-2 py-1 text-[11px] font-medium hover:border-[#299E49] cursor-pointer"
                  title="Pick a ringtone audio file from your phone or PC"
                >
                  <Upload className="h-3 w-3" />
                  Device Audio
                </button>
                {notifications.hasCustomRingtone && (
                  <button
                    type="button"
                    onClick={() => notifications.clearCustomRingtone()}
                    className="text-[11px] text-[#65716A] hover:text-red-500 cursor-pointer"
                    title="Remove custom ringtone"
                  >
                    Clear
                  </button>
                )}
              </div>
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*"
                onChange={handleUploadRingtone}
                className="hidden"
              />
            </div>
          </div>
        </div>

        {/* 4. Background Service & Closed-App Web Push Delivery */}
        <div className="rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#18211B] dark:text-[#F2F5F2] flex items-center gap-1.5">
                <Radio
                  className={`h-3.5 w-3.5 ${
                    notifications.backgroundPushStatus === 'subscribed'
                      ? 'text-[#299E49] dark:text-[#62E66B]'
                      : 'text-[#65716A]'
                  }`}
                />
                Background Delivery Service
              </span>
              <span className="text-[11px] font-medium text-[#65716A] dark:text-[#A5ADA7]">
                {notifications.serviceWorkerReady ? 'Service Worker Active' : 'Initializing Service Worker...'}
                {notifications.periodicSyncActive ? ' · Periodic Sync Active' : ''}
                {notifications.backgroundPushStatus === 'subscribed'
                  ? ' · Closed-App Push Enabled'
                  : ''}
              </span>
            </div>
            <p className="text-[11px] text-[#65716A] dark:text-[#A5ADA7] leading-relaxed">
              Runs in the browser background worker while idle or minimized, and uses Web Push when enabled to wake locked or closed devices with internet access. For mobile lock-screen alerts, install TemPad as an app and keep browser background activity &amp; notifications unrestricted in OS settings.
            </p>
            {notifications.pushError && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                {notifications.pushError}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {notifications.backgroundPushStatus === 'subscribed' ? (
              <>
                <button
                  type="button"
                  disabled={notifications.isRegisteringPush}
                  onClick={async () => {
                    const res = await notifications.testBackgroundPush();
                    showToast(
                      res.ok
                        ? {
                            type: 'success',
                            title: 'Background push sent',
                            description: 'Delivered via system push service.',
                          }
                        : {
                            type: 'error',
                            title: 'Background push failed',
                            description: res.error,
                          }
                    );
                  }}
                  className="rounded-lg border border-[#DCE3DE] dark:border-[#343B36] bg-white dark:bg-[#141715] px-3 py-1.5 text-[11px] font-medium hover:border-[#299E49] disabled:opacity-50 cursor-pointer"
                >
                  Test Push
                </button>
                <button
                  type="button"
                  disabled={notifications.isRegisteringPush}
                  onClick={() => notifications.disableBackgroundPush()}
                  className="rounded-lg border border-[#DCE3DE] dark:border-[#343B36] px-3 py-1.5 text-[11px] text-[#65716A] hover:text-red-500 disabled:opacity-50 cursor-pointer"
                >
                  Turn Off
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
                      ? {
                          type: 'success',
                          title: 'Background Push enabled',
                          description: 'Alerts can now wake this device even when TemPad is closed.',
                        }
                      : {
                          type: 'warning',
                          title: 'Could not enable background push',
                          description: res.error,
                        }
                  );
                }}
                className="rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-3 py-1.5 text-[11px] font-semibold text-white dark:text-[#080B09] disabled:opacity-50 cursor-pointer"
              >
                {notifications.isRegisteringPush
                  ? 'Enabling...'
                  : notifications.backgroundPushStatus === 'unsupported'
                    ? 'Push Unsupported Here'
                    : notifications.backgroundPushStatus === 'blocked'
                      ? 'Retry Permission'
                      : 'Enable Background Push'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex items-center rounded-xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-1">
        <button
          type="button"
          onClick={() => setTab('active')}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
            tab === 'active'
              ? 'bg-[#299E49] dark:bg-[#62E66B] text-white dark:text-[#080B09]'
              : 'text-[#65716A] dark:text-[#A5ADA7]'
          }`}
        >
          Active ({activeList.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('completed')}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
            tab === 'completed'
              ? 'bg-[#299E49] dark:bg-[#62E66B] text-white dark:text-[#080B09]'
              : 'text-[#65716A] dark:text-[#A5ADA7]'
          }`}
        >
          Completed ({completedList.length})
        </button>
      </div>

      {list.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-10 text-center">
          <p className="text-sm font-semibold text-[#18211B] dark:text-[#F2F5F2]">
            {tab === 'active' ? 'No active reminders' : 'No completed reminders yet'}
          </p>
          <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
            Create one-time or recurring reminders for client follow-ups, deadlines, revisions, or payment collection.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {list.map((rem) => {
            const effectiveTime = rem.snoozedUntil || rem.triggerAt;
            const isDue = !rem.completed && Date.parse(effectiveTime) <= Date.now();
            const isDayRecurring =
              rem.repeatEnabled && isDayBasedRecurrence(rem.repeatIntervalMinutes);

            return (
              <div
                key={rem.id}
                className={`rounded-2xl bg-white dark:bg-[#141715] border p-4 space-y-3 ${
                  isDue
                    ? 'border-amber-500/60'
                    : 'border-[#DCE3DE] dark:border-[#343B36]'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-display text-sm font-semibold text-[#18211B] dark:text-[#F2F5F2]">
                        {rem.title}
                      </h3>
                      {isDue && (
                        <span className="text-[11px] font-semibold text-amber-500">Due now</span>
                      )}
                    </div>
                    {rem.description && (
                      <p className="text-xs text-[#65716A] dark:text-[#A5ADA7]">
                        {rem.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#65716A] dark:text-[#737D76]">
                      <span>{rem.type}</span>
                      {rem.jobName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveView('jobs');
                              setSelectedJobId(rem.jobId);
                            }}
                            className="text-[#299E49] dark:text-[#62E66B] hover:underline cursor-pointer"
                          >
                            {rem.jobName}
                          </button>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatDateTimeValue(
                          effectiveTime,
                          preferences.dateFormat,
                          preferences.timeFormat
                        )}
                      </span>
                      {rem.repeatEnabled && rem.repeatIntervalMinutes > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 text-[#299E49] dark:text-[#62E66B] font-medium">
                            <Repeat className="h-3 w-3" />
                            {formatRecurrenceLabel(rem.repeatIntervalMinutes)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {!rem.completed && (
                      <button
                        type="button"
                        onClick={() => {
                          notifications.dismissAlert(rem.id);
                          void completeReminder(rem);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-3 py-1.5 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
                        title={
                          isDayRecurring
                            ? 'Advance to next scheduled occurrence at this time'
                            : 'Mark reminder completed'
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {isDayRecurring ? 'Next' : 'Done'}
                      </button>
                    )}
                    {rem.repeatEnabled && !rem.completed && (
                      <button
                        type="button"
                        onClick={() => {
                          notifications.dismissAlert(rem.id);
                          if (isDayRecurring) {
                            void completeReminder(rem, true);
                          } else {
                            void updateReminder(rem.id, { repeatEnabled: false });
                          }
                        }}
                        className="rounded-lg border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-1.5 text-xs text-[#65716A] dark:text-[#A5ADA7] hover:text-[#18211B] cursor-pointer"
                        title={
                          isDayRecurring
                            ? 'End recurring series and mark done'
                            : 'Disable repeating alerts'
                        }
                      >
                        {isDayRecurring ? 'End Series' : 'Stop Repeat'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onEditReminder(rem)}
                      className="rounded-lg p-1.5 text-[#65716A] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D]"
                      title="Edit reminder"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteReminder(rem.id)}
                      className="rounded-lg p-1.5 text-[#65716A] hover:text-red-500"
                      title="Delete reminder"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Snooze Bar */}
                {!rem.completed && (
                  <div className="pt-2 border-t border-[#DCE3DE]/70 dark:border-[#343B36]/70 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-[#929D95] dark:text-[#737D76] mr-1">Snooze:</span>
                    {SNOOZE_OPTIONS.map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => {
                          notifications.dismissAlert(rem.id);
                          void snoozeReminder(rem, opt.minutes);
                        }}
                        className="rounded-lg bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-2 py-1 text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] cursor-pointer"
                      >
                        {opt.label}
                      </button>
                    ))}
                    {customSnoozeId === rem.id ? (
                      <span className="inline-flex items-center gap-1">
                        <input
                          type="number"
                          min={1}
                          value={customSnoozeMins}
                          onChange={(e) => setCustomSnoozeMins(e.target.value)}
                          className="w-14 rounded-lg bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-2 py-0.5 text-[11px] font-mono-num"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            notifications.dismissAlert(rem.id);
                            void snoozeReminder(rem, Math.max(1, Number(customSnoozeMins) || 15));
                            setCustomSnoozeId(null);
                          }}
                          className="rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-2 py-0.5 text-white dark:text-[#080B09] font-semibold"
                        >
                          Apply
                        </button>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setCustomSnoozeId(rem.id)}
                        className="rounded-lg bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-2 py-1 text-[#65716A] dark:text-[#A5ADA7]"
                      >
                        Custom...
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
