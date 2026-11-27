import React, { useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Edit3,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import {
  REMINDER_TYPES,
  REPEAT_INTERVALS,
  SNOOZE_OPTIONS,
  type Reminder,
} from '../types/tempad';
import { formatDateTimeValue } from '../utils/formatters';

interface ReminderModalProps {
  open: boolean;
  editingReminder?: Reminder | null;
  prefill?: { jobId?: string; jobName?: string; title?: string; type?: string } | null;
  onClose: () => void;
}

export const ReminderModal: React.FC<ReminderModalProps> = ({
  open,
  editingReminder,
  prefill,
  onClose,
}) => {
  const { jobs, createReminder, updateReminder, showToast } = useTemPad();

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
  const [repeatChoice, setRepeatChoice] = useState<string>(() => {
    const mins = editingReminder?.repeatIntervalMinutes || 0;
    if (mins === 0) return '0';
    if ([30, 60, 120, 180, 360].includes(mins)) return String(mins);
    return 'custom';
  });
  const [customRepeatMins, setCustomRepeatMins] = useState(
    String(editingReminder?.repeatIntervalMinutes || 45)
  );
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const activeJobs = jobs.filter((j) => !j.archived);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !triggerAt) return;
    setSaving(true);
    try {
      const linkedJob = activeJobs.find((j) => j.id === jobId);
      const repeatMins =
        repeatChoice === 'custom'
          ? Math.max(5, Number(customRepeatMins) || 30)
          : Number(repeatChoice) || 0;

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] shadow-2xl overflow-hidden">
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
                Date &amp; Time *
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
                Repeat Alert Interval
              </label>
              <select
                value={repeatChoice}
                onChange={(e) => setRepeatChoice(e.target.value)}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs text-[#18211B] dark:text-[#F2F5F2]"
              >
                {REPEAT_INTERVALS.map((ri) => (
                  <option key={ri.minutes} value={String(ri.minutes)}>
                    {ri.label}
                  </option>
                ))}
                <option value="custom">Custom interval (minutes)</option>
              </select>
            </div>
          </div>

          {repeatChoice === 'custom' && (
            <div>
              <label className="block text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] mb-1">
                Custom Repeat Every (Minutes)
              </label>
              <input
                type="number"
                min={5}
                max={43200}
                value={customRepeatMins}
                onChange={(e) => setCustomRepeatMins(e.target.value)}
                className="w-full rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3 py-2 text-xs font-mono-num text-[#18211B] dark:text-[#F2F5F2]"
              />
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
  } = useTemPad();

  const [tab, setTab] = useState<'active' | 'completed'>('active');
  const [customSnoozeId, setCustomSnoozeId] = useState<string | null>(null);
  const [customSnoozeMins, setCustomSnoozeMins] = useState('45');

  const activeList = reminders
    .filter((r) => !r.completed)
    .sort((a, b) => Date.parse(a.snoozedUntil || a.triggerAt) - Date.parse(b.snoozedUntil || b.triggerAt));

  const completedList = reminders
    .filter((r) => r.completed)
    .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));

  const list = tab === 'active' ? activeList : completedList;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#18211B] dark:text-[#F2F5F2]">
            Reminders &amp; Alerts
          </h1>
          <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
            Sync reminder schedules across devices with local browser notification delivery.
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

      {/* Browser Permission Banner */}
      <div className="rounded-2xl bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          {notifications.permission === 'granted' ? (
            <Bell className="h-4 w-4 text-[#299E49] dark:text-[#62E66B] mt-0.5 shrink-0" />
          ) : (
            <BellOff className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" />
          )}
          <div className="text-xs">
            <p className="font-semibold text-[#18211B] dark:text-[#F2F5F2]">
              {notifications.permission === 'granted'
                ? 'Device notifications enabled'
                : notifications.permission === 'denied'
                  ? 'Browser notifications blocked'
                  : 'Enable browser notifications for this device'}
            </p>
            <p className="text-[#65716A] dark:text-[#A5ADA7] mt-0.5">
              Reminder schedules sync via Cloud Firestore; alerts fire locally while TemPad is open or active in your browser.
            </p>
          </div>
        </div>

        {notifications.isSupported && notifications.permission !== 'granted' && (
          <button
            type="button"
            onClick={() => notifications.requestPermission()}
            className="rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-3.5 py-2 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] shrink-0 cursor-pointer"
          >
            Allow Notifications
          </button>
        )}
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
            Create reminders for client follow-ups, deadlines, revisions, or payment collection.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {list.map((rem) => {
            const effectiveTime = rem.snoozedUntil || rem.triggerAt;
            const isDue = !rem.completed && Date.parse(effectiveTime) <= Date.now();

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
                          <span className="inline-flex items-center gap-1 text-[#299E49] dark:text-[#62E66B]">
                            <Repeat className="h-3 w-3" />
                            Every {rem.repeatIntervalMinutes}m
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!rem.completed && (
                      <button
                        type="button"
                        onClick={() => completeReminder(rem)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-3 py-1.5 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Done
                      </button>
                    )}
                    {rem.repeatEnabled && !rem.completed && (
                      <button
                        type="button"
                        onClick={() => updateReminder(rem.id, { repeatEnabled: false })}
                        className="rounded-lg border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-1.5 text-xs text-[#65716A] dark:text-[#A5ADA7] hover:text-[#18211B]"
                        title="Disable repeating alerts"
                      >
                        Stop Repeat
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
                        onClick={() => snoozeReminder(rem, opt.minutes)}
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
                            snoozeReminder(rem, Math.max(1, Number(customSnoozeMins) || 15));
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
