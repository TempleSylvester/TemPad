import React from 'react';
import {
  BellRing,
  CheckCircle2,
  Clock,
  ExternalLink,
  Minimize2,
  Repeat,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { useTemPad } from '../context/TemPadContext';
import { formatRecurrenceLabel, isDayBasedRecurrence } from '../types/tempad';
import { formatDateTimeValue } from '../utils/formatters';

export const ReminderAlarmOverlay: React.FC = () => {
  const {
    notifications,
    reminders,
    snoozeReminder,
    completeReminder,
    preferences,
    setActiveView,
    setSelectedJobId,
  } = useTemPad();

  if (
    !notifications.localSettings.fullScreenAlarm ||
    notifications.isOverlayMinimized ||
    notifications.activeAlerts.length === 0
  ) {
    return null;
  }

  const current = notifications.activeAlerts[0];
  const latest = reminders.find((r) => r.id === current.id) || current;
  const isDayRecurring =
    latest.repeatEnabled && isDayBasedRecurrence(latest.repeatIntervalMinutes);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tempad-alarm-title"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 sm:p-6"
    >
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#141715] border border-amber-500/50 shadow-2xl overflow-hidden">
        {/* Top Alarm Header */}
        <div className="px-6 pt-6 pb-5 bg-gradient-to-b from-amber-500/15 to-transparent text-center relative">
          <button
            type="button"
            onClick={() => notifications.setIsOverlayMinimized(true)}
            title="Minimize to banner"
            className="absolute right-4 top-4 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] bg-white/80 dark:bg-[#1B201D] p-2 text-[#65716A] dark:text-[#A5ADA7] hover:text-[#18211B] dark:hover:text-[#F2F5F2] cursor-pointer"
          >
            <Minimize2 className="h-4 w-4" />
          </button>

          <div className="mx-auto mb-3 h-16 w-16 rounded-full bg-amber-500/20 border border-amber-500/50 flex items-center justify-center relative">
            {notifications.isRinging && (
              <span className="absolute inset-0 rounded-full border-2 border-amber-500/60 animate-ping" />
            )}
            <BellRing
              className={`h-8 w-8 text-amber-500 ${notifications.isRinging ? 'animate-bounce' : ''}`}
            />
          </div>

          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            {notifications.isRinging ? 'Reminder Alarm Ringing' : 'Reminder Alert'}
          </p>

          <h2
            id="tempad-alarm-title"
            className="mt-1.5 font-display text-xl font-bold text-[#18211B] dark:text-[#F2F5F2]"
          >
            {latest.title}
          </h2>

          <p className="mt-1 text-xs text-[#65716A] dark:text-[#A5ADA7]">
            {latest.jobName ? `${latest.jobName} · ` : ''}
            {latest.type}
          </p>

          {latest.description && (
            <p className="mt-3 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-3.5 py-2.5 text-xs text-[#18211B] dark:text-[#F2F5F2]">
              {latest.description}
            </p>
          )}

          {isDayRecurring && (
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#299E49]/12 dark:bg-[#62E66B]/15 px-3 py-1.5 text-xs font-medium text-[#299E49] dark:text-[#62E66B]">
              <Repeat className="h-3.5 w-3.5 shrink-0" />
              <span>
                {formatRecurrenceLabel(latest.repeatIntervalMinutes)} · Next:{' '}
                {formatDateTimeValue(
                  latest.triggerAt,
                  preferences.dateFormat,
                  preferences.timeFormat
                )}
              </span>
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="px-6 pb-6 space-y-3">
          {notifications.isRinging ? (
            <button
              type="button"
              onClick={() => notifications.stopRinging()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-amber-500/45 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 cursor-pointer"
            >
              <VolumeX className="h-4 w-4" />
              Mute Ringtone
            </button>
          ) : (
            notifications.localSettings.soundEnabled && (
              <button
                type="button"
                onClick={() => notifications.previewRingtone()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-4 py-2 text-xs font-medium text-[#65716A] dark:text-[#A5ADA7] hover:text-[#18211B] dark:hover:text-[#F2F5F2] cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Ring Again
              </button>
            )
          )}

          {/* Quick Snooze Row */}
          <div className="grid grid-cols-3 gap-2">
            {[10, preferences.defaultSnoozeMinutes || 30, 60]
              .filter((v, idx, arr) => arr.indexOf(v) === idx)
              .map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => {
                    void snoozeReminder(latest, mins);
                    notifications.dismissAlert(latest.id);
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#F6F8F6] dark:bg-[#1B201D] border border-[#DCE3DE] dark:border-[#343B36] px-2.5 py-2.5 text-xs font-medium text-[#18211B] dark:text-[#F2F5F2] hover:border-[#299E49] dark:hover:border-[#62E66B] cursor-pointer"
                >
                  <Clock className="h-3.5 w-3.5 text-[#65716A] dark:text-[#A5ADA7]" />
                  {mins >= 60 ? `${mins / 60}h` : `${mins}m`}
                </button>
              ))}
          </div>

          {/* Primary Actions */}
          <div className="flex flex-col sm:flex-row gap-2">
            {latest.jobId && (
              <button
                type="button"
                onClick={() => {
                  setActiveView('jobs');
                  setSelectedJobId(latest.jobId);
                  notifications.dismissAlert(latest.id);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#DCE3DE] dark:border-[#343B36] px-4 py-2.5 text-xs font-semibold text-[#18211B] dark:text-[#F2F5F2] hover:bg-[#F6F8F6] dark:hover:bg-[#1B201D] cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Job
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (isDayRecurring) {
                  notifications.dismissAlert(latest.id);
                } else {
                  void completeReminder(latest);
                  notifications.dismissAlert(latest.id);
                }
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#299E49] dark:bg-[#62E66B] px-4 py-2.5 text-xs font-semibold text-white dark:text-[#080B09] cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              {isDayRecurring ? 'Dismiss (Keep Repeating)' : 'Mark Done'}
            </button>
          </div>

          {isDayRecurring && (
            <button
              type="button"
              onClick={() => {
                void completeReminder(latest, true);
                notifications.dismissAlert(latest.id);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-medium text-[#65716A] dark:text-[#A5ADA7] hover:text-red-500 cursor-pointer"
            >
              <XCircle className="h-3.5 w-3.5" />
              End recurring reminder completely
            </button>
          )}

          {notifications.activeAlerts.length > 1 && (
            <p className="text-center text-[11px] text-[#929D95] dark:text-[#737D76]">
              +{notifications.activeAlerts.length - 1} more alert waiting
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
