import React from 'react';
import { BellRing, CheckCircle2, Clock, ExternalLink, Maximize2, VolumeX, X } from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import { isDayBasedRecurrence } from '../types/tempad';
import { formatDateTimeValue } from '../utils/formatters';

export const ActiveReminderBanner: React.FC = () => {
  const {
    notifications,
    reminders,
    snoozeReminder,
    completeReminder,
    preferences,
    setActiveView,
    setSelectedJobId,
  } = useTemPad();

  if (notifications.activeAlerts.length === 0) return null;

  const current = notifications.activeAlerts[0];
  const latest = reminders.find((r) => r.id === current.id) || current;
  const isDayRecurring =
    latest.repeatEnabled && isDayBasedRecurrence(latest.repeatIntervalMinutes);

  return (
    <div className="mb-4 rounded-2xl bg-amber-500/12 border border-amber-500/45 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        <BellRing
          className={`h-5 w-5 text-amber-500 shrink-0 mt-0.5 ${
            notifications.isRinging ? 'animate-bounce' : ''
          }`}
        />
        <div className="min-w-0">
          <p className="text-xs font-bold text-[#18211B] dark:text-[#F2F5F2]">
            Reminder: {latest.title}
          </p>
          <p className="text-xs text-[#65716A] dark:text-[#A5ADA7] truncate">
            {latest.jobName ? `${latest.jobName} · ` : ''}
            {latest.description || latest.type}
            {isDayRecurring
              ? ` · Next: ${formatDateTimeValue(
                  latest.triggerAt,
                  preferences.dateFormat,
                  preferences.timeFormat
                )}`
              : ''}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {notifications.isRinging && (
          <button
            type="button"
            onClick={() => notifications.stopRinging()}
            className="inline-flex items-center gap-1 rounded-lg bg-amber-500 text-white px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
          >
            <VolumeX className="h-3.5 w-3.5" />
            Stop Ring
          </button>
        )}

        {notifications.localSettings.fullScreenAlarm && notifications.isOverlayMinimized && (
          <button
            type="button"
            onClick={() => notifications.setIsOverlayMinimized(false)}
            className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] cursor-pointer"
            title="Expand full-screen alarm"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Expand
          </button>
        )}

        {latest.jobId && (
          <button
            type="button"
            onClick={() => {
              setActiveView('jobs');
              setSelectedJobId(latest.jobId);
              notifications.dismissAlert(latest.id);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] cursor-pointer"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open Job
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            void snoozeReminder(latest, preferences.defaultSnoozeMinutes || 30);
            notifications.dismissAlert(latest.id);
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] cursor-pointer"
        >
          <Clock className="h-3.5 w-3.5" />
          Snooze {preferences.defaultSnoozeMinutes || 30}m
        </button>

        <button
          type="button"
          onClick={() => {
            if (!isDayRecurring) {
              void completeReminder(latest);
            }
            notifications.dismissAlert(latest.id);
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-3 py-1.5 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          {isDayRecurring ? 'Got It' : 'Mark Done'}
        </button>

        <button
          type="button"
          onClick={() => notifications.dismissAlert(latest.id)}
          className="p-1 text-[#65716A] hover:text-[#18211B] dark:hover:text-[#F2F5F2]"
          aria-label="Dismiss reminder banner"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
