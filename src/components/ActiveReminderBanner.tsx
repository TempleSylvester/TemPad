import React from 'react';
import { BellRing, CheckCircle2, Clock, ExternalLink, X } from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';

export const ActiveReminderBanner: React.FC = () => {
  const {
    notifications,
    snoozeReminder,
    completeReminder,
    preferences,
    setActiveView,
    setSelectedJobId,
  } = useTemPad();

  if (notifications.activeAlerts.length === 0) return null;

  const current = notifications.activeAlerts[0];

  return (
    <div className="mb-4 rounded-2xl bg-amber-500/12 border border-amber-500/45 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0">
        <BellRing className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="text-xs font-bold text-[#18211B] dark:text-[#F2F5F2]">
            Reminder: {current.title}
          </p>
          <p className="text-xs text-[#65716A] dark:text-[#A5ADA7] truncate">
            {current.jobName ? `${current.jobName} · ` : ''}
            {current.description || current.type}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {current.jobId && (
          <button
            type="button"
            onClick={() => {
              setActiveView('jobs');
              setSelectedJobId(current.jobId);
              notifications.dismissAlert(current.id);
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
            snoozeReminder(current, preferences.defaultSnoozeMinutes || 30);
            notifications.dismissAlert(current.id);
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-white dark:bg-[#141715] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-1.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] cursor-pointer"
        >
          <Clock className="h-3.5 w-3.5" />
          Snooze {preferences.defaultSnoozeMinutes || 30}m
        </button>

        <button
          type="button"
          onClick={() => {
            completeReminder(current);
            notifications.dismissAlert(current.id);
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-[#299E49] dark:bg-[#62E66B] px-3 py-1.5 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          Mark Done
        </button>

        <button
          type="button"
          onClick={() => notifications.dismissAlert(current.id)}
          className="p-1 text-[#65716A] hover:text-[#18211B] dark:hover:text-[#F2F5F2]"
          aria-label="Dismiss reminder banner"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
